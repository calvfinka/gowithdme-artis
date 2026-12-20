-- Data artis dari Spotify API. SUDAH dijalankan di proyek infobarengan (20 Des 2026); berkas ini arsip.
-- Hanya menambah tabel baru. Diisi tools/spotify_isi_data.py (kunci service); anon hanya membaca baris ok/sebagian.
create table if not exists public.artist_spotify_data (
  artist_id    uuid primary key references public.artists(id) on delete cascade,
  spotify_id   text not null check (spotify_id ~ '^[A-Za-z0-9]{22}$'),
  spotify_name text,
  genres       text[] not null default '{}',
  followers    integer check (followers is null or followers >= 0),
  popularity   integer check (popularity is null or popularity between 0 and 100),
  top_tracks   jsonb not null default '[]'::jsonb,
  albums       jsonb not null default '[]'::jsonb,
  status       text not null default 'ok' check (status in ('ok','sebagian','gagal')),
  keterangan   text,
  fetched_at   timestamptz not null default now()
);
create index if not exists artist_spotify_data_spotify_id_idx on public.artist_spotify_data(spotify_id);
alter table public.artist_spotify_data enable row level security;
drop policy if exists artist_spotify_data_r on public.artist_spotify_data;
create policy artist_spotify_data_r on public.artist_spotify_data for select to anon, authenticated using (status in ('ok','sebagian'));
