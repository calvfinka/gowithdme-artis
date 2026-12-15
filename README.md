# GoWithDME Artis

Direktori artis dan pengisi acara konser/festival di **https://artis.gowithdme.com** (Indonesia `/id/`, Inggris `/en/`).
Dipisah dari repo utama [gowithdme](https://github.com/calvfinka/gowithdme). Situs statis di GitHub Pages; datanya dari Supabase (hanya baca, kunci anon).

## Isi repo
```
id/ en/              halaman publik (DIBUAT OTOMATIS oleh tools/build.py, jangan edit tangan)
index.html           pengalih bahasa di akar situs        404.html   sitemap.xml   robots.txt   (juga otomatis)
src/                 sumber tampilan: artist-page.* (halaman artis), artists-index.* (indeks)
tools/               gen_events.py (ambil data), build.py (bangun), cek_hasil.py (periksa), serve.py (uji lokal)
data/events.json     event berline-up dari Supabase (diperbarui workflow)
js/theme.js          tema terang/gelap       assets/favicon.svg
supabase/            auto_sinkron_artis.sql (pemicu bangun ulang otomatis), patch_artis_apple_music.sql (platform Apple Music; jalankan SEBELUM js/artis-edit.js terbaru)
.github/workflows/   sinkron.yml
```

## Cara kerja
Tiap nama di kolom `lineup` sebuah event menjadi satu halaman artis (`/id/<slug>`). Halaman event, poster, dan tombol tiket tetap di situs utama
(`https://gowithdme.com/<bahasa>/e/<slug>`), jadi semua tautan ke event berupa alamat penuh.

**Sinkron** (`.github/workflows/sinkron.yml`): sehari sekali (status "H-n" ikut segar), segera setelah event berline-up terbit (pemicu Supabase), saat `src/tools/js/css` diubah, atau manual di Actions > "Sinkron artis" > Run workflow. Workflow mengambil data, membangun, memeriksa hasil (`cek_hasil.py`), lalu commit bila berubah.

## Pratinjau tautan (Twitter/X, Facebook, WhatsApp)
Crawler media sosial tidak menjalankan JavaScript, jadi foto artis harus sudah ada di HTML. `tools/gen_events.py` mengambil foto tiap artis aktif ke
`data/artists.json` (kunci `photo`), lalu `tools/build.py` memakainya untuk `og:image`, `twitter:image`, dan `image` di JSON-LD. Urutannya sama dengan halaman:
foto Spotify (`artist_spotify_photo`, status `ok`) dulu, lalu foto unggahan utama yang sudah disetujui (`artist_photos`, bucket `artist-photos`).
Hanya host yang dikenal yang diterima (Spotify CDN dan Supabase Storage milik kita), selebihnya diabaikan. Artis tanpa foto memakai gambar umum situs
(1200x630, kartu `summary_large_image`); artis berfoto memakai foto persegi (kartu `summary`). Foto baru muncul di pratinjau setelah sinkron berikutnya
(harian 04.17 WIB, atau Actions > "Sinkron artis" > Run workflow). `tools/cek_hasil.py` menghentikan workflow bila `og:image` bukan https, berbeda dari `twitter:image`,
atau foto yang ada di data tidak terpakai. Media sosial menyimpan pratinjau lama; paksa segar lewat Facebook Sharing Debugger ("Scrape Again").

## Uji lokal
```
python3 tools/gen_events.py          # ambil data terbaru (butuh internet)
GWM_SITE=http://localhost:8000 python3 tools/build.py
python3 tools/cek_hasil.py
python3 tools/serve.py 8000          # buka http://localhost:8000/id/
npm test                             # uji logika status mendatang/berlangsung/selesai
```
Variabel build: `GWM_SITE` (alamat situs ini), `GWM_MAIN` (situs utama, default https://gowithdme.com), `GWM_TODAY` (paksa tanggal, format YYYY-MM-DD), `GWM_VER` (versi `?v=`).

## Tata letak halaman artis
Urutan tetap (v3), dari atas: hero, 4 ubin statistik, kartu "Penampilan berikutnya" (poster, venue, harga, tiket), jadwal, biografi, "Jejak panggung" (kota, jenis acara, harga), sering bersama, artis terkait (kota sama), FAQ. Rinciannya: [1] foto + nama + info profil (genre, asal, tahun aktif), [2] baris ikon link resmi (bulat, 1 baris, bisa digeser), [3] jadwal manggung (3 kartu ringkas Tanggal - Nama Event - Kota, sisanya di balik "Lihat Semua"), [4] biografi dan sisanya.
Ikon: logo asli dari logo.dev (PNG 128), cadangan Simple Icons berwarna, lalu ikon tautan bawaan. Bila punya kunci publik logo.dev, isi `LOGO_TOKEN` di `js/artis-edit.js`.
Parser link: hanya baris yang memuat `https://` yang dibaca; judul, `===`, dan label seperti "Instagram:" diabaikan; satu baris aneh tidak menggagalkan usulan.
`js/artis-edit.js` harus sama persis dengan `js/artis-edit.js` di repo admin.

## Aturan yang harus dijaga
- **Logika nama -> slug harus sama dengan repo utama.** `split_lineup`, `_akey`, `_aslug`, dan perulangan `ARTISTS` ada di `tools/build.py` di kedua repo. Halaman event di repo utama menaut ke `artis.gowithdme.com/<bahasa>/<slug>`; bila logikanya beda, tautan bisa mengarah ke halaman yang tidak ada. Ubah di satu repo, ubah juga di satunya.
- Jangan menaruh kunci rahasia di repo. Yang ada hanya kunci anon Supabase (publik, dijaga RLS), sama seperti di repo utama.
- Folder `id/` dan `en/` ditulis ulang tiap build.
