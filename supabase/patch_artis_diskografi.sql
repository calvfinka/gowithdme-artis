-- Field "discography" di alur usulan profil artis. Jalankan setelah tabel artist_discography ada. Aman diulang.
alter table public.artist_edits drop constraint if exists artist_edits_field_check;
alter table public.artist_edits add constraint artist_edits_field_check check (field in
  ('nama_panggung','nama_asli','genre','kota_asal','tahun_aktif_mulai','tahun_aktif_selesai','bio_singkat','label',
   'links','members','alias','songs','discography'));

do $patch$
declare
  fn text; d text; r text[]; pairs text[];
begin
  foreach fn in array array['artist_current_value','artist_edit_prepare','artist_edit_len','artist_review_edit','artist_restore'] loop
    select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = fn;
    if d is null then raise exception 'fungsi % tidak ada', fn; end if;
    continue when position('discography' in d) > 0;

    if fn = 'artist_current_value' then
      pairs := array[array[$a$when 'songs' then$a$,
        $b$when 'discography' then (select coalesce(jsonb_agg(jsonb_build_object('judul',g.judul,'jenis',g.jenis,'tahun',g.tahun,'catatan',g.catatan) order by g.tahun nulls last, g.judul),'[]'::jsonb)::text from public.artist_discography g where g.artist_id = a.id)
      when 'songs' then$b$]];
    elsif fn = 'artist_edit_prepare' then
      pairs := array[array[$a$'alias','songs'$a$, $b$'alias','songs','discography'$b$],
                     array[$a$when 'alias' then 10 else 5 end$a$, $b$when 'alias' then 10 when 'discography' then 30 else 5 end$b$]];
    elsif fn = 'artist_edit_len' then
      pairs := array[array[$a$'alias','songs'$a$, $b$'alias','songs','discography'$b$],
                     array[$a$or char_length(coalesce(x->>'judul','')) > 120)$a$,
                           $b$or char_length(coalesce(x->>'judul','')) > 120 or char_length(coalesce(x->>'catatan','')) > 200)$b$],
                     array[$a$return new;$a$,
                           $b$if new.field = 'discography' and exists (select 1 from jsonb_array_elements(new.nilai_baru::jsonb) x
        where coalesce(nullif(x->>'jenis',''),'single') not in ('single','ep','album','kolaborasi','lainnya')
           or (nullif(x->>'tahun','') is not null and (case when x->>'tahun' ~ '^[0-9]{4}$' then (x->>'tahun')::int not between 1900 and 2100 else true end)))
      then raise exception 'item_tidak_valid'; end if;
  return new;$b$]];
    else
      pairs := array[
        array[$a$'alias','songs'$a$, $b$'alias','songs','discography'$b$],
        array[case fn when 'artist_review_edit' then $a$elsif e.field = 'alias' then$a$ else $a$elsif h.field = 'alias' then$a$ end,
          replace($b$elsif X.field = 'discography' then
        delete from public.artist_discography where artist_id = X.artist_id;
        insert into public.artist_discography(artist_id, judul, jenis, tahun, catatan)
          select X.artist_id, btrim(t->>'judul'), coalesce(nullif(t->>'jenis',''),'single'), nullif(t->>'tahun','')::int, nullif(btrim(t->>'catatan'),'')
          from jsonb_array_elements(arr) t;
      elsif X.field = 'alias' then$b$, 'X.', case fn when 'artist_review_edit' then 'e.' else 'h.' end)]];
    end if;

    foreach r slice 1 in array pairs loop
      if position(r[1] in d) = 0 then raise exception 'pola tidak ditemukan di %: %', fn, r[1]; end if;
      d := replace(d, r[1], r[2]);
    end loop;
    execute d;
  end loop;
end
$patch$;
