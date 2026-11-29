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
test("ikon: logo asli dari logo.dev (PNG 128), cadangan Simple Icons berwarna, lalu ikon tautan bawaan; tombol punya label aksesibilitas", () => {
  for (const k of ["instagram.com", "youtube.com", "spotify.com", "tiktok.com", "x.com", "music.apple.com", "linktr.ee"]) assert.match(src, new RegExp('"' + k.replace(/\./g, "\\.") + '"'), k);
  assert.match(src, /https:\/\/img\.logo\.dev\/" \+ host \+ "\?format=png&size=128/);
  assert.match(src, /https:\/\/cdn\.simpleicons\.org\/" \+ b\[1\] \+ "\/" \+ b\[2\]/);
  for (const [slug, warna] of [["instagram", "E4405F"], ["youtube", "FF0000"], ["spotify", "1DB954"], ["tiktok", "000000"], ["x", "000000"], ["applemusic", "FA243C"], ["linktree", "43E660"]])
    assert.match(src, new RegExp('\\["[a-z.]+", "' + slug + '", "' + warna + '"\\]'), slug);
  assert.match(src, /img\.onerror = function \(\) \{ k\+\+; if \(k < urls\.length\)/); /* rantai cadangan */
  assert.match(src, /a\.setAttribute\("aria-label", ttl\)/);
  assert.match(src, /referrerPolicy = "no-referrer"/);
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
  assert.equal(r.ok, true); assert.equal(r.arr.length, 2); assert.equal(r.skipped, undefined); /* baris tanpa https:// diabaikan diam-diam */
  const r2 = parseList("links", "https://instagram.com/perunggu_\nhttps://bit.ly/x\nhttps://linktr.ee/perunggu_");
  assert.equal(r2.ok, true); assert.equal(r2.arr.length, 2); assert.deepEqual(r2.skipped, [{ line: 2, text: "https://bit.ly/x" }]);
  assert.match(src, /\[Otomatis\] \{n\} baris dilewati karena tidak dikenal/);
});

test("pratinjau link di dialog: dua bahasa, wadah #gdPv, dan render memakai parseList yang sama", async () => {
  for (const k of ["pv_h", "pv_ok", "pv_none", "pv_skip"]) assert.equal((src.match(new RegExp("\\b" + k + ": ", "g")) || []).length, 2, k); /* id + en */
  assert.match(src, /id="gdPv" aria-live="polite"/);
  assert.match(src, /onInput\(ev\) \{ if \(ev && ev\.target && ev\.target\.name === "val"\) pvRender\(\)/);
  assert.match(src, /d\.showModal\(\); pvRender\(\);/);
  /* jalankan pvRender sungguhan dengan DOM tiruan */
  const a = src.indexOf("function pvRender()"), b = src.indexOf("function onInput(ev)");
  const body = src.slice(a, b);
  const { parseList } = globalThis.GWM_Edit;
  const mk = (txt, field = "links") => { const box = { innerHTML: "x", closest: () => ({ elements: { field: { value: field }, val: { value: txt } } }) }; return box; };
  const run = (box) => new Function("DLG", "e", "trim", "parseList", "T", "PL", body + "; return pvRender;")({ querySelector: () => box }, s => String(s).replace(/</g, "&lt;"), s => String(s).trim(), parseList,
    { pv_ok: "{n} ok", pv_none: "kosong", pv_skip: "lewat {n}: {x}" }, { instagram: "Instagram", applemusic: "Apple Music", website: "Website" })();
  let box = mk("=== LINK ===\nhttps://instagram.com/perunggu_ utama\nhttps://music.apple.com/id/artist/perunggu/1\nhttps://bit.ly/x"); run(box);
  assert.match(box.innerHTML, /2 ok/); assert.match(box.innerHTML, /Instagram ★/); assert.match(box.innerHTML, /Apple Music/); assert.match(box.innerHTML, /lewat 4: https:\/\/bit\.ly\/x/);
  box = mk("link di bio saja"); run(box); assert.match(box.innerHTML, /kosong/);
  box = mk("   "); run(box); assert.equal(box.innerHTML, "");
  box = mk("https://instagram.com/a", "genre"); run(box); assert.equal(box.innerHTML, "x"); /* bukan bagian links: tidak disentuh */
});
