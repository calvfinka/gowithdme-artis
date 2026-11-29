-- patch_artis_platform.sql: platform link resmi jadi 7 (instagram, spotify, youtube, tiktok, x, linktree, website).
-- Jalankan SETELAH schema_artis.sql, patch_artis_riwayat.sql, patch_artis_validasi.sql. Aman diulang.
-- Tempel di tab query baru, jalankan per bagian (BAGIAN 1, lalu 2, lalu 3).

-- BAGIAN 1: izinkan dua platform baru di tabel
alter table public.artist_links drop constraint if exists artist_links_platform_check;
alter table public.artist_links add constraint artist_links_platform_check
  check (platform in ('instagram','spotify','youtube','tiktok','x','linktree','website'));
-- akhir bagian 1

-- BAGIAN 2: aturan alamat per platform (website = situs https apa pun dengan domain biasa)
create or replace function public.artist_link_ok(p_platform text, p_url text) returns boolean
language sql immutable
begin atomic
  select p_url !~ '\s' and lower(p_url) ~ ('^https://([a-z0-9-]+\.)*(' || case p_platform
    when 'instagram' then 'instagram\.com|instagr\.am'
    when 'spotify'   then 'spotify\.com|spotify\.link|spoti\.fi'
    when 'youtube'   then 'youtube\.com|youtu\.be'
    when 'tiktok'    then 'tiktok\.com'
    when 'x'         then 'x\.com|twitter\.com'
    when 'linktree'  then 'linktr\.ee'
    when 'website'   then '[a-z0-9-]+\.[a-z]{2,}'
    else '$^' end || ')(/|\?|#|$)');
end;
-- akhir bagian 2

-- BAGIAN 3: cek (hanya membaca). Harus: 4 baris true lalu 4 baris false, dan satu baris constraint 7 platform.
select p, u, public.artist_link_ok(p, u) as ok from (values
  ('linktree','https://linktr.ee/perunggu_'), ('instagram','https://instagram.com/perunggu_'),
  ('youtube','https://www.youtube.com/channel/UCTkiKmLQPAC_pR9Nbnc-4IA'), ('website','https://example.com/x'),
  ('linktree','https://evil.com/linktr.ee'), ('website','http://example.com'),
  ('website','https://localhost'), ('instagram','https://example.com/x')) t(p, u);
select pg_get_constraintdef(oid) from pg_constraint where conname = 'artist_links_platform_check';
-- selesai
