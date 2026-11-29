-- ============================================================================
-- schema_artis.sql  —  Direktori artis yang bisa diedit publik (antrean + ACC admin + history)
-- Untuk artis.gowithdme.com. Proyek Supabase yang SAMA dengan gowithdme.com (Singapore).
-- Simpan di repo gowithdme-artis/supabase/. Jalankan SEKALI di Supabase > SQL Editor. Aman dijalankan ulang.
--
-- PRASYARAT: schema_rbac.sql sudah dijalankan (butuh is_admin(), is_owner(), tabel profiles) dan admin_gate() (sudah dipakai policy artists lama).
--
-- v2: TABEL artists SUDAH ADA di proyek ini (sistem statistik: id, name, kind, verified, note, created_at; dipakai view stat_artis,
--   fungsi stat_publik / stat_backfill / stat_merge_artist, dan FK dari event_artists + artist_aliases). Maka artists di-UPGRADE DI TEMPAT:
--   kolom lama TIDAK diubah, kolom baru ditambah dan diisi dari data lama, policy lama "admin kelola artists" TIDAK disentuh,
--   dan kolom internal (kind, note) tidak diberikan ke anon. Tabel artist_aliases (stat) berbeda dari artist_alias (nama lain publik).
--
-- ALUR:
--   Pengguna login -> INSERT ke artist_edits / artist_photo_queue / artist_reports (RLS: harus login, hanya milik sendiri).
--   Trigger mengisi nilai_lama dari data asli, memaksa status 'pending', memvalidasi, dan membatasi laju.
--   Admin ACC lewat RPC artist_review_edit / artist_review_photo / artist_resolve_report.
--   Saat ACC: baris artist_history ditulis DULU, baru artists diubah (satu transaksi; gagal = semuanya batal).
--   Publik / Search / Dea: baca artists, artist_links, artist_members, artist_alias, artist_songs, artist_photos (hanya approved).
--   Antrean (artist_edits, artist_photo_queue) dan artist_reports TIDAK bisa dibaca anon; pengguna login hanya melihat milik sendiri.
--
-- FIELD artist_edits.field yang diterima:
--   Teks/angka : nama_panggung, nama_asli, genre, kota_asal, tahun_aktif_mulai, tahun_aktif_selesai, bio_singkat, label
--   Daftar     : links, members, alias, songs  -> nilai_baru = JSON array berisi DAFTAR LENGKAP yang baru (menggantikan daftar lama)
--     links   : [{"platform":"instagram","url":"https://...","is_primary":true}]   (maks 10)
--     members : [{"nama":"..","peran":"..","tahun_masuk":2010,"tahun_keluar":null,"status":"aktif"}]   (maks 30)
--     alias   : [{"nama_lain":"..","keterangan":".."}]   (maks 10)
--     songs   : [{"judul":".."}]  urutan array = urutan tampil   (maks 5)
--   TIDAK ADA field untuk slug, verified, status, id: untuk itu pengguna memakai artist_reports.
--
-- KODE ERROR yang bisa muncul di klien (message dari RAISE EXCEPTION):
--   artist_not_found, tidak_ada_perubahan, json_invalid, terlalu_banyak_item, item_tidak_valid, link_tidak_valid,
--   nama_kosong, tahun_tidak_valid, teks_terlalu_panjang, bio_terlalu_panjang, terlalu_banyak_pengajuan,
--   terlalu_banyak_antrean, terlalu_banyak_laporan, path_bukan_milikmu, file_not_found,
--   dan error 23505 (unique) = sudah ada pengajuan 'pending' untuk artis+bagian yang sama dari akun itu.
-- ============================================================================

do $$ begin
  if to_regprocedure('public.is_admin()') is null or to_regprocedure('public.is_owner()') is null then
    raise exception 'is_admin()/is_owner() belum ada. Jalankan schema_rbac.sql dulu.'; end if;
  if to_regclass('public.profiles') is null then raise exception 'Tabel profiles belum ada.'; end if;
  if to_regprocedure('public.admin_gate()') is null then raise exception 'admin_gate() belum ada.'; end if;
end $$;

-- Tolak bila nama tabel baru sudah dipakai tabel LAIN (tabel milik skrip ini diberi comment 'schema_artis'; lihat akhir berkas).
do $$ declare t text; begin
  foreach t in array array['artist_links','artist_members','artist_alias','artist_songs','artist_photos','artist_edits',
                           'artist_photo_queue','artist_history','artist_reports'] loop
    if to_regclass('public.'||t) is not null and coalesce(obj_description(to_regclass('public.'||t),'pg_class'),'') not like 'schema_artis%' then
      raise exception 'Tabel public.% sudah ada dan bukan milik skrip ini. Berhenti agar data tidak tertimpa.', t; end if;
  end loop;
end $$;

-- Pemeriksa admin untuk tabel/RPC baru: SAMA dengan policy lama artists (is_admin() DAN admin_gate()).
-- Nama fungsi sengaja tidak memuat teks "is_admin()" agar tidak ikut tertulis ulang oleh regex di schema_rbac.sql.
create or replace function public.artist_gate_ok() returns boolean language sql stable security definer set search_path = public as
$$ select is_admin() and admin_gate() $$;
create or replace function public.artist_owner_ok() returns boolean language sql stable security definer set search_path = public as
$$ select is_owner() and admin_gate() $$;

-- Slug: padanan SQL dari _aslug di tools/build.py (huruf kecil, tanpa aksen, selain a-z0-9 jadi tanda hubung).
create extension if not exists unaccent with schema extensions;
create or replace function public.artist_slugify(p text) returns text language sql stable set search_path = public, extensions as
$$ select trim(both '-' from regexp_replace(lower(unaccent(coalesce(p,''))), '[^0-9a-z]+', '-', 'g')) $$;

-- 1) Pembantu: validasi link resmi per platform (https saja, domain harus cocok) -----------------------
create or replace function public.artist_link_ok(p_platform text, p_url text) returns boolean
language sql immutable as $$
  select p_url !~ '\s' and lower(p_url) ~ ('^https://([a-z0-9-]+\.)*(' || case p_platform
    when 'instagram' then 'instagram\.com|instagr\.am'
    when 'spotify'   then 'spotify\.com|spotify\.link|spoti\.fi'
    when 'youtube'   then 'youtube\.com|youtu\.be'
    when 'tiktok'    then 'tiktok\.com'
    when 'x'         then 'x\.com|twitter\.com'
    when 'applemusic' then 'music\.apple\.com|itunes\.apple\.com'
    when 'linktree'  then 'linktr\.ee'
    when 'website'   then '[a-z0-9-]+\.[a-z]{2,}'
    else '$^' end || ')(/|\?|#|$)') $$;

-- 2) Tabel ------------------------------------------------------------------------------------------------
-- 2.1 artists: UPGRADE di tempat (lihat catatan v2 di atas). slug UNIK dan tidak boleh diedit publik; verified/status hanya admin.
create table if not exists public.artists(     -- hanya berlaku bila tabelnya belum ada sama sekali (proyek baru)
  id uuid primary key default gen_random_uuid(), name text not null, kind text not null default 'belum',
  verified boolean not null default false, note text, created_at timestamptz not null default now());

alter table public.artists
  add column if not exists slug text,
  add column if not exists nama_panggung text,
  add column if not exists nama_asli text,
  add column if not exists genre text,
  add column if not exists kota_asal text,
  add column if not exists tahun_aktif_mulai int,
  add column if not exists tahun_aktif_selesai int,
  add column if not exists bio_singkat text,
  add column if not exists label text,
  add column if not exists verified boolean not null default false,
  add column if not exists status text not null default 'aktif',
  add column if not exists last_edited_by uuid references auth.users(id) on delete set null,
  add column if not exists last_edited_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- Isi dari data lama (hanya baris yang masih kosong, jadi aman diulang). Penanda gwm.artist_logged mencegah history ikut terisi.
select set_config('gwm.artist_logged', 'on', true);
update public.artists set nama_panggung = coalesce(nullif(left(btrim(name), 80), ''), 'Tanpa nama') where nama_panggung is null;
with c as (
  select id, coalesce(nullif(left(public.artist_slugify(name), 70), ''), 'artis-' || substr(replace(id::text, '-', ''), 1, 8)) as base
  from public.artists where slug is null),
r as (select id, base, row_number() over (partition by base order by id) as rn from c)
update public.artists a set slug = case when r.rn = 1 then r.base else r.base || '-' || r.rn end from r where a.id = r.id;
select set_config('gwm.artist_logged', 'off', true);

alter table public.artists alter column slug set not null, alter column nama_panggung set not null;
create unique index if not exists artists_slug_key on public.artists(slug);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'artists_slug_fmt') then
    alter table public.artists add constraint artists_slug_fmt check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80); end if;
  if not exists (select 1 from pg_constraint where conname = 'artists_len') then
    alter table public.artists add constraint artists_len check (
      char_length(btrim(nama_panggung)) between 1 and 80 and (nama_asli is null or char_length(nama_asli) <= 120)
      and (genre is null or char_length(genre) <= 80) and (kota_asal is null or char_length(kota_asal) <= 80)
      and (label is null or char_length(label) <= 80) and (bio_singkat is null or char_length(bio_singkat) <= 500)); end if;
  if not exists (select 1 from pg_constraint where conname = 'artists_tahun') then
    alter table public.artists add constraint artists_tahun check (
      tahun_aktif_mulai between 1900 and 2100 and tahun_aktif_selesai between 1900 and 2100
      and (tahun_aktif_selesai is null or tahun_aktif_mulai is null or tahun_aktif_selesai >= tahun_aktif_mulai)); end if;
  if not exists (select 1 from pg_constraint where conname = 'artists_status') then
    alter table public.artists add constraint artists_status check (status in ('aktif','hiatus','bubar')); end if;
end $$;

-- 2.2 artist_links
create table if not exists public.artist_links(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  platform text not null check (platform in ('instagram','spotify','youtube','tiktok','x','applemusic','linktree','website')),
  url text not null check (char_length(url) <= 300 and public.artist_link_ok(platform, url)),
  is_primary boolean not null default false);
create unique index if not exists artist_links_uniq on public.artist_links(artist_id, platform, lower(url));
create unique index if not exists artist_links_one_primary on public.artist_links(artist_id, platform) where is_primary;

-- 2.3 artist_members
create table if not exists public.artist_members(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  nama text not null check (char_length(btrim(nama)) between 1 and 80),
  peran text check (peran is null or char_length(peran) <= 80),
  tahun_masuk int check (tahun_masuk between 1900 and 2100),
  tahun_keluar int check (tahun_keluar between 1900 and 2100),
  status text not null default 'aktif' check (status in ('aktif','keluar','hiatus')),
  constraint artist_members_tahun check (tahun_keluar is null or tahun_masuk is null or tahun_keluar >= tahun_masuk));
create index if not exists artist_members_artist on public.artist_members(artist_id);

-- 2.4 artist_alias
create table if not exists public.artist_alias(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  nama_lain text not null check (char_length(btrim(nama_lain)) between 1 and 80),
  keterangan text check (keterangan is null or char_length(keterangan) <= 200));
create unique index if not exists artist_alias_uniq on public.artist_alias(artist_id, lower(nama_lain));

-- 2.4b artist_songs (TAMBAHAN di luar 9 tabel: dibutuhkan untuk aturan "lagu terpopuler maks 5"; maks 5 dijaga urutan 1..5 + unik)
create table if not exists public.artist_songs(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  urutan int not null check (urutan between 1 and 5),
  judul text not null check (char_length(btrim(judul)) between 1 and 120),
  unique (artist_id, urutan));

-- 2.5 artist_photos: HANYA foto yang sudah tayang (file ada di bucket publik 'artist-photos')
create table if not exists public.artist_photos(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  storage_path text not null unique check (char_length(storage_path) <= 300),
  caption text check (caption is null or char_length(caption) <= 200),
  sumber text check (sumber is null or char_length(sumber) <= 200),
  uploaded_by uuid references auth.users(id) on delete set null,
  is_main boolean not null default false,
  status text not null default 'approved' check (status = 'approved'),
  created_at timestamptz not null default now());
create unique index if not exists artist_photos_one_main on public.artist_photos(artist_id) where is_main;
create index if not exists artist_photos_artist on public.artist_photos(artist_id);

-- 2.6 artist_edits: antrean edit teks
create table if not exists public.artist_edits(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  field text not null check (field in ('nama_panggung','nama_asli','genre','kota_asal','tahun_aktif_mulai','tahun_aktif_selesai',
                                       'bio_singkat','label','links','members','alias','songs')),
  nilai_lama text,
  nilai_baru text check (nilai_baru is null or char_length(nilai_baru) <= 8000),
  alasan text check (alasan is null or char_length(alasan) <= 500),
  bukti_link text check (bukti_link is null or (char_length(bukti_link) <= 300 and bukti_link ~* '^https?://[^[:space:]]+$')),
  dibuat_oleh uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  catatan_admin text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null);
create index if not exists artist_edits_queue on public.artist_edits(status, created_at);
create index if not exists artist_edits_artist on public.artist_edits(artist_id);
create index if not exists artist_edits_user on public.artist_edits(dibuat_oleh, created_at desc);
-- satu akun hanya boleh punya 1 pengajuan pending per artis + bagian (anti-spam)
create unique index if not exists artist_edits_one_pending on public.artist_edits(artist_id, field, dibuat_oleh) where status = 'pending';

-- 2.7 artist_photo_queue: antrean foto (file di bucket PRIVAT 'artist-photos-queue', path <user_id>/<nama-file>)
create table if not exists public.artist_photo_queue(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  storage_path_private text not null unique check (char_length(storage_path_private) <= 300),
  caption text check (caption is null or char_length(caption) <= 200),
  sumber text check (sumber is null or char_length(sumber) <= 200),
  uploaded_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  catatan_admin text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null);   -- reviewed_by: tambahan, selaras artist_edits
create index if not exists artist_photo_queue_q on public.artist_photo_queue(status, created_at);
create index if not exists artist_photo_queue_user on public.artist_photo_queue(uploaded_by, created_at desc);

-- 2.8 artist_history: backup untuk undo + laporan publik. Hanya ditulis oleh trigger/RPC (tidak ada akses tulis dari API).
create table if not exists public.artist_history(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  field text not null,
  nilai_lama text,
  nilai_baru text,
  edited_by uuid references auth.users(id) on delete set null,
  edited_by_nama text,
  alasan text,
  bukti_link text,
  created_at timestamptz not null default now());
create index if not exists artist_history_artist on public.artist_history(artist_id, created_at desc);

-- 2.9 artist_reports: tombol Laporkan (satu-satunya jalan mengubah slug/verified/status atau melaporkan data/foto salah)
create table if not exists public.artist_reports(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id) on delete cascade,
  jenis text not null check (jenis in ('data_salah','foto_salah','spam')),
  keterangan text not null check (char_length(btrim(keterangan)) between 3 and 1000),
  dilaporkan_oleh uuid references auth.users(id) on delete set null,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now(),
  catatan_admin text,                                                  -- tambahan di bawah ini, selaras tabel antrean lain
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null);
create index if not exists artist_reports_q on public.artist_reports(status, created_at);
create index if not exists artist_reports_user on public.artist_reports(dilaporkan_oleh, created_at desc);

-- 3) Pembaca nilai saat ini (dipakai trigger + RPC; tidak untuk dipanggil dari API) ------------------------
create or replace function public.artist_current_value(p_artist uuid, p_field text) returns text
language sql stable security definer set search_path = public as $$
  select case p_field
    when 'nama_panggung' then a.nama_panggung
    when 'nama_asli' then a.nama_asli
    when 'genre' then a.genre
    when 'kota_asal' then a.kota_asal
    when 'tahun_aktif_mulai' then a.tahun_aktif_mulai::text
    when 'tahun_aktif_selesai' then a.tahun_aktif_selesai::text
    when 'bio_singkat' then a.bio_singkat
    when 'label' then a.label
    when 'links' then (select coalesce(jsonb_agg(jsonb_build_object('platform',l.platform,'url',l.url,'is_primary',l.is_primary)
                        order by l.platform, l.url),'[]'::jsonb)::text from public.artist_links l where l.artist_id = a.id)
    when 'members' then (select coalesce(jsonb_agg(jsonb_build_object('nama',m.nama,'peran',m.peran,'tahun_masuk',m.tahun_masuk,
                        'tahun_keluar',m.tahun_keluar,'status',m.status) order by m.tahun_masuk nulls last, m.nama),'[]'::jsonb)::text
                        from public.artist_members m where m.artist_id = a.id)
    when 'alias' then (select coalesce(jsonb_agg(jsonb_build_object('nama_lain',x.nama_lain,'keterangan',x.keterangan)
                        order by x.nama_lain),'[]'::jsonb)::text from public.artist_alias x where x.artist_id = a.id)
    when 'songs' then (select coalesce(jsonb_agg(jsonb_build_object('urutan',s.urutan,'judul',s.judul) order by s.urutan),'[]'::jsonb)::text
                        from public.artist_songs s where s.artist_id = a.id)
  end
  from public.artists a where a.id = p_artist $$;
revoke all on function public.artist_current_value(uuid, text) from public, anon, authenticated;

-- 4) Trigger -----------------------------------------------------------------------------------------------
-- 4.0 artists: baris baru dari kode lama (hanya mengisi name, mis. stat_backfill) otomatis dapat nama_panggung + slug unik.
create or replace function public.artist_fill_defaults() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare base text; s text; i int := 2;
begin
  new.nama_panggung := coalesce(nullif(left(btrim(new.nama_panggung), 80), ''), nullif(left(btrim(new.name), 80), ''), 'Tanpa nama');
  if new.slug is null or btrim(new.slug) = '' then
    base := coalesce(nullif(left(public.artist_slugify(coalesce(new.nama_panggung, new.name)), 70), ''),
                     'artis-' || substr(replace(new.id::text, '-', ''), 1, 8));
    s := base;
    while exists (select 1 from public.artists where slug = s) loop s := base || '-' || i; i := i + 1; end loop;
    new.slug := s;
  end if;
  return new;
end $$;
revoke all on function public.artist_fill_defaults() from public, anon, authenticated;
drop trigger if exists artist_fill_defaults on public.artists;
create trigger artist_fill_defaults before insert on public.artists for each row execute function public.artist_fill_defaults();

-- 4.1 artists: jaga kolom terlindungi + catat history untuk perubahan LANGSUNG (mis. admin ubah slug/verified/status).
--     Perubahan lewat artist_review_edit sudah mencatat history sendiri (penanda gwm.artist_logged) agar tidak ganda.
create or replace function public.artist_guard_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_nama text;
begin
  if new.id <> old.id then raise exception 'id_tidak_boleh_diubah'; end if;
  if auth.uid() is not null and not public.artist_gate_ok()
     and (new.slug is distinct from old.slug or new.verified is distinct from old.verified or new.status is distinct from old.status) then
    raise exception 'field_dilindungi' using errcode = '42501';
  end if;
  new.updated_at := now();
  if coalesce(current_setting('gwm.artist_logged', true), 'off') <> 'on' then
    select nullif(btrim(p.nickname),'') into v_nama from public.profiles p where p.id = auth.uid();
    insert into public.artist_history(artist_id, field, nilai_lama, nilai_baru, edited_by, edited_by_nama, alasan)
    select old.id, v.f, v.o, v.n, auth.uid(), coalesce(v_nama,'Admin'), 'Perubahan langsung oleh admin'
    from (values
      ('slug', old.slug, new.slug),
      ('nama_panggung', old.nama_panggung, new.nama_panggung),
      ('nama_asli', old.nama_asli, new.nama_asli),
      ('genre', old.genre, new.genre),
      ('kota_asal', old.kota_asal, new.kota_asal),
      ('tahun_aktif_mulai', old.tahun_aktif_mulai::text, new.tahun_aktif_mulai::text),
      ('tahun_aktif_selesai', old.tahun_aktif_selesai::text, new.tahun_aktif_selesai::text),
      ('bio_singkat', old.bio_singkat, new.bio_singkat),
      ('label', old.label, new.label),
      ('verified', old.verified::text, new.verified::text),
      ('status', old.status, new.status)
    ) v(f, o, n) where v.o is distinct from v.n;
  end if;
  return new;
end $$;
revoke all on function public.artist_guard_log() from public, anon, authenticated;
drop trigger if exists artist_guard_log on public.artists;
create trigger artist_guard_log before update on public.artists for each row execute function public.artist_guard_log();

-- 4.2 artist_photos: hanya 1 foto utama per artis (yang lama otomatis dilepas)
create or replace function public.artist_photo_main_one() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.artist_photos set is_main = false where artist_id = new.artist_id and is_main and id <> new.id;
  return new;
end $$;
revoke all on function public.artist_photo_main_one() from public, anon, authenticated;
drop trigger if exists artist_photo_main_one on public.artist_photos;
create trigger artist_photo_main_one before insert or update of is_main on public.artist_photos
  for each row when (new.is_main) execute function public.artist_photo_main_one();

-- 4.3 artist_edits: server yang menentukan nilai_lama/status/pembuat; validasi isi; batas laju
create or replace function public.artist_edit_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text; arr jsonb; mx int; req text;
begin
  if not exists (select 1 from public.artists where id = new.artist_id) then raise exception 'artist_not_found'; end if;
  new.dibuat_oleh := coalesce(auth.uid(), new.dibuat_oleh);
  new.status := 'pending'; new.catatan_admin := null; new.reviewed_at := null; new.reviewed_by := null; new.created_at := now();
  new.alasan := nullif(btrim(new.alasan), ''); new.bukti_link := nullif(btrim(new.bukti_link), '');
  if new.dibuat_oleh is not null and (select count(*) from public.artist_edits
       where dibuat_oleh = new.dibuat_oleh and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'terlalu_banyak_pengajuan'; end if;

  v := btrim(new.nilai_baru);
  if new.field in ('links','members','alias','songs') then
    begin arr := v::jsonb; exception when others then raise exception 'json_invalid'; end;
    if arr is null or jsonb_typeof(arr) <> 'array' then raise exception 'json_invalid'; end if;
    mx := case new.field when 'links' then 10 when 'members' then 30 when 'alias' then 10 else 5 end;
    if jsonb_array_length(arr) > mx then raise exception 'terlalu_banyak_item'; end if;
    if new.field = 'links' then
      if exists (select 1 from jsonb_array_elements(arr) x
                 where jsonb_typeof(x) <> 'object' or not public.artist_link_ok(coalesce(x->>'platform',''), coalesce(x->>'url',''))) then
        raise exception 'link_tidak_valid'; end if;
    else
      req := case new.field when 'members' then 'nama' when 'alias' then 'nama_lain' else 'judul' end;
      if exists (select 1 from jsonb_array_elements(arr) x
                 where jsonb_typeof(x) <> 'object' or nullif(btrim(x->>req),'') is null) then
        raise exception 'item_tidak_valid'; end if;
    end if;
    new.nilai_baru := arr::text;
  else
    v := nullif(v, '');
    if new.field = 'nama_panggung' and v is null then raise exception 'nama_kosong'; end if;
    if new.field in ('tahun_aktif_mulai','tahun_aktif_selesai') then
      if v is not null then
        if v !~ '^[0-9]{4}$' then raise exception 'tahun_tidak_valid'; end if;
        if v::int not between 1900 and 2100 then raise exception 'tahun_tidak_valid'; end if;
      end if;
    elsif new.field = 'bio_singkat' then
      if char_length(v) > 500 then raise exception 'bio_terlalu_panjang'; end if;
    elsif new.field = 'nama_asli' then
      if char_length(v) > 120 then raise exception 'teks_terlalu_panjang'; end if;
    else
      if char_length(v) > 80 then raise exception 'teks_terlalu_panjang'; end if;
    end if;
    new.nilai_baru := v;
  end if;

  new.nilai_lama := public.artist_current_value(new.artist_id, new.field);
  if new.field not in ('links','members','alias','songs') and new.nilai_baru is not distinct from new.nilai_lama then
    raise exception 'tidak_ada_perubahan'; end if;
  return new;
end $$;
revoke all on function public.artist_edit_prepare() from public, anon, authenticated;
drop trigger if exists artist_edit_prepare on public.artist_edits;
create trigger artist_edit_prepare before insert on public.artist_edits for each row execute function public.artist_edit_prepare();

-- 4.4 artist_photo_queue: path harus di folder user sendiri dan file harus benar-benar sudah diunggah
create or replace function public.artist_photo_queue_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.artists where id = new.artist_id) then raise exception 'artist_not_found'; end if;
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
  new.status := 'pending'; new.catatan_admin := null; new.reviewed_at := null; new.reviewed_by := null; new.created_at := now();
  new.caption := nullif(btrim(new.caption), ''); new.sumber := nullif(btrim(new.sumber), '');
  if auth.uid() is not null then
    if split_part(new.storage_path_private, '/', 1) <> auth.uid()::text then raise exception 'path_bukan_milikmu'; end if;
    if (select count(*) from public.artist_photo_queue where uploaded_by = auth.uid() and status = 'pending') >= 10 then
      raise exception 'terlalu_banyak_antrean'; end if;
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'artist-photos-queue' and name = new.storage_path_private) then
    raise exception 'file_not_found'; end if;
  return new;
end $$;
revoke all on function public.artist_photo_queue_prepare() from public, anon, authenticated;
drop trigger if exists artist_photo_queue_prepare on public.artist_photo_queue;
create trigger artist_photo_queue_prepare before insert on public.artist_photo_queue
  for each row execute function public.artist_photo_queue_prepare();

-- 4.5 artist_reports
create or replace function public.artist_report_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.dilaporkan_oleh := coalesce(auth.uid(), new.dilaporkan_oleh);
  new.status := 'open'; new.catatan_admin := null; new.reviewed_at := null; new.reviewed_by := null; new.created_at := now();
  new.keterangan := btrim(new.keterangan);
  if new.dilaporkan_oleh is not null and (select count(*) from public.artist_reports
       where dilaporkan_oleh = new.dilaporkan_oleh and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'terlalu_banyak_laporan'; end if;
  return new;
end $$;
revoke all on function public.artist_report_prepare() from public, anon, authenticated;
drop trigger if exists artist_report_prepare on public.artist_reports;
create trigger artist_report_prepare before insert on public.artist_reports for each row execute function public.artist_report_prepare();

-- 5) RPC admin (ACC / tolak). Semua atomik. Memakai artist_gate_ok() = is_admin() (hanya pemilik) + admin_gate() (izin staff menyusul) ----
-- 5.1 Edit teks / daftar. Urutan: (1) tulis artist_history  (2) ubah artists / daftar  (3) tandai edit approved.
create or replace function public.artist_review_edit(p_id uuid, p_approve boolean, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.artist_edits; cur text; arr jsonb; v_nama text;
begin
  if not public.artist_gate_ok() then raise exception 'Hanya admin.' using errcode = '42501'; end if;
  select * into e from public.artist_edits where id = p_id for update;
  if not found then raise exception 'edit_not_found'; end if;
  if e.status <> 'pending' then raise exception 'sudah_diproses'; end if;

  if not coalesce(p_approve, false) then
    update public.artist_edits set status = 'rejected', catatan_admin = nullif(btrim(p_catatan),''),
      reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;

  perform 1 from public.artists where id = e.artist_id for update;
  if not found then raise exception 'artist_not_found'; end if;
  cur := public.artist_current_value(e.artist_id, e.field);   -- nilai SEBENARNYA saat ini (bisa beda dari nilai_lama saat diajukan)
  select nullif(btrim(p.nickname),'') into v_nama from public.profiles p where p.id = e.dibuat_oleh;
  v_nama := coalesce(v_nama, 'Pengguna');

  -- (1) history DULU
  insert into public.artist_history(artist_id, field, nilai_lama, nilai_baru, edited_by, edited_by_nama, alasan, bukti_link)
  values (e.artist_id, e.field, cur, e.nilai_baru, e.dibuat_oleh, v_nama, e.alasan, e.bukti_link);

  -- (2) baru terapkan
  perform set_config('gwm.artist_logged', 'on', true);
  if e.field in ('links','members','alias','songs') then
    arr := e.nilai_baru::jsonb;
    if jsonb_typeof(arr) <> 'array' then raise exception 'json_invalid'; end if;
    if e.field = 'links' then
      delete from public.artist_links where artist_id = e.artist_id;
      insert into public.artist_links(artist_id, platform, url, is_primary)
        select e.artist_id, x->>'platform', btrim(x->>'url'), coalesce((x->>'is_primary')::boolean, false) from jsonb_array_elements(arr) x;
    elsif e.field = 'members' then
      delete from public.artist_members where artist_id = e.artist_id;
      insert into public.artist_members(artist_id, nama, peran, tahun_masuk, tahun_keluar, status)
        select e.artist_id, btrim(x->>'nama'), nullif(btrim(x->>'peran'),''), nullif(x->>'tahun_masuk','')::int,
               nullif(x->>'tahun_keluar','')::int, coalesce(nullif(x->>'status',''),'aktif') from jsonb_array_elements(arr) x;
    elsif e.field = 'alias' then
      delete from public.artist_alias where artist_id = e.artist_id;
      insert into public.artist_alias(artist_id, nama_lain, keterangan)
        select e.artist_id, btrim(x->>'nama_lain'), nullif(btrim(x->>'keterangan'),'') from jsonb_array_elements(arr) x;
    else
      delete from public.artist_songs where artist_id = e.artist_id;
      insert into public.artist_songs(artist_id, urutan, judul)
        select e.artist_id, t.ord::int, btrim(t.x->>'judul') from jsonb_array_elements(arr) with ordinality t(x, ord);
    end if;
  end if;
  update public.artists set
    nama_panggung       = case when e.field = 'nama_panggung'       then e.nilai_baru else nama_panggung end,
    nama_asli           = case when e.field = 'nama_asli'           then e.nilai_baru else nama_asli end,
    genre               = case when e.field = 'genre'               then e.nilai_baru else genre end,
    kota_asal           = case when e.field = 'kota_asal'           then e.nilai_baru else kota_asal end,
    tahun_aktif_mulai   = case when e.field = 'tahun_aktif_mulai'   then nullif(e.nilai_baru,'')::int else tahun_aktif_mulai end,
    tahun_aktif_selesai = case when e.field = 'tahun_aktif_selesai' then nullif(e.nilai_baru,'')::int else tahun_aktif_selesai end,
    bio_singkat         = case when e.field = 'bio_singkat'         then e.nilai_baru else bio_singkat end,
    label               = case when e.field = 'label'               then e.nilai_baru else label end,
    last_edited_by = e.dibuat_oleh, last_edited_at = now()
  where id = e.artist_id;
  perform set_config('gwm.artist_logged', 'off', true);

  -- (3) tandai
  update public.artist_edits set status = 'approved', catatan_admin = nullif(btrim(p_catatan),''),
    reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  return jsonb_build_object('ok', true, 'status', 'approved', 'stale', cur is distinct from e.nilai_lama);
end $$;
revoke all on function public.artist_review_edit(uuid, boolean, text) from public, anon;
grant execute on function public.artist_review_edit(uuid, boolean, text) to authenticated;

-- 5.2 Foto. Panel admin lebih dulu MEMINDAHKAN file dari bucket 'artist-photos-queue' ke 'artist-photos' (Storage API move),
--     lalu memanggil fungsi ini dengan p_public_path = path baru di bucket publik.
create or replace function public.artist_review_photo(p_id uuid, p_approve boolean, p_catatan text default null,
                                                      p_public_path text default null, p_main boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q public.artist_photo_queue; v_nama text; v_main boolean;
begin
  if not public.artist_gate_ok() then raise exception 'Hanya admin.' using errcode = '42501'; end if;
  select * into q from public.artist_photo_queue where id = p_id for update;
  if not found then raise exception 'foto_tidak_ditemukan'; end if;
  if q.status <> 'pending' then raise exception 'sudah_diproses'; end if;

  if not coalesce(p_approve, false) then
    update public.artist_photo_queue set status = 'rejected', catatan_admin = nullif(btrim(p_catatan),''),
      reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;

  if p_public_path is null or p_public_path !~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$' or char_length(p_public_path) > 299 or p_public_path like '%..%' then
    raise exception 'path_tidak_valid'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'artist-photos' and name = p_public_path) then
    raise exception 'file_not_found'; end if;
  if exists (select 1 from public.artist_photos where storage_path = p_public_path) then raise exception 'path_sudah_dipakai'; end if;

  select nullif(btrim(p.nickname),'') into v_nama from public.profiles p where p.id = q.uploaded_by;
  v_nama := coalesce(v_nama, 'Pengguna');
  v_main := coalesce(p_main, false) or not exists (select 1 from public.artist_photos where artist_id = q.artist_id and is_main);

  insert into public.artist_history(artist_id, field, nilai_lama, nilai_baru, edited_by, edited_by_nama, alasan)   -- history DULU
  values (q.artist_id, 'foto', null, p_public_path, q.uploaded_by, v_nama, 'Foto baru disetujui');
  insert into public.artist_photos(artist_id, storage_path, caption, sumber, uploaded_by, is_main)
  values (q.artist_id, p_public_path, q.caption, q.sumber, q.uploaded_by, v_main);
  update public.artists set last_edited_by = q.uploaded_by, last_edited_at = now() where id = q.artist_id;
  update public.artist_photo_queue set status = 'approved', catatan_admin = nullif(btrim(p_catatan),''),
    reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  return jsonb_build_object('ok', true, 'status', 'approved', 'is_main', v_main);
end $$;
revoke all on function public.artist_review_photo(uuid, boolean, text, text, boolean) from public, anon;
grant execute on function public.artist_review_photo(uuid, boolean, text, text, boolean) to authenticated;

-- 5.3 Laporan
create or replace function public.artist_resolve_report(p_id uuid, p_resolve boolean, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.artist_reports;
begin
  if not public.artist_gate_ok() then raise exception 'Hanya admin.' using errcode = '42501'; end if;
  select * into r from public.artist_reports where id = p_id for update;
  if not found then raise exception 'laporan_tidak_ditemukan'; end if;
  if r.status <> 'open' then raise exception 'sudah_diproses'; end if;
  update public.artist_reports set status = case when coalesce(p_resolve,false) then 'resolved' else 'dismissed' end,
    catatan_admin = nullif(btrim(p_catatan),''), reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.artist_resolve_report(uuid, boolean, text) from public, anon;
grant execute on function public.artist_resolve_report(uuid, boolean, text) to authenticated;

-- 6) RLS + hak akses -----------------------------------------------------------------------------------------
-- Cabut dulu hak bawaan Supabase (anon/authenticated otomatis dapat ALL pada tabel baru), lalu beri satu per satu. (artists TIDAK ikut: lihat 6.1b)
revoke all on public.artist_links, public.artist_members, public.artist_alias, public.artist_songs,
  public.artist_photos, public.artist_edits, public.artist_photo_queue, public.artist_history, public.artist_reports
  from anon, authenticated;

-- 6.1 Data tayang (tabel anak): publik baca; tulis hanya admin
do $$ declare t text; begin
  foreach t in array array['artist_links','artist_members','artist_alias','artist_songs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_r', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t||'_r', t);
    execute format('drop policy if exists %I on public.%I', t||'_i', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.artist_gate_ok())', t||'_i', t);
    execute format('drop policy if exists %I on public.%I', t||'_u', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.artist_gate_ok()) with check (public.artist_gate_ok())', t||'_u', t);
    execute format('drop policy if exists %I on public.%I', t||'_d', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.artist_gate_ok())', t||'_d', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 6.1b artists (tabel lama, policy lama "admin kelola artists" dibiarkan): tambah baca publik. Kolom internal kind & note
--      TIDAK diberikan ke anon. Akibatnya anon tidak bisa select=* ; sebutkan kolomnya (id,slug,nama_panggung,...).
--      Catatan: pengguna LOGIN biasa masih bisa membaca semua kolom (hak tabel lama dipertahankan agar panel/stat tidak rusak).
alter table public.artists enable row level security;
drop policy if exists artists_r on public.artists;
create policy artists_r on public.artists for select to anon, authenticated using (true);
revoke all on public.artists from anon;
grant select (id, name, slug, nama_panggung, nama_asli, genre, kota_asal, tahun_aktif_mulai, tahun_aktif_selesai, bio_singkat, label,
              verified, status, last_edited_by, last_edited_at, created_at, updated_at) on public.artists to anon;

-- 6.2 Foto tayang: publik hanya yang status='approved'
alter table public.artist_photos enable row level security;
drop policy if exists artist_photos_r on public.artist_photos;
create policy artist_photos_r on public.artist_photos for select to anon, authenticated using (status = 'approved');
drop policy if exists artist_photos_i on public.artist_photos;
create policy artist_photos_i on public.artist_photos for insert to authenticated with check (public.artist_gate_ok());
drop policy if exists artist_photos_u on public.artist_photos;
create policy artist_photos_u on public.artist_photos for update to authenticated using (public.artist_gate_ok()) with check (public.artist_gate_ok());
drop policy if exists artist_photos_d on public.artist_photos;
create policy artist_photos_d on public.artist_photos for delete to authenticated using (public.artist_gate_ok());
grant select on public.artist_photos to anon, authenticated;
grant insert, update, delete on public.artist_photos to authenticated;

-- 6.3 History: publik baca (laporan publik); tidak ada akses tulis dari API sama sekali
alter table public.artist_history enable row level security;
drop policy if exists artist_history_r on public.artist_history;
create policy artist_history_r on public.artist_history for select to anon, authenticated using (true);
grant select on public.artist_history to anon, authenticated;

-- 6.4 Antrean + laporan: anon TIDAK punya akses. Login: kirim & lihat milik sendiri. Admin: lihat semua + hapus (ubah status hanya lewat RPC).
alter table public.artist_edits enable row level security;
drop policy if exists artist_edits_r on public.artist_edits;
create policy artist_edits_r on public.artist_edits for select to authenticated using (dibuat_oleh = auth.uid() or public.artist_gate_ok());
drop policy if exists artist_edits_i on public.artist_edits;
create policy artist_edits_i on public.artist_edits for insert to authenticated with check (dibuat_oleh = auth.uid() and status = 'pending');
drop policy if exists artist_edits_d on public.artist_edits;
create policy artist_edits_d on public.artist_edits for delete to authenticated using (public.artist_gate_ok());
grant select, insert, delete on public.artist_edits to authenticated;

alter table public.artist_photo_queue enable row level security;
drop policy if exists artist_photo_queue_r on public.artist_photo_queue;
create policy artist_photo_queue_r on public.artist_photo_queue for select to authenticated using (uploaded_by = auth.uid() or public.artist_gate_ok());
drop policy if exists artist_photo_queue_i on public.artist_photo_queue;
create policy artist_photo_queue_i on public.artist_photo_queue for insert to authenticated with check (uploaded_by = auth.uid() and status = 'pending');
drop policy if exists artist_photo_queue_d on public.artist_photo_queue;
create policy artist_photo_queue_d on public.artist_photo_queue for delete to authenticated using (public.artist_gate_ok());
grant select, insert, delete on public.artist_photo_queue to authenticated;

alter table public.artist_reports enable row level security;
drop policy if exists artist_reports_r on public.artist_reports;
create policy artist_reports_r on public.artist_reports for select to authenticated using (dilaporkan_oleh = auth.uid() or public.artist_gate_ok());
drop policy if exists artist_reports_i on public.artist_reports;
create policy artist_reports_i on public.artist_reports for insert to authenticated with check (dilaporkan_oleh = auth.uid() and status = 'open');
drop policy if exists artist_reports_d on public.artist_reports;
create policy artist_reports_d on public.artist_reports for delete to authenticated using (public.artist_gate_ok());
grant select, insert, delete on public.artist_reports to authenticated;

-- 7) Storage ------------------------------------------------------------------------------------------------
-- 'artist-photos'       : PUBLIK (hanya foto yang sudah ACC). Tulis: pemilik saja. Tanpa kebijakan select = tidak bisa di-list anon.
-- 'artist-photos-queue' : PRIVAT. Upload ke folder <user_id>/ milik sendiri; yang bisa baca hanya pengunggah dan pemilik.
-- Kebijakan storage memakai artist_owner_ok() = is_owner() + admin_gate() (BUKAN is_admin()) sengaja: schema_rbac.sql memetakan semua kebijakan is_admin() pada
-- storage.objects INSERT/DELETE ke izin posters.*, sehingga staff pengunggah poster ikut bisa menulis ke bucket artis.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values
  ('artist-photos',       'artist-photos',       true,  5242880, array['image/jpeg','image/png','image/webp']),
  ('artist-photos-queue', 'artist-photos-queue', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists artist_q_ins on storage.objects;
create policy artist_q_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'artist-photos-queue' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists artist_q_sel on storage.objects;
create policy artist_q_sel on storage.objects for select to authenticated
  using (bucket_id = 'artist-photos-queue' and ((storage.foldername(name))[1] = auth.uid()::text or public.artist_owner_ok()));
drop policy if exists artist_q_upd on storage.objects;
create policy artist_q_upd on storage.objects for update to authenticated using (bucket_id = 'artist-photos-queue' and public.artist_owner_ok());
drop policy if exists artist_q_del on storage.objects;
create policy artist_q_del on storage.objects for delete to authenticated using (bucket_id = 'artist-photos-queue' and public.artist_owner_ok());
drop policy if exists artist_p_ins on storage.objects;
create policy artist_p_ins on storage.objects for insert to authenticated with check (bucket_id = 'artist-photos' and public.artist_owner_ok());
drop policy if exists artist_p_upd on storage.objects;
create policy artist_p_upd on storage.objects for update to authenticated using (bucket_id = 'artist-photos' and public.artist_owner_ok());
drop policy if exists artist_p_del on storage.objects;
create policy artist_p_del on storage.objects for delete to authenticated using (bucket_id = 'artist-photos' and public.artist_owner_ok());

comment on table public.artist_links is 'schema_artis v2'; comment on table public.artist_members is 'schema_artis v2';
comment on table public.artist_alias is 'schema_artis v2'; comment on table public.artist_songs is 'schema_artis v2';
comment on table public.artist_photos is 'schema_artis v2'; comment on table public.artist_edits is 'schema_artis v2';
comment on table public.artist_photo_queue is 'schema_artis v2'; comment on table public.artist_history is 'schema_artis v2';
comment on table public.artist_reports is 'schema_artis v2';

-- ============================================================================
-- CEK SETELAH DIJALANKAN (jalankan satu per satu di SQL Editor):
--   1) Semua tabel RLS aktif (semua harus true):
--        select tablename, rowsecurity from pg_tables where schemaname='public' and tablename like 'artist%' order by 1;
--   2) Daftar kebijakan:
--        select tablename, policyname, cmd, roles from pg_policies where tablename like 'artist%' order by 1, 2;
--   3) Anon TIDAK boleh membaca antrean (harus error "permission denied"):
--        begin; set local role anon; select count(*) from public.artist_edits; rollback;
--   4) Anon boleh membaca artis (harus 272), tapi TIDAK boleh membaca kolom internal (harus error permission denied):
--        begin; set local role anon; select count(*) from public.artists; rollback;
--        begin; set local role anon; select note from public.artists limit 1; rollback;
--   5) Slug terisi semua dan unik (kedua angka harus sama dengan jumlah baris):
--        select count(*), count(slug), count(distinct slug) from public.artists;
-- ============================================================================

-- Lanjutan: jalankan juga supabase/patch_artis_riwayat.sql, lalu supabase/patch_artis_validasi.sql setelah berkas ini.
