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
test("links: platform tak dikenal, http biasa, atau tanpa alamat ditolak dengan nomor baris", () => {
  assert.deepEqual(parseList("links", "instagram https://a.com/x\nfacebook https://fb.com/x"), { ok: false, line: 2 });
  assert.deepEqual(parseList("links", "instagram http://instagram.com/x"), { ok: false, line: 1 });
  assert.deepEqual(parseList("links", "instagram"), { ok: false, line: 1 });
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
  assert.deepEqual(parseList("links", "instagram https://instagram.com/a\ninstagram https://INSTAGRAM.com/A"), { ok: false, line: 2 });
  assert.deepEqual(parseList("links", "instagram https://instagram.com/a utama\ninstagram https://instagram.com/b utama"), { ok: false, line: 2 });
  assert.equal(parseList("links", "instagram https://instagram.com/a utama\nspotify https://open.spotify.com/artist/1 utama").ok, true);
  assert.deepEqual(parseList("alias", "Slank\nslank"), { ok: false, line: 2 });
  assert.deepEqual(parseList("members", "A | b | 2005 | 2001 | keluar"), { ok: false, line: 1 });
  assert.equal(parseList("members", "A | b | 2001 | 2001 | keluar").ok, true);
});

test("links: platform dikenali dari alamat, judul berakhiran titik dua dilewati, linktree ditolak", () => {
  const r = parseList("links", "Instagram:\nhttps://instagram.com/perunggu_\nhttps://twitter.com/perunggu utama\nyoutube https://youtu.be/abc");
  assert.deepEqual(r.arr, [
    { platform: "instagram", url: "https://instagram.com/perunggu_", is_primary: false },
    { platform: "x", url: "https://twitter.com/perunggu", is_primary: true },
    { platform: "youtube", url: "https://youtu.be/abc", is_primary: false }]);
  assert.deepEqual(parseList("links", "https://linktr.ee/perunggu_"), { ok: false, line: 1 });
  assert.deepEqual(parseList("links", "https://open.spotify.com/artist/1\nhttps://open.spotify.com/artist/1"), { ok: false, line: 2 });
});

test("removedItems: usulan yang membuang link lama terdeteksi, yang hanya menambah tidak", () => {
  const old = [{ platform: "instagram", url: "https://instagram.com/perunggu_", is_primary: true }];
  const ganti = parseList("links", "youtube https://youtube.com/@perunggu").arr;
  assert.deepEqual(removedItems("links", old, ganti), ["instagram https://instagram.com/perunggu_"]);
  const tambah = parseList("links", "instagram https://instagram.com/perunggu_ utama\nyoutube https://youtube.com/@perunggu").arr;
  assert.deepEqual(removedItems("links", old, tambah), []);
});
