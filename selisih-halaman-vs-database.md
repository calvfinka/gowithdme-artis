# Selisih halaman artis vs tabel `artists` (hanya baca, belum ada yang diubah)

Tanggal cek: 20 Des 2026. Sumber: `data/events.json` + `tools/build.py` (halaman) dibanding Supabase `artists`, `artist_aliases`, `artist_alias`.

## Ringkasan angka
- 734 file di `id/` = 732 halaman artis + `index` + `paling-sering-manggung` (2 halaman bukan artis).
- 732 halaman artis, 643 baris artis aktif di database. Selisih bersih 89.
- Rinciannya: **97 halaman tanpa profil di artists.json** dan **8 baris database tanpa halaman**. 97 dikurangi 8 sama dengan 89.
- Dari 97 halaman itu, hanya 1 yang sebenarnya sudah punya baris di database tapi beda slug (bagian A). Sisa 96 benar-benar belum punya baris.

## Kenapa terjadi (yang sudah kubuktikan)
- Halaman dibuat dari teks `lineup` di tabel events lewat `tools/build.py`, jadi setiap nama baru di lineup otomatis dapat halaman.
- Tabel `artists` tidak otomatis ikut bertambah. Di repo hanya ada skrip seed sekali jalan (`seed_artis_hilang.sql`, `seed_artis_pelengkap.sql`) yang menyamakan tabel dengan halaman yang sudah ada saat itu (sekitar 416 halaman). Event baru sesudahnya menambah halaman tapi tidak menambah baris.
- Pencocokan memakai nama yang dinormalisasi (huruf kecil, tanpa spasi/tanda baca), dibandingkan ke slug, `artist_aliases`, nama artis, dan `artist_alias`.

## A. Sudah ada di database, tapi slug beda (1)
Kalau script nanti membuat baris baru untuk nama ini, hasilnya duplikat. Baris yang ada: `the-gloves-and-the-tobacco`.

| Nama di halaman | Slug | Event |
|---|---|---|
| The Gloves & The Tobacco | `the-gloves-the-tobacco` | Merekah Project Live: The First Chapter (2027-01, Blora) |

## B. Kolaborasi dengan x / feat / ft (12)
Halaman dibuat untuk nama gabungan, bukan untuk tiap artis. Kemungkinan lebih tepat dipecah ke artis aslinya atau digabung ke halaman artis induk (induk yang kuketahui sudah ada di database: Dewa 19, Bondan Prakoso, The Jeblogs, Ada Band, Badai).

| Nama di halaman | Slug | Event |
|---|---|---|
| Ada Band x Baim x Donnie x Krishna | `ada-band-x-baim-x-donnie-x-krishna` | Remember Fest 2026 x Cube Concert (2026-11, Jakarta) |
| Badai x Aris Amund | `badai-x-aris-amund` | PANTURIA Cirebon 2027 (2027-01, Cirebon) |
| Calvinn x Kemon | `calvinn-x-kemon` | RE:SET NYE 2027 of MAZE ft. Weird Genius - FYNE Jakarta (2026-12, Jakarta) |
| Dewa 19 feat. Ello | `dewa-19-feat-ello` | Gemaria Fest 2027 Singkawang (2027-03, Singkawang) |
| Dewa 19 x Virzha x Tyo Nugros | `dewa-19-x-virzha-x-tyo-nugros` | Remember Fest 2026 x Cube Concert (2026-11, Jakarta) |
| DJ ADXM ft. MC EZGoo | `dj-adxm-ft-mc-ezgoo` | Refestoria (2026-12, Kediri) |
| Little Ras feat. Joe Bunaken | `little-ras-feat-joe-bunaken` | Pengasinan Bersatu Vol.3 - Rukun Semesta (2027-01, Bogor) |
| Not So Koplo feat. Yuri Agustin | `not-so-koplo-feat-yuri-agustin` | Sounium Fest Vol. 3 (2026-12, Bali) |
| PAS Band x Bondan Prakoso | `pas-band-x-bondan-prakoso` | Remember Fest 2026 x Cube Concert (2026-11, Jakarta) |
| The Jeblogs ft. Lealona | `the-jeblogs-ft-lealona` | Merekah Project Live: The First Chapter (2027-01, Blora) |
| The Jeblogs x Lealona | `the-jeblogs-x-lealona` | Darurat Pesta Bandung 2026 (2026-12, Bandung) |
| Upas Band x Hans | `upas-band-x-hans` | Festival Jakarta Kota Sinema (2026-12, Jakarta) |

## C. Nama dengan tanda & (5)
Bisa duo/band sungguhan, bisa juga kolaborasi. Aku tidak bisa memastikan dari data yang ada.

| Nama di halaman | Slug | Event |
|---|---|---|
| Aldi & Alfi | `aldi-alfi` | FLEX-CON 2026 (2026-12, Bandung) |
| Band KPC & Kontraktor | `band-kpc-kontraktor` | Kolaborasi Inovasi Expo: Year End 2026 (2026-12, Kutai Timur) |
| Bondan Prakoso & Fade2Black | `bondan-prakoso-fade2black` | Pestapora 2026 (2026-09, Jakarta); Gesrek Festival 2026 (2026-11, Jakarta) |
| Momo & Friends | `momo-friends` | Kolaborasi Inovasi Expo: Year End 2026 (2026-12, Kutai Timur) |
| Vai & Atria | `vai-atria` | FLEX-CON 2026 (2026-12, Bandung) |

## D. Mungkin bukan artis (14)
Berupa MC, penari, label/penyelenggara, atau nama generik. Perlu kakak cek satu per satu. Aku hanya menandai, belum yakin.

| Nama di halaman | Slug | Event |
|---|---|---|
| Abang None Jakarta | `abang-none-jakarta` | Jakarta Festival Semarak Nusantara 2026 (2026-12, Jakarta) |
| Assoy Entertainment | `assoy-entertainment` | Refestoria (2026-12, Kediri) |
| band lokal NTB | `band-lokal-ntb` | NTB Begawe Beleq: Slank Live in Concert (2026-12, Mataram) |
| Diva Dancers | `diva-dancers` | The Grand 2027 New Year's Celebration - MORAZEN Surabaya (2026-12, Surabaya) |
| DNA MC Parkz | `dna-mc-parkz` | DPR Festival 2026 (2026-12, Surabaya) |
| ITS | `its` | FLEX-CON 2026 (2026-12, Bandung) |
| KPK | `kpk` | Jakarta Festival Semarak Nusantara 2026 (2026-12, Jakarta) |
| Lepas Penat Music | `lepas-penat-music` | d'botanica 3rd Anniversary: Celebration of Evolution (2026-12, Bandung) |
| MC Arzey | `mc-arzey` | RE:SET NYE 2027 of MAZE ft. Weird Genius - FYNE Jakarta (2026-12, Jakarta) |
| MC Pablo | `mc-pablo` | RE:SET NYE 2027 of MAZE ft. Weird Genius - FYNE Jakarta (2026-12, Jakarta) |
| Pertunjukan | `pertunjukan` | DPR Festival 2026 (2026-12, Surabaya) |
| Surya Music | `surya-music` | Felix Fest Kroya 2026 (2026-12, Cilacap) |
| Tribute to Dongker | `tribute-to-dongker` | NOVACALA 2026: The Culture Playground (2026-12, Bandung) |
| Wayang Panorama | `wayang-panorama` | Kolaborasi Inovasi Expo: Year End 2026 (2026-12, Kutai Timur) |

## E. Terlihat seperti artis/band tunggal yang belum punya baris (65)
Ini kandidat utama untuk dibuatkan baris. Sebelum itu tetap perlu dicek tidak duplikat dengan ejaan lain.

| Nama di halaman | Slug | Event |
|---|---|---|
| Alhena | `alhena` | NOVACALA 2026: The Culture Playground (2026-12, Bandung) |
| Anin | `anin` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Ari Lasso | `ari-lasso` | Pestapora 2026 (2026-09, Jakarta) |
| Arial Says | `arial-says` | NOVACALA 2026: The Culture Playground (2026-12, Bandung) |
| Ary Kencana | `ary-kencana` | Sounium Fest Vol. 3 (2026-12, Bali) |
| Billyrrom | `billyrrom` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Birden Rosen | `birden-rosen` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Cipuy | `cipuy` | RE:SET NYE 2027 of MAZE ft. Weird Genius - FYNE Jakarta (2026-12, Jakarta) |
| Conello Reggae | `conello-reggae` | Cilacap Indie Fest 2026 (2026-12, Cilacap) |
| CTRL | `ctrl` | Homeland 2026 - Submarine Club x Perintisdead (2026-12, Solo) |
| Daun | `daun` | Felix Fest Kroya 2026 (2026-12, Cilacap) |
| Defana | `defana` | Cilacap Indie Fest 2026 (2026-12, Cilacap) |
| Denny Cakram | `denny-cakram` | Felix Fest Kroya 2026 (2026-12, Cilacap) |
| Dike Sabrina | `dike-sabrina` | Aksara Dangdut Ambyar (2026-12, Semarang) |
| Diniyah | `diniyah` | FLEX-CON 2026 (2026-12, Bandung) |
| DJ SMLHD | `dj-smlhd` | Felix Fest Kroya 2026 (2026-12, Cilacap) |
| DYGL | `dygl` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Ello | `ello` | Tiba Tiba Ada (2027-01, Lhokseumawe) |
| Elmor | `elmor` | RE:SET NYE 2027 of MAZE ft. Weird Genius - FYNE Jakarta (2026-12, Jakarta) |
| ESTVLST | `estvlst` | Homeland 2026 - Submarine Club x Perintisdead (2026-12, Solo) |
| Fresh Air | `fresh-air` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Hasta | `hasta` | Sounium Fest Vol. 3 (2026-12, Bali) |
| Infinite Ina | `infinite-ina` | Cilacap Indie Fest 2026 (2026-12, Cilacap) |
| Jamrud | `jamrud` | Remember Fest 2026 x Cube Concert (2026-11, Jakarta) |
| Juicy Luicy | `juicy-luicy` | Pestapora 2026 (2026-09, Jakarta) |
| Jurassic Phunk | `jurassic-phunk` | FLEX-CON 2026 (2026-12, Bandung) |
| Kirara | `kirara` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| KRLY | `krly` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Lesstime | `lesstime` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Lewat Lima | `lewat-lima` | NOVACALA 2026: The Culture Playground (2026-12, Bandung) |
| Lightcraft | `lightcraft` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Mali | `mali` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Mario D.Z | `mario-d-z` | RE:SET NYE 2027 of MAZE ft. Weird Genius - FYNE Jakarta (2026-12, Jakarta) |
| Marquise | `marquise` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Masdddho | `masdddho` | Neverland Bandung 2027 (2027-03, Bandung) |
| Matter Halo | `matter-halo` | FLEX-CON 2026 (2026-12, Bandung) |
| Mittelkin | `mittelkin` | Mittelkin & Friends: Intimate Indie Showcase Bandung (2026-12, Bandung) |
| Momo | `momo` | Swara Semesta Hits 2000s Malang (2026-12, Malang) |
| Morning Sunshine | `morning-sunshine` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Nora | `nora` | NOVACALA 2026: The Culture Playground (2026-12, Bandung) |
| Opick | `opick` | Rememberfest Menyapa 2027 (2027-02, Jakarta) |
| Patras | `patras` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Perfect Friday Afternoon | `perfect-friday-afternoon` | FLEX-CON 2026 (2026-12, Bandung) |
| Polkadots | `polkadots` | Cilacap Indie Fest 2026 (2026-12, Cilacap) |
| Prou | `prou` | Meraya Festival 2027 (2027-01, Medan) |
| Pyong Pyong Rock | `pyong-pyong-rock` | Cilacap Indie Fest 2026 (2026-12, Cilacap) |
| Rabr | `rabr` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Relationshit Music | `relationshit-music` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Rimba | `rimba` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Romansa | `romansa` | Gebyar Akhir Tahun Diana Ria: Ajeng Febria & Romansa (2026-12, Demak) |
| Rum Jungle | `rum-jungle` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| Rumara | `rumara` | NOVACALA 2026: The Culture Playground (2026-12, Bandung) |
| Sasya Arkhisna | `sasya-arkhisna` | Aksara Dangdut Ambyar (2026-12, Semarang) |
| Second Chance | `second-chance` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Semut | `semut` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Shanghai Karate Club | `shanghai-karate-club` | Meraya Festival 2027 (2027-01, Medan) |
| Sukses Lancar Rejeki | `sukses-lancar-rejeki` | Cilacap Indie Fest 2026 (2026-12, Cilacap) |
| Tarasinta | `tarasinta` | LaLaLa Festival 2027 — Jakarta (ICE BSD) (2027-01, Tangerang) |
| The Alibi | `the-alibi` | Cilacap Indie Fest 2026 (2026-12, Cilacap) |
| THE KNCK | `the-knck` | ARCHFEST 2026 (2026-12, Yogyakarta) |
| Tompi | `tompi` | Pestapora 2026 (2026-09, Jakarta) |
| Tony Q Rastafara | `tony-q-rastafara` | Distorsi Melody 2027: Pati (2027-01, Pati) |
| Valentzef | `valentzef` | RE:SET NYE 2027 of MAZE ft. Weird Genius - FYNE Jakarta (2026-12, Jakarta) |
| Wild Waves | `wild-waves` | Show Me! Vol. 2 (2026-12, Bekasi) |
| Yuke | `yuke` | Felix Fest Kroya 2026 (2026-12, Cilacap); Tiba Tiba Ada (2027-01, Lhokseumawe) |

## F. Baris database yang tidak punya halaman (8)
| Slug di DB | Nama | Keterangan |
|---|---|---|
| `themilo` | Themilo | Duplikat `the-milo` (yang ini punya 2 event, `themilo` punya 0). Dibuat 16 Des. |
| `starrducc` | starrducc | Tidak ada di lineup events.json mana pun. Dibuat 16 Des. |
| `girl-and-her-bad-mood` | Girl and Her Bad Mood | Sama, tidak ada di lineup. Dibuat 16 Des. |
| `liburan-dirumah` | Liburan Dirumah | Sama, tidak ada di lineup. Dibuat 16 Des. |
| `aris-amund` | Aris Amund | Di lineup tertulis "Badai x Aris Amund" (PANTURIA Cirebon 2027). Database memecahnya, situs tidak. |
| `kpk-kelompok-pemuda-koplo` | KPK (Kelompok Pemuda Koplo) | Situs menulisnya `kpk` karena tanda kurung dibuang. Event: Jakarta Festival Semarak Nusantara 2026. |
| `the-gloves-and-the-tobacco` | The Gloves & The Tobacco | Situs memakai slug `the-gloves-the-tobacco` (lihat bagian A). |
| `jason-ranti` | Jason Ranti | Di database tertaut ke DPR Festival 2026, tapi namanya tidak ada di teks lineup pada events.json. Belum terkonfirmasi sebabnya. |

Pola penting: aturan nama menjadi slug di database dan di `build.py` berbeda (tanda kurung, `&`, `x`). Ini yang bikin pencocokan meleset, dan alasan kuat untuk tidak menjalankan script pengisi otomatis dulu.
