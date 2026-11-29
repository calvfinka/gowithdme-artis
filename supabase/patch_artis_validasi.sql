-- patch_artis_validasi.sql: tolak sejak dikirim usulan yang pasti gagal saat admin menekan Setujui
-- (link kembar, dua link utama satu platform, alias kembar, tahun keluar < tahun masuk, status anggota tak dikenal).
-- Jalankan SETELAH schema_artis.sql dan patch_artis_riwayat.sql. Aman diulang. Kode error: item_tidak_valid.
create or replace function public.artist_edit_dup() returns trigger
language plpgsql set search_path = public as $f$
declare arr jsonb;
begin
  if new.field not in ('links','members','alias') then return new; end if;
  arr := new.nilai_baru::jsonb;
  if new.field = 'links' then
    if (select count(*) <> count(distinct (x->>'platform') || ' ' || lower(btrim(x->>'url'))) from jsonb_array_elements(arr) x)
       or exists (select 1 from jsonb_array_elements(arr) x where coalesce((x->>'is_primary')::boolean, false)
                  group by x->>'platform' having count(*) > 1)
    then raise exception 'item_tidak_valid'; end if;
  elsif new.field = 'alias' then
    if (select count(*) <> count(distinct lower(btrim(x->>'nama_lain'))) from jsonb_array_elements(arr) x)
    then raise exception 'item_tidak_valid'; end if;
  else
    if exists (select 1 from jsonb_array_elements(arr) x
       where coalesce(nullif(x->>'status',''),'aktif') not in ('aktif','keluar','hiatus')
          or nullif(x->>'tahun_masuk','') !~ '^[0-9]{4}$' and nullif(x->>'tahun_masuk','') is not null
          or nullif(x->>'tahun_keluar','') !~ '^[0-9]{4}$' and nullif(x->>'tahun_keluar','') is not null) then
      raise exception 'item_tidak_valid'; end if;
    if exists (select 1 from jsonb_array_elements(arr) x
       where nullif(x->>'tahun_masuk','') is not null and nullif(x->>'tahun_keluar','') is not null
         and (x->>'tahun_keluar')::int < (x->>'tahun_masuk')::int) then
      raise exception 'item_tidak_valid'; end if;
  end if;
  return new;
end $f$;
drop trigger if exists artist_edit_zdup on public.artist_edits;
create trigger artist_edit_zdup before insert on public.artist_edits for each row execute function public.artist_edit_dup();
