import test from "node:test";
import assert from "node:assert/strict";
await import("../js/artis-edit.js");
const { parseList, toText, errKey, removedItems } = globalThis.GWM_Edit;

test("links: platform + https, kata 'utama' menandai link utama", () => {
  const r = parseList("links", "instagram https://instagram.com/slank utama\nSpotify https://open.spotify.com/artist/1");
  assert.deepEqual(r, { ok: true, arr: [
    { platform: "instagram", url: "https://instagram.com/slank", is_primary: true },
    { platform: "spotify", url: "https://open.spotify.com/artist/1", is_primary: false }] });
});
test("links: baris salah dilewati, bukan menggagalkan semua; semua salah -> gagal", () => {
  const r = parseList("links", "instagram https://instagram.com/x\nfacebook https://fb.com/x");
  assert.equal(r.ok, true); assert.deepEqual(r.arr.map(x => x.platform), ["instagram", "website"]);
  const r2 = parseList("links", "instagram https://instagram.com/x\ninstagram http://instagram.com/x\nsaya suka");
  assert.equal(r2.ok, true); assert.deepEqual(r2.arr.map(x => x.platform), ["instagram"]); assert.deepEqual(r2.skipped.map(z => z.line), [2]); /* "saya suka" tanpa https:// diabaikan diam-diam */
  assert.deepEqual(parseList("links", "instagram"), { ok: false, line: 1 });
  assert.deepEqual(parseList("links", "instagram http://instagram.com/x"), { ok: false, line: 1 });
});
test("members: nama | peran | masuk | keluar | status", () => {
  const r = parseList("members", "Kaka | Vokal | 1996 | | aktif\nBimbim");
  assert.deepEqual(r.arr, [
    { nama: "Kaka", peran: "Vokal", tahun_masuk: 1996, tahun_keluar: null, status: "aktif" },
    { nama: "Bimbim", peran: null, tahun_masuk: null, tahun_keluar: null, status: "aktif" }]);
  assert.equal(parseList("members", "A | b | 19x6").ok, false);
  assert.equal(parseList("members", "A | b | 2000 | 2001 | meninggal").ok, false);
  assert.equal(parseList("members", " | b").ok, false);
});
test("alias dan songs: baris kosong dilewati, nomor di depan lagu dibuang", () => {
  assert.deepEqual(parseList("alias", "\nSlankers | fans\n\nSLANK").arr, [{ nama_lain: "Slankers", keterangan: "fans" }, { nama_lain: "SLANK", keterangan: null }]);
  assert.deepEqual(parseList("songs", "1. Terlalu Manis\n2) Kamu Harus Pulang").arr, [{ judul: "Terlalu Manis" }, { judul: "Kamu Harus Pulang" }]);
  assert.deepEqual(parseList("songs", "").arr, []);
});
test("toText adalah kebalikan parseList", () => {
  const rows = [{ nama: "Kaka", peran: "Vokal", tahun_masuk: 1996, tahun_keluar: null, status: "aktif" }];
  assert.deepEqual(parseList("members", toText("members", rows)).arr, rows);
  const l = [{ platform: "x", url: "https://x.com/a", is_primary: true }];
  assert.deepEqual(parseList("links", toText("links", l)).arr, l);
  assert.equal(toText("songs", [{ urutan: 2, judul: "B" }, { urutan: 1, judul: "A" }]), "A\nB");
});
test("errKey: kode dari trigger, duplikat, login, dan jaringan", () => {
  assert.equal(errKey({ message: "tidak_ada_perubahan" }), "tidak_ada_perubahan");
  assert.equal(errKey({ message: "link_tidak_valid" }), "link_tidak_valid");
  assert.equal(errKey({ code: "23505", message: "duplicate key value" }), "duplikat");
  assert.equal(errKey({ message: "Invalid login credentials" }), "login_salah");
  assert.equal(errKey({ message: 'new row violates row-level security policy for table "artist_edits"' }), "izin");
  assert.equal(errKey(new Error("Failed to fetch")), "jaringan");
  assert.equal(errKey({ message: "aneh" }), "umum");
});

test("validasi ganda: link kembar, dua link utama, alias kembar, tahun keluar < masuk ditolak dengan nomor baris", () => {
  const dup = parseList("links", "instagram https://instagram.com/a\ninstagram https://INSTAGRAM.com/A");
  assert.equal(dup.arr.length, 1); assert.equal(dup.skipped[0].line, 2);
  const dua = parseList("links", "instagram https://instagram.com/a utama\ninstagram https://instagram.com/b utama");
  assert.deepEqual(dua.arr.map(x => x.is_primary), [true, false]);
  assert.equal(parseList("links", "instagram https://instagram.com/a utama\nspotify https://open.spotify.com/artist/1 utama").ok, true);
  assert.deepEqual(parseList("alias", "Slank\nslank"), { ok: false, line: 2 });
  assert.deepEqual(parseList("members", "A | b | 2005 | 2001 | keluar"), { ok: false, line: 1 });
  assert.equal(parseList("members", "A | b | 2001 | 2001 | keluar").ok, true);
});

test("links: platform dikenali dari alamat, judul berakhiran titik dua dilewati", () => {
  const r = parseList("links", "Instagram:\nhttps://instagram.com/perunggu_\nhttps://twitter.com/perunggu utama\nyoutube https://youtu.be/abc");
  assert.deepEqual(r.arr, [
    { platform: "instagram", url: "https://instagram.com/perunggu_", is_primary: false },
    { platform: "x", url: "https://twitter.com/perunggu", is_primary: true },
    { platform: "youtube", url: "https://youtu.be/abc", is_primary: false }]);
  assert.equal(r.skipped, undefined);
  const k = parseList("links", "https://open.spotify.com/artist/1\nhttps://open.spotify.com/artist/1");
  assert.equal(k.arr.length, 1); assert.equal(k.skipped.length, 1);
});
test("7 platform: Perunggu lolos (Linktree, Instagram, YouTube channel), situs lain jadi website", () => {
  const r = parseList("links", "Official links:\nhttps://linktr.ee/perunggu_\nhttps://instagram.com/perunggu_\nhttps://www.youtube.com/channel/UCTkiKmLQPAC_pR9Nbnc-4IA\nhttps://perunggu.band/tour");
  assert.equal(r.ok, true); assert.equal(r.skipped, undefined);
  assert.deepEqual(r.arr.map(x => x.platform), ["linktree", "instagram", "youtube", "website"]);
  assert.equal(parseList("links", "Link utama (semua link ada disini): https://linktr.ee/perunggu_").arr[0].is_primary, true);
});
test("links: label yang diketik diabaikan (platform dari alamat); host aneh dan lebih dari 10 link dijaga", () => {
  const lb = parseList("links", "instagram https://example.com/x\nhttps://instagram.com/ok");
  assert.deepEqual(lb.arr.map(x => x.platform), ["website", "instagram"]); assert.equal(lb.skipped, undefined);
  for (const bad of ["https://localhost/x", "https://example.com:8443/x", "https://user@example.com/x", "https://192.168.1.1/x"])
    assert.equal(parseList("links", bad + "\nhttps://instagram.com/ok").skipped.length, 1, bad);
  const many = Array.from({ length: 12 }, (_, i) => "https://site" + i + ".com/").join("\n");
  const r = parseList("links", many); assert.equal(r.arr.length, 10); assert.equal(r.skipped.length, 2);
});
test("removedItems: usulan yang membuang link lama terdeteksi, yang hanya menambah tidak", () => {
  const old = [{ platform: "instagram", url: "https://instagram.com/perunggu_", is_primary: true }];
  const ganti = parseList("links", "youtube https://youtube.com/@perunggu").arr;
  assert.deepEqual(removedItems("links", old, ganti), ["instagram https://instagram.com/perunggu_"]);
  const tambah = parseList("links", "instagram https://instagram.com/perunggu_ utama\nyoutube https://youtube.com/@perunggu").arr;
  assert.deepEqual(removedItems("links", old, tambah), []);
});

/* ---- Parser tempelan berantakan + Apple Music ---- */
const BERANTAKAN = `Official Links Perunggu
=====================
Instagram:
https://instagram.com/perunggu_
YouTube : https://www.youtube.com/channel/UCTkiKmLQPAC_pR9Nbnc-4IA,
spotify -> (https://open.spotify.com/artist/abc123).
TikTok https://www.tiktok.com/@perunggu
twitter: https://twitter.com/perunggu utama
Apple Music: https://music.apple.com/id/artist/perunggu/123456
Linktree
\u2022 https://linktr.ee/perunggu_
Website resmi: https://perunggu.band/
cek bio ya kak!!!
\u{1F449}\u{1F449} ???
https://bit.ly/abc
http://insecure.com/x
`;
test("tempelan berantakan: hanya baris https:// diambil, judul/===/label/teks lain diabaikan, 7 platform lolos", () => {
  const r = parseList("links", BERANTAKAN);
  assert.equal(r.ok, true);
  assert.deepEqual(r.arr.map(x => x.platform), ["instagram", "youtube", "spotify", "tiktok", "x", "applemusic", "linktree", "website"]);
  assert.equal(r.arr[1].url, "https://www.youtube.com/channel/UCTkiKmLQPAC_pR9Nbnc-4IA"); /* koma di ujung dibuang */
  assert.equal(r.arr[2].url, "https://open.spotify.com/artist/abc123");                    /* ( ) dan titik di ujung dibuang */
  assert.equal(r.arr[0].url, "https://instagram.com/perunggu_");                           /* garis bawah di ujung tetap */
  assert.deepEqual(r.arr.map(x => x.is_primary), [false, false, false, false, true, false, false, false]);
  assert.deepEqual(r.skipped.map(z => z.text), ["https://bit.ly/abc", "http://insecure.com/x"]); /* hanya yang tampak seperti link tapi ditolak */
});
test("satu baris aneh tidak menggagalkan semua; tanpa satu pun link -> gagal", () => {
  const r = parseList("links", "https://instagram.com/a\n\u0000\u202e https://\nhttps://:::\nhttps://youtube.com/@a");
  assert.equal(r.ok, true); assert.deepEqual(r.arr.map(x => x.platform), ["instagram", "youtube"]);
  assert.deepEqual(parseList("links", "Link saya di bio\n=====\nInstagram:"), { ok: false, line: 1 });
});
test("beberapa link dalam satu baris, markdown, dan garis miring penutup kembar", () => {
  const r = parseList("links", "IG https://instagram.com/a  YT https://youtube.com/@a\n[klik](https://instagram.com/a/)");
  assert.deepEqual(r.arr.map(x => x.platform), ["instagram", "youtube"]); assert.equal(r.skipped.length, 1);
});
test("Apple Music: music.apple.com dikenali, domain palsu tidak", () => {
  assert.deepEqual(parseList("links", "https://music.apple.com/id/artist/x/1").arr, [{ platform: "applemusic", url: "https://music.apple.com/id/artist/x/1", is_primary: false }]);
  assert.equal(parseList("links", "https://evil.com/music.apple.com\nhttps://instagram.com/ok").arr[0].platform, "website");
  assert.deepEqual(parseList("links", toText("links", [{ platform: "applemusic", url: "https://music.apple.com/a", is_primary: true }])).arr[0], { platform: "applemusic", url: "https://music.apple.com/a", is_primary: true });
});
