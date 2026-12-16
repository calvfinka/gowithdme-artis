// Uji form "Lengkapi profil": inti murni (tanpa DOM). Menjaga aturan sama dengan parseList dan SQL, dan semua teks ada di dua bahasa.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
await import("../js/artis-edit.js");
const { normLink, buildLinks, rowsToList, normRows, planEdits, normSrc, parseList } = globalThis.GWM_Edit;
const src = fs.readFileSync(new URL("../js/artis-edit.js", import.meta.url), "utf8");

test("normLink: @nama, nama biasa, alamat tanpa https, dan http dinaikkan ke https", () => {
  assert.deepEqual(normLink("instagram", "@raimlaode"), { ok: true, url: "https://instagram.com/raimlaode" });
  assert.deepEqual(normLink("instagram", "raimlaode"), { ok: true, url: "https://instagram.com/raimlaode" });
  assert.deepEqual(normLink("youtube", "@raimlaode"), { ok: true, url: "https://youtube.com/@raimlaode" });
  assert.deepEqual(normLink("tiktok", "@raim.laode"), { ok: true, url: "https://www.tiktok.com/@raim.laode" });
  assert.deepEqual(normLink("instagram", "instagram.com/raimlaode"), { ok: true, url: "https://instagram.com/raimlaode" });
  assert.deepEqual(normLink("spotify", "http://open.spotify.com/artist/abc"), { ok: true, url: "https://open.spotify.com/artist/abc" });
  assert.deepEqual(normLink("instagram", "  "), { ok: true, url: "" });
});
test("normLink: alamat platform lain, kata biasa, dan skema berbahaya ditolak", () => {
  assert.deepEqual(normLink("instagram", "https://youtube.com/@x"), { ok: false, why: "bukan_platform" });
  assert.deepEqual(normLink("spotify", "@raim"), { ok: false, why: "tidak_valid" });
  assert.deepEqual(normLink("website", "javascript:alert(1)"), { ok: false, why: "tidak_valid" });
  assert.deepEqual(normLink("website", "ftp://x.com"), { ok: false, why: "tidak_valid" });
  assert.deepEqual(normLink("website", "dua kata"), { ok: false, why: "tidak_valid" });
});
test("normLink: hasilnya selalu lolos parseList yang dipakai server", () => {
  for (const [p, v] of [["instagram", "@a_b"], ["spotify", "open.spotify.com/artist/1"], ["youtube", "@kanal"], ["x", "@aku"], ["linktree", "linktr.ee/aku"], ["website", "https://contoh.id"]]) {
    const n = normLink(p, v); assert.equal(n.ok, true, v);
    const r = parseList("links", p + " " + n.url); assert.equal(r.ok, true, v); assert.equal(r.arr[0].platform, p, v);
  }
});
test("buildLinks: ganti, tambah, hapus, jaga penanda utama, dan buang duplikat", () => {
  const base = [{ platform: "instagram", url: "https://instagram.com/lama", is_primary: true }, { platform: "spotify", url: "https://open.spotify.com/artist/1", is_primary: false }];
  assert.deepEqual(buildLinks(base, { instagram: "https://instagram.com/baru", spotify: "https://open.spotify.com/artist/1", youtube: "" }),
    [{ platform: "instagram", url: "https://instagram.com/baru", is_primary: true }, { platform: "spotify", url: "https://open.spotify.com/artist/1", is_primary: false }]);
  assert.deepEqual(buildLinks(base, { spotify: "" }).map(x => x.platform), ["instagram"]);
  assert.deepEqual(buildLinks(base, { youtube: "https://youtube.com/@x" }).map(x => x.platform), ["instagram", "spotify", "youtube"]);
  assert.equal(buildLinks([...base, { platform: "instagram", url: "https://instagram.com/dua", is_primary: false }], { instagram: "https://instagram.com/dua" }).length, 2);
  assert.deepEqual(buildLinks(base, {}), base);
});
test("rowsToList: anggota, nama lain, lagu; baris kosong dilewati; salah menunjuk nomor baris", () => {
  assert.deepEqual(rowsToList("members", [{ nama: "Kaka", peran: "Vokal", masuk: "1996", keluar: "", status: "aktif" }, {}]).arr,
    [{ nama: "Kaka", peran: "Vokal", tahun_masuk: 1996, tahun_keluar: null, status: "aktif" }]);
  assert.deepEqual(rowsToList("members", [{ nama: "A" }, { nama: "B", masuk: "19x6" }]), { ok: false, row: 2, why: "tahun" });
  assert.deepEqual(rowsToList("members", [{ nama: "A", masuk: "2005", keluar: "2001" }]), { ok: false, row: 1, why: "tahun" });
  assert.deepEqual(rowsToList("members", [{ peran: "Vokal" }]), { ok: false, row: 1, why: "nama" });
  assert.deepEqual(rowsToList("alias", [{ nama_lain: "Slankers", keterangan: "fans" }, { nama_lain: "slankers" }]), { ok: false, row: 2, why: "nama" });
  assert.deepEqual(rowsToList("songs", [{ judul: "1. Komang" }, { judul: "" }, { judul: "Hari Bahagia" }]).arr, [{ judul: "Komang" }, { judul: "Hari Bahagia" }]);
});
test("rowsToList: sama dengan parseList untuk data yang sama (anggota)", () => {
  const a = rowsToList("members", [{ nama: "Kaka", peran: "Vokal", masuk: "1996", keluar: "", status: "" }, { nama: "Bimbim" }]).arr;
  assert.deepEqual(a, parseList("members", "Kaka | Vokal | 1996 | | aktif\nBimbim").arr);
});
const P0 = { id: "1", nama_panggung: "Raim Laode", nama_asli: null, genre: "Pop", kota_asal: null, label: null, bio_singkat: null, tahun_aktif_mulai: 2018, tahun_aktif_selesai: null,
  artist_links: [{ platform: "instagram", url: "https://instagram.com/raimlaode", is_primary: true }], artist_members: [], artist_alias: [], artist_songs: [{ urutan: 2, judul: "B" }, { urutan: 1, judul: "A" }] };
const S0 = () => ({ bio_singkat: "", genre: "Pop", kota_asal: "", tahun_aktif_mulai: "2018", tahun_aktif_selesai: "", label: "", nama_asli: "", nama_panggung: "Raim Laode",
  links: { instagram: "https://instagram.com/raimlaode" }, members: [], alias: [], songs: [{ judul: "A" }, { judul: "B" }], bukti: "" });
test("planEdits: form tidak diubah = tidak ada usulan", () => {
  assert.deepEqual(planEdits(P0, {}, S0()), { ok: true, ops: [], removed: [] });
});
test("planEdits: hanya bagian yang berubah yang dikirim", () => {
  const s = S0(); s.bio_singkat = "Penyanyi asal Wakatobi"; s.kota_asal = "Wakatobi"; s.links.spotify = "https://open.spotify.com/artist/9"; s.members = [{ nama: "Raim", peran: "Vokal", masuk: "2018", keluar: "", status: "aktif" }];
  const r = planEdits(P0, {}, s);
  assert.equal(r.ok, true); assert.deepEqual(r.ops.map(o => o.field), ["bio_singkat", "kota_asal", "links", "members"]);
  assert.deepEqual(JSON.parse(r.ops[2].val).map(x => x.platform), ["instagram", "spotify"]);
  assert.deepEqual(r.removed, []);
});
test("planEdits: usulan menunggu yang isinya sama dilewati; yang berbeda tetap dikirim (untuk diganti)", () => {
  const s = S0(); s.bio_singkat = "Isi baru";
  assert.deepEqual(planEdits(P0, { bio_singkat: { id: "e1", nilai_baru: "Isi baru" } }, s).ops, []);
  assert.deepEqual(planEdits(P0, { bio_singkat: { id: "e1", nilai_baru: "Isi lama" } }, s).ops, [{ field: "bio_singkat", val: "Isi baru" }]);
});
test("planEdits: mengosongkan kolom atau baris dicatat di removed (untuk konfirmasi)", () => {
  const s = S0(); s.genre = ""; s.links.instagram = ""; s.songs = [{ judul: "A" }];
  const r = planEdits(P0, {}, s);
  assert.deepEqual(r.ops.map(o => o.field), ["genre", "links", "songs"]);
  assert.deepEqual(r.removed.map(z => z.field), ["genre", "links", "songs"]);
});
test("planEdits: kesalahan dilaporkan dengan bagian dan alasan", () => {
  let s = S0(); s.tahun_aktif_mulai = "20x8"; assert.deepEqual(planEdits(P0, {}, s), { ok: false, field: "tahun_aktif_mulai", why: "tahun_tidak_valid" });
  s = S0(); s.tahun_aktif_mulai = "1850"; assert.equal(planEdits(P0, {}, s).why, "tahun_tidak_valid");
  s = S0(); s.nama_panggung = ""; assert.equal(planEdits(P0, {}, s).why, "nama_kosong");
  s = S0(); s.bio_singkat = "x".repeat(501); assert.equal(planEdits(P0, {}, s).why, "bio_terlalu_panjang");
  s = S0(); s.links.instagram = "https://youtube.com/@x"; assert.deepEqual(planEdits(P0, {}, s), { ok: false, field: "links", why: "bukan_platform", platform: "instagram" });
  s = S0(); s.members = [{ nama: "A", masuk: "abcd" }]; assert.deepEqual(planEdits(P0, {}, s), { ok: false, field: "members", why: "baris", row: 1 });
  s = S0(); s.songs = ["1", "2", "3", "4", "5", "6"].map(judul => ({ judul })); assert.equal(planEdits(P0, {}, s).why, "terlalu_banyak_item");
});
test("normSrc: sumber informasi opsional, selalu https atau ditolak", () => {
  assert.equal(normSrc(""), ""); assert.equal(normSrc("detik.com/berita/x"), "https://detik.com/berita/x"); assert.equal(normSrc("http://a.id/x"), "https://a.id/x");
  assert.equal(normSrc("bukan alamat"), null); assert.equal(normSrc("https://tanpa-titik"), null); assert.equal(normSrc("javascript:alert(1)"), null);
});
test("normRows: lagu diurutkan menurut urutan; anggota dinormalkan seperti hasil rowsToList", () => {
  assert.deepEqual(normRows("songs", P0.artist_songs), [{ judul: "A" }, { judul: "B" }]);
  assert.deepEqual(normRows("members", [{ nama: "X", peran: "", tahun_masuk: 0, tahun_keluar: null, status: null }]), [{ nama: "X", peran: null, tahun_masuk: null, tahun_keluar: null, status: "aktif" }]);
});
test("teks form: setiap kunci baru ada tepat dua kali (id + en)", () => {
  for (const k of ["form_h", "form_p", "ph_bio", "cnt", "genre_ph", "other", "since", "until", "links_h", "src_h", "src_ph", "src_bad", "more", "add_row", "del_row", "m_nama", "m_peran", "m_masuk", "m_keluar",
    "a_nama", "a_ket", "s_judul", "st_keluar", "filled", "trust", "adv", "nochange", "clear_warn", "ok_form", "partial", "via_form", "login_keep", "restored", "pend_h", "link_bad", "link_wrong", "row_bad"])
    assert.equal((src.match(new RegExp("(?<![A-Za-z_.])" + k + ": \"", "g")) || []).length, 2, k);
});
test("alur: form dibuka tanpa login; login baru diminta saat kirim; draf disimpan; mode lama tetap ada", () => {
  assert.match(src, /if \(a === "edit"\) openForm\(\);/);
  assert.match(src, /if \(!USER\) \{ saveSnap\(s\); PEND = function \(\) \{ sendComplete\(s\); \}; PEND_FORM = true; return show\(loginView\(false\)\); \}/);
  assert.match(src, /if \(a === "adv"\) return withUser\(openEdit\);/);
  assert.match(src, /if \(k === "complete"\) return submitComplete\(f\);/);
  assert.match(src, /artist_replace_edit/); assert.match(src, /from\("artist_edits"\)\.insert/);
});

test("diskografi: teks <-> daftar, baris kosong dilewati, jenis dan tahun divalidasi", () => {
  const r = parseList("discography", "MISTAKE | ep | 2024 | EP debut\nSermon");
  assert.deepEqual(r.arr, [{ judul: "MISTAKE", jenis: "ep", tahun: 2024, catatan: "EP debut" }, { judul: "Sermon", jenis: "single", tahun: null, catatan: null }]);
  assert.equal(parseList("discography", "X | mixtape").ok, false);
  assert.deepEqual(rowsToList("discography", [{ judul: "", jenis: "single" }]), { ok: true, arr: [] });
  assert.equal(rowsToList("discography", [{ judul: "X", jenis: "album", tahun: "24" }]).why, "tahun");
  const P = { nama_panggung: "A", artist_discography: r.arr };
  assert.equal(planEdits(P, {}, { nama_panggung: "A", discography: r.arr }).ops.filter((o) => o.field === "discography").length, 0);
});
