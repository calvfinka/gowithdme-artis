-- patch_artis_riwayat.sql: batas panjang isian, ganti/batalkan usulan sendiri, dan Kembalikan dari riwayat.
-- Jalankan SETELAH schema_artis.sql. Aman diulang.

create or replace function public.artist_edit_len() returns trigger
language plpgsql set search_path = public as $f$
begin
  if new.field in ('members','alias','songs') and exists (
    select 1 from jsonb_array_elements(new.nilai_baru::jsonb) x
    where char_length(coalesce(x->>'nama','')) > 80 or char_length(coalesce(x->>'peran','')) > 80
       or char_length(coalesce(x->>'nama_lain','')) > 80 or char_length(coalesce(x->>'keterangan','')) > 200
       or char_length(coalesce(x->>'judul','')) > 120)
  then raise exception 'teks_terlalu_panjang'; end if;
  return new;
end $f$;
drop trigger if exists artist_edit_zlen on public.artist_edits;
create trigger artist_edit_zlen before insert on public.artist_edits for each row execute function public.artist_edit_len();

-- Pengaju membatalkan usulannya sendiri selama masih menunggu.
create or replace function public.artist_cancel_edit(p_id uuid) returns void
language plpgsql security definer set search_path = public as $f$
begin
  delete from public.artist_edits where id = p_id and dibuat_oleh = auth.uid() and status = 'pending';
  if not found then raise exception 'sudah_diproses'; end if;
end $f$;
revoke all on function public.artist_cancel_edit(uuid) from public, anon;
grant execute on function public.artist_cancel_edit(uuid) to authenticated;

-- Ganti usulan yang masih menunggu. Satu transaksi: bila isian baru ditolak, usulan lama tetap ada.
create or replace function public.artist_replace_edit(p_id uuid, p_nilai text, p_alasan text default null, p_bukti text default null)
returns void language plpgsql security definer set search_path = public as $f$
declare e public.artist_edits;
begin
  delete from public.artist_edits where id = p_id and dibuat_oleh = auth.uid() and status = 'pending' returning * into e;
  if e.id is null then raise exception 'sudah_diproses'; end if;
  insert into public.artist_edits(artist_id, field, nilai_baru, alasan, bukti_link, dibuat_oleh)
  values (e.artist_id, e.field, p_nilai, p_alasan, p_bukti, auth.uid());
end $f$;
revoke all on function public.artist_replace_edit(uuid, text, text, text) from public, anon;
grant execute on function public.artist_replace_edit(uuid, text, text, text) to authenticated;

-- Kembalikan satu perubahan di riwayat ke nilai sebelumnya (khusus admin). Pengembalian ikut tercatat.
-- Untuk foto: foto yang ditambahkan dicabut; berkasnya dihapus oleh panel lewat Storage API.
create or replace function public.artist_restore(p_history uuid, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare h public.artist_history; cur text; arr jsonb; ph public.artist_photos;
begin
  if not public.artist_gate_ok() then raise exception 'Hanya admin.' using errcode = '42501'; end if;
  select * into h from public.artist_history where id = p_history;
  if not found then raise exception 'riwayat_tidak_ditemukan'; end if;
  perform 1 from public.artists where id = h.artist_id for update;

  if h.field = 'foto' then
    if h.nilai_baru is null then raise exception 'tidak_bisa_dikembalikan'; end if;
    delete from public.artist_photos where artist_id = h.artist_id and storage_path = h.nilai_baru returning * into ph;
    if ph.id is null then raise exception 'foto_tidak_ditemukan'; end if;
    if ph.is_main then
      update public.artist_photos set is_main = true where id = (select id from public.artist_photos
        where artist_id = h.artist_id order by created_at desc limit 1);
    end if;
    insert into public.artist_history(artist_id, field, nilai_lama, nilai_baru, edited_by, edited_by_nama, alasan)
    values (h.artist_id, 'foto', ph.storage_path, null, auth.uid(), 'Admin', 'Foto dicabut admin');
    return jsonb_build_object('ok', true, 'hapus', ph.storage_path);
  end if;

  if h.field not in ('nama_panggung','nama_asli','genre','kota_asal','tahun_aktif_mulai','tahun_aktif_selesai',
                     'bio_singkat','label','links','members','alias','songs') then
    raise exception 'tidak_bisa_dikembalikan'; end if;
  if not coalesce(p_force, false) and exists (select 1 from public.artist_history
       where artist_id = h.artist_id and field = h.field and created_at > h.created_at) then
    raise exception 'sudah_berubah'; end if;
  cur := public.artist_current_value(h.artist_id, h.field);

  insert into public.artist_history(artist_id, field, nilai_lama, nilai_baru, edited_by, edited_by_nama, alasan)
  values (h.artist_id, h.field, cur, h.nilai_lama, auth.uid(), 'Admin', 'Dikembalikan admin');

  perform set_config('gwm.artist_logged', 'on', true);
  if h.field in ('links','members','alias','songs') then
    arr := coalesce(h.nilai_lama, '[]')::jsonb;
    if h.field = 'links' then
      delete from public.artist_links where artist_id = h.artist_id;
      insert into public.artist_links(artist_id, platform, url, is_primary)
        select h.artist_id, x->>'platform', x->>'url', coalesce((x->>'is_primary')::boolean, false) from jsonb_array_elements(arr) x;
    elsif h.field = 'members' then
      delete from public.artist_members where artist_id = h.artist_id;
      insert into public.artist_members(artist_id, nama, peran, tahun_masuk, tahun_keluar, status)
        select h.artist_id, x->>'nama', x->>'peran', (x->>'tahun_masuk')::int, (x->>'tahun_keluar')::int,
               coalesce(x->>'status', 'aktif') from jsonb_array_elements(arr) x;
    elsif h.field = 'alias' then
      delete from public.artist_alias where artist_id = h.artist_id;
      insert into public.artist_alias(artist_id, nama_lain, keterangan)
        select h.artist_id, x->>'nama_lain', x->>'keterangan' from jsonb_array_elements(arr) x;
    else
      delete from public.artist_songs where artist_id = h.artist_id;
      insert into public.artist_songs(artist_id, urutan, judul)
        select h.artist_id, t.ord::int, t.x->>'judul' from jsonb_array_elements(arr) with ordinality t(x, ord);
    end if;
  else
    update public.artists set
      nama_panggung       = case when h.field = 'nama_panggung'       then h.nilai_lama else nama_panggung end,
      nama_asli           = case when h.field = 'nama_asli'           then h.nilai_lama else nama_asli end,
      genre               = case when h.field = 'genre'               then h.nilai_lama else genre end,
      kota_asal           = case when h.field = 'kota_asal'           then h.nilai_lama else kota_asal end,
      tahun_aktif_mulai   = case when h.field = 'tahun_aktif_mulai'   then h.nilai_lama::int else tahun_aktif_mulai end,
      tahun_aktif_selesai = case when h.field = 'tahun_aktif_selesai' then h.nilai_lama::int else tahun_aktif_selesai end,
      bio_singkat         = case when h.field = 'bio_singkat'         then h.nilai_lama else bio_singkat end,
      label               = case when h.field = 'label'               then h.nilai_lama else label end
    where id = h.artist_id;
  end if;
  update public.artists set last_edited_by = auth.uid(), last_edited_at = now() where id = h.artist_id;
  perform set_config('gwm.artist_logged', 'off', true);
  return jsonb_build_object('ok', true);
end $f$;
revoke all on function public.artist_restore(uuid, boolean) from public, anon;
grant execute on function public.artist_restore(uuid, boolean) to authenticated;
