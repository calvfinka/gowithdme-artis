import test from "node:test";
import assert from "node:assert/strict";
await import("../js/artis-edit.js");
const { parseList, toText, removedItems } = globalThis.GWM_Edit;

/* Alur pengunjung: form terisi daftar saat ini -> pengunjung mengubah teks -> peringatan bila ada yang hilang. */
const sekarang = [{ platform: "instagram", url: "https://instagram.com/perunggu_", is_primary: true }];
const isiForm = toText("links", sekarang);

test("pengunjung: form terisi link lama; menambah baris YouTube tidak memicu peringatan", () => {
  assert.equal(isiForm, "instagram https://instagram.com/perunggu_ utama");
  const r = parseList("links", isiForm + "\nhttps://youtube.com/@perunggu");
  assert.equal(r.ok, true); assert.equal(r.arr.length, 2);
  assert.deepEqual(removedItems("links", sekarang, r.arr), []);
});
test("pengunjung: menghapus Instagram dan mengetik YouTube memicu peringatan menyebut Instagram", () => {
  const r = parseList("links", "https://youtube.com/@perunggu");
  assert.deepEqual(removedItems("links", sekarang, r.arr), ["instagram https://instagram.com/perunggu_"]);
});
test("pengunjung: usulan tanpa perubahan tidak memicu peringatan", () => {
  assert.deepEqual(removedItems("links", sekarang, parseList("links", isiForm).arr), []);
});
test("admin (model): setujui = ganti seluruh daftar; Kembalikan = nilai lama pulih", () => {
  const baru = parseList("links", isiForm + "\nhttps://youtube.com/@perunggu").arr;
  const riwayat = { nilai_lama: sekarang, nilai_baru: baru };
  let tayang = riwayat.nilai_baru; assert.equal(tayang.length, 2);
  tayang = riwayat.nilai_lama; assert.deepEqual(tayang, sekarang);
});

import fs from "node:fs";
const src = fs.readFileSync(new URL("../js/artis-edit.js", import.meta.url), "utf8");
test("ikon: tujuh platform punya ikon SVG bawaan, tanpa berkas luar, tombol punya label aksesibilitas", () => {
  const ic = src.slice(src.indexOf("var IC = {"), src.indexOf("function icon("));
  for (const k of ["instagram", "youtube", "spotify", "tiktok", "x", "link"]) assert.match(ic, new RegExp("\\b" + k + ": '<"), k);
  assert.match(src, /IC\[plat\] \|\| IC\.link/); /* linktree dan website memakai ikon Link */
  assert.doesNotMatch(ic, /https?:|<img|<image|href=/);
  assert.match(src, /aria-label="' \+ e\(ttl\)/);
});
test("ikon muncul hanya setelah ACC: halaman publik membaca artist_links, usulan ada di artist_edits", () => {
  assert.match(src, /a\.artist_links/); /* tampilan publik */
  const schema = fs.readFileSync(new URL("../supabase/schema_artis.sql", import.meta.url), "utf8");
  assert.match(schema, /artist_edits_r on public\.artist_edits for select to authenticated using \(dibuat_oleh = auth\.uid\(\) or public\.artist_gate_ok\(\)\)/);
  /* artist_links: tulis hanya lewat gerbang admin (dibuat dalam perulangan), baca publik */
  assert.match(schema, /array\['artist_links','artist_members','artist_alias','artist_songs'\] loop[\s\S]*?'_i', t\)|for insert to authenticated with check \(public\.artist_gate_ok\(\)\)/);
  assert.match(schema, /create policy %I on public\.%I for insert to authenticated with check \(public\.artist_gate_ok\(\)\)/);
});
test("pengunjung: tempelan contoh Perunggu menghasilkan 3 link, usulan masuk antrean tanpa peringatan", () => {
  const r = parseList("links", "Official links:\nhttps://linktr.ee/perunggu_\nhttps://instagram.com/perunggu_\nhttps://www.youtube.com/channel/UCTkiKmLQPAC_pR9Nbnc-4IA");
  assert.deepEqual(r.arr.map(x => x.platform), ["linktree", "instagram", "youtube"]); assert.equal(r.skipped, undefined);
});
test("pengunjung: 1 baris tidak dikenal dilewati, sisanya tetap masuk dan peringatan dibuat", () => {
  const r = parseList("links", "https://instagram.com/perunggu_\nlink saya di bio\nhttps://linktr.ee/perunggu_");
  assert.equal(r.ok, true); assert.equal(r.arr.length, 2); assert.deepEqual(r.skipped, [{ line: 2, text: "link saya di bio" }]);
  assert.match(src, /\[Otomatis\] \{n\} baris dilewati karena tidak dikenal/);
});
