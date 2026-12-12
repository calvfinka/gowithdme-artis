-- API Developer Tahap 1: aplikasi, kunci, pemakaian. Aman diulang (idempoten). Hanya MENAMBAH objek baru.
-- Alur: pengembang masuk > ajukan aplikasi (api_app_create) > pemilik menyetujui (api_admin_review)
--       > pengembang membuat kunci (api_key_issue, tampil SEKALI) > Edge Function `api` memeriksa lewat api_authorize.
-- Kunci asli TIDAK pernah disimpan, hanya sha256-nya. Tabel tertutup untuk anon/authenticated; semua lewat fungsi.
-- Butuh: pgcrypto (schema extensions), is_owner() dari schema_rbac.sql, pg_cron (opsional, untuk pembersihan).

-- 1) Katalog scope ---------------------------------------------------------------------
create or replace function api_all_scopes() returns text[] language sql immutable as
$$ select array['events:read','mountains:read','artists:read']::text[] $$;

-- 2) Aplikasi ----------------------------------------------------------------------------
create table if not exists api_apps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 3 and 60),
  descr text check (descr is null or char_length(descr) <= 500),
  site_url text check (site_url is null or site_url ~ '^https://[^\s]{4,200}$'),
  scopes_wanted text[] not null default '{events:read}',
  scopes text[] not null default '{}',                       -- yang disetujui
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  rate_per_min int not null default 60 check (rate_per_min between 1 and 600),
  daily_quota int not null default 5000 check (daily_quota between 1 and 1000000),
  review_note text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists api_apps_owner_idx on api_apps(owner_id);
create index if not exists api_apps_status_idx on api_apps(status) where status='pending';

-- 3) Kunci (hanya hash) --------------------------------------------------------------------
create table if not exists api_keys (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references api_apps(id) on delete cascade,
  key_prefix text not null,                                  -- 8 hex pertama, untuk dikenali di dasbor
  key_hash text not null unique,                             -- sha256 hex dari kunci utuh
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz
);
create index if not exists api_keys_app_idx on api_keys(app_id);

-- 4) Pemakaian: ember per menit (dibersihkan) dan per hari -----------------------------------
create table if not exists api_usage_min (
  key_id uuid not null references api_keys(id) on delete cascade,
  bucket timestamptz not null,
  n int not null default 0,
  primary key (key_id, bucket)
);
create table if not exists api_usage_day (
  key_id uuid not null references api_keys(id) on delete cascade,
  day date not null,
  n int not null default 0,
  primary key (key_id, day)
);

-- 5) Data gunung (diisi dari js/gunung-data.js oleh tools/gen_api_gunung_sql.py) -----------------
create table if not exists api_mountains (
  slug text primary key,
  name text not null,
  province text not null,
  altitude_mdpl int
);

-- 6) RLS dan hak akses: tutup rapat ---------------------------------------------------------------
alter table api_apps enable row level security;
alter table api_keys enable row level security;
alter table api_usage_min enable row level security;
alter table api_usage_day enable row level security;
alter table api_mountains enable row level security;

revoke all on api_apps, api_keys, api_usage_min, api_usage_day, api_mountains from anon, authenticated;
-- Pengembang boleh MELIHAT aplikasinya dan kunci (tanpa hash). Menulis hanya lewat fungsi di bawah.
grant select on api_apps to authenticated;
grant select (id, app_id, key_prefix, created_at, expires_at, revoked_at, last_used_at) on api_keys to authenticated;

drop policy if exists api_apps_sel on api_apps;
create policy api_apps_sel on api_apps for select to authenticated using (owner_id = auth.uid() or is_owner());
drop policy if exists api_keys_sel on api_keys;
create policy api_keys_sel on api_keys for select to authenticated
  using (exists (select 1 from api_apps a where a.id = app_id and (a.owner_id = auth.uid() or is_owner())));

-- 7) Fungsi untuk pengembang (login) ----------------------------------------------------------------
create or replace function api_app_create(p_name text, p_descr text, p_url text, p_scopes text[])
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); sc text[]; nid uuid;
begin
  if uid is null then raise exception 'Masuk dulu.' using errcode = '28000'; end if;
  sc := coalesce(p_scopes, '{events:read}');
  if cardinality(sc) = 0 or exists (select 1 from unnest(sc) x where x <> all (api_all_scopes())) then
    raise exception 'Scope tidak dikenal.' using errcode = '22023';
  end if;
  if (select count(*) from api_apps where owner_id = uid and status in ('pending','approved','suspended')) >= 3 then
    raise exception 'Maksimal 3 aplikasi aktif/menunggu per akun.' using errcode = '53400';
  end if;
  if (select count(*) from api_apps where owner_id = uid and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Terlalu banyak pengajuan hari ini.' using errcode = '53400';
  end if;
  insert into api_apps(owner_id, name, descr, site_url, scopes_wanted)
  values (uid, btrim(p_name), nullif(btrim(coalesce(p_descr,'')), ''), nullif(btrim(coalesce(p_url,'')), ''), sc)
  returning id into nid;
  return nid;
end $$;

-- Buat kunci baru. Hanya pemilik aplikasi yang sudah disetujui. Mengembalikan kunci utuh SEKALI.
create or replace function api_key_issue(p_app uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare a api_apps; k text; kid uuid;
begin
  select * into a from api_apps where id = p_app and owner_id = auth.uid();
  if not found then raise exception 'Aplikasi tidak ditemukan.' using errcode = '42501'; end if;
  if a.status <> 'approved' then raise exception 'Aplikasi belum disetujui.' using errcode = '42501'; end if;
  if (select count(*) from api_keys where app_id = a.id and revoked_at is null and (expires_at is null or expires_at > now())) >= 2 then
    raise exception 'Maksimal 2 kunci aktif (untuk pergantian). Cabut satu dulu.' using errcode = '53400';
  end if;
  k := 'gwd_live_' || encode(gen_random_bytes(24), 'hex');
  insert into api_keys(app_id, key_prefix, key_hash)
  values (a.id, substr(k, 10, 8), encode(digest(k, 'sha256'), 'hex')) returning id into kid;
  return k;
end $$;

create or replace function api_key_revoke(p_key uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update api_keys set revoked_at = now()
   where id = p_key and revoked_at is null
     and exists (select 1 from api_apps a where a.id = app_id and a.owner_id = auth.uid());
  return found;
end $$;

-- 8) Fungsi pemilik (persetujuan manual) ----------------------------------------------------------------
create or replace function api_admin_review(p_app uuid, p_decision text, p_scopes text[] default null,
  p_rate int default null, p_quota int default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a api_apps; sc text[];
begin
  if not is_owner() then raise exception 'Hanya pemilik.' using errcode = '42501'; end if;
  if p_decision not in ('approved','rejected','suspended') then raise exception 'Keputusan tidak valid.' using errcode = '22023'; end if;
  select * into a from api_apps where id = p_app;
  if not found then raise exception 'Aplikasi tidak ada.' using errcode = '42704'; end if;
  sc := coalesce(p_scopes, a.scopes_wanted);
  if exists (select 1 from unnest(sc) x where x <> all (api_all_scopes())) then raise exception 'Scope tidak dikenal.' using errcode = '22023'; end if;
  update api_apps set status = p_decision,
    scopes = case when p_decision = 'approved' then sc else scopes end,
    rate_per_min = coalesce(p_rate, rate_per_min), daily_quota = coalesce(p_quota, daily_quota),
    review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_app;
  -- Ditolak = kunci dicabut. Ditangguhkan = kunci tetap ada tapi api_authorize menolak (bisa dipulihkan).
  if p_decision = 'rejected' then
    update api_keys set revoked_at = coalesce(revoked_at, now()) where app_id = p_app;
  end if;
  insert into admin_audit(actor, action, target, detail)
  values (auth.uid(), 'api.review', p_app, jsonb_build_object('decision', p_decision, 'scopes', sc, 'note', p_note));
end $$;

-- 9) Pemeriksaan kunci untuk Edge Function (HANYA service_role) ----------------------------------------------
-- Satu panggilan: validasi + hitung pemakaian. Kunci salah/dicabut tidak menulis apa pun (tahan banjir).
create or replace function api_authorize(p_hash text, p_scope text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k api_keys; a api_apps; m int; d int; bk timestamptz := date_trunc('minute', now()); dy date := (now() at time zone 'Asia/Jakarta')::date;
begin
  select * into k from api_keys where key_hash = p_hash;
  if not found or k.revoked_at is not null or (k.expires_at is not null and k.expires_at <= now()) then
    return jsonb_build_object('ok', false, 'code', 401, 'reason', 'invalid_key');
  end if;
  select * into a from api_apps where id = k.app_id;
  if a.status <> 'approved' then return jsonb_build_object('ok', false, 'code', 403, 'reason', 'app_not_active'); end if;
  if p_scope <> all (a.scopes) then return jsonb_build_object('ok', false, 'code', 403, 'reason', 'scope_denied'); end if;

  insert into api_usage_min(key_id, bucket, n) values (k.id, bk, 1)
    on conflict (key_id, bucket) do update set n = api_usage_min.n + 1 returning n into m;
  if m > a.rate_per_min then
    return jsonb_build_object('ok', false, 'code', 429, 'reason', 'rate_limited', 'limit', a.rate_per_min, 'remaining', 0,
      'retry_after', 60 - extract(second from now())::int);
  end if;
  insert into api_usage_day(key_id, day, n) values (k.id, dy, 1)
    on conflict (key_id, day) do update set n = api_usage_day.n + 1 returning n into d;
  if d > a.daily_quota then
    return jsonb_build_object('ok', false, 'code', 429, 'reason', 'daily_quota', 'limit', a.daily_quota, 'remaining', 0);
  end if;
  update api_keys set last_used_at = now() where id = k.id and (last_used_at is null or last_used_at < now() - interval '5 minutes');
  return jsonb_build_object('ok', true, 'app', a.name, 'limit', a.rate_per_min, 'remaining', greatest(a.rate_per_min - m, 0),
    'daily_remaining', greatest(a.daily_quota - d, 0));
end $$;

-- 10) Data publik untuk API (sama dengan whitelist tools/gen_api.py; TANPA poster, kontak WA, afiliasi, dst) -----------
create or replace function api_events_v1(p_limit int default 50, p_offset int default 0, p_city text default null,
  p_category text default null, p_from date default null, p_slug text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with src as (
    select e.*, c.name as city_name from events e left join cities c on c.id = e.city_id
    where e.status = 'published' and not coalesce(e.is_community, false) and e.slug is not null
      and (p_slug is null or e.slug = p_slug)
      and (p_city is null or lower(c.name) = lower(p_city) or c.slug = lower(p_city))
      and (p_category is null or e.category = p_category)
      and (p_from is null or coalesce(e.end_date, e.event_date) >= p_from)
  ), page as (
    select * from src order by event_date, slug limit least(greatest(p_limit,1),100) offset greatest(p_offset,0)
  )
  select jsonb_build_object(
    'total', (select count(*) from src),
    'data', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'slug', slug, 'title', title, 'title_en', title_en, 'category', category, 'genre', genre,
      'city', city_name, 'venue', venue, 'event_date', event_date, 'end_date', end_date, 'price_label', price_label,
      'description', description, 'description_en', description_en, 'lineup', lineup, 'organizer', organizer,
      'ticket_url', ticket_url, 'mountain', mountain, 'altitude_mdpl', altitude_mdpl, 'difficulty', difficulty,
      'duration', duration, 'url', 'https://gowithdme.com/id/e/' || slug, 'url_en', 'https://gowithdme.com/en/e/' || slug)
      order by event_date, slug) from page), '[]'::jsonb)) $$;

create or replace function api_mountains_v1(p_limit int default 100, p_offset int default 0, p_province text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with src as (select * from api_mountains where p_province is null or lower(province) = lower(p_province)),
  page as (select * from src order by name limit least(greatest(p_limit,1),200) offset greatest(p_offset,0))
  select jsonb_build_object('total', (select count(*) from src),
    'data', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'name', name, 'province', province,
      'altitude_mdpl', altitude_mdpl) order by name) from page), '[]'::jsonb)) $$;

-- Fungsi data dan pemeriksa HANYA boleh dipanggil service_role (Edge Function), bukan anon/authenticated.
revoke all on function api_authorize(text, text), api_events_v1(int,int,text,text,date,text), api_mountains_v1(int,int,text) from public, anon, authenticated;
grant execute on function api_authorize(text, text), api_events_v1(int,int,text,text,date,text), api_mountains_v1(int,int,text) to service_role;
-- Fungsi pengembang: hanya yang sudah login.
revoke all on function api_app_create(text,text,text,text[]), api_key_issue(uuid), api_key_revoke(uuid),
  api_admin_review(uuid,text,text[],int,int,text) from public, anon;
grant execute on function api_app_create(text,text,text,text[]), api_key_issue(uuid), api_key_revoke(uuid),
  api_admin_review(uuid,text,text[],int,int,text) to authenticated;

-- 11) Pembersihan harian (pg_cron, bila ada): ember menit > 2 jam dan hari > 90 hari dibuang --------------------------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and not exists (select 1 from cron.job where jobname = 'api_usage_bersih') then
    perform cron.schedule('api_usage_bersih', '17 20 * * *',
      $q$ delete from public.api_usage_min where bucket < now() - interval '2 hours'; delete from public.api_usage_day where day < current_date - 90; $q$);
  end if;
exception when others then raise notice 'pg_cron dilewati: %', sqlerrm;
end $$;
