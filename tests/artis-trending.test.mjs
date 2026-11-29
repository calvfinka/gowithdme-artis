import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const rd = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const js = rd("src/artists-index.js"), css = rd("src/artists-index.css"), bp = rd("tools/build.py");

test("trending: kartu punya inisial + data-slug langsung di HTML (tanpa geser tata letak), warna sama dengan avatar halaman artis", () => {
  assert.match(bp, /class="ax-t" data-slug="\{sl\}"/);
  assert.match(bp, /class="ax-av" style="--h:\{hue\}" aria-hidden="true">\{esc\(_ainitials/);
  assert.match(bp, /hue=sum\(map\(ord,a\["slug"\]\)\)%360/);
});
test("trending: URL dan kunci Supabase hanya dari js/artis-edit.js (satu sumber), kunci hanya yang publik", () => {
  assert.match(bp, /var CFG = \\\{ url:/);
  assert.match(bp, /data-sb="\{esc\(sbu\)\}" data-k="\{esc\(sbk\)\}"/);
  assert.doesNotMatch(bp + js + css, /service_role|sb_secret_/);
});
test("trending: satu permintaan untuk 3 slug, hanya foto utama, cache 10 menit, gagal = inisial tetap", () => {
  assert.match(js, /artists\?slug=in\.\(/);
  assert.match(js, /artist_photos\(storage_path,is_main\)/);
  assert.match(js, /filter\(function\(p\)\{return p\.is_main\}\)/);
  assert.match(js, /6e5/); assert.match(js, /sessionStorage/);
  assert.match(js, /\.catch\(function\(\)\{\}\)/);
  assert.match(js, /\/storage\/v1\/object\/public\/artist-photos\//);
  assert.doesNotMatch(js, /\.ax-c\[data-slug\]/); /* hanya 3 kartu Trending, bukan 413 kartu grid */
});
test("trending: CSS foto: terpotong rapi, tidak mengganggu teks, nama tidak terpotong di kartu sempit HP", () => {
  assert.match(css, /\.ax-av img\{[^}]*object-fit:cover[^}]*object-position:50% 25%/);
  assert.match(css, /\.ax-tr>li:not\(:first-child\) \.ax-id\{flex-direction:column/);
});

test("indeks: daftar bertahap (24 + Tampilkan lagi), semua kartu tetap di HTML, tanpa JS semua tampil", () => {
  assert.match(js, /var PAGE=24/);
  assert.match(js, /more\.addEventListener\("click",function\(\)\{st\.lim\+=PAGE; apply\(\)\}\)/);
  assert.match(js, /st\.lim=PAGE/); /* setiap ganti cari/huruf/urutan/filter, batas kembali ke 24 */
  assert.match(js, /apply\(\); \/\* batas awal/);
  assert.match(bp, /id="ax-foot" hidden/); /* tombol tersembunyi bila tanpa JS: semua kartu memang sudah tampil */
  assert.match(bp, /data-more="\{esc\(t\["a_more"\]\)\}" data-showing/);
  for (const k of ["a_more", "a_showing", "a_has_up"]) assert.equal((bp.match(new RegExp('"' + k + '":', "g")) || []).length, 2, k); /* id + en */
});
test("indeks: tombol Ada jadwal, urutan seri memihak yang punya jadwal, kartu padat satu tautan (nama) yang memenuhi kartu", () => {
  assert.match(bp, /id="ax-up" aria-pressed="false"/);
  assert.match(bp, /not _hasup\(a\),a\["name"\]\.lower\(\)/);
  assert.match(bp, /data-u" if up else ""/);
  assert.match(js, /\(!st\.u\|\|it\.u\)/);
  assert.match(css, /\.ax-c \.ax-n a::after\{content:"";position:absolute;inset:0/);
  const card = bp.slice(bp.indexOf("# kartu daftar dipadatkan"), bp.indexOf("def _sbcfg"));
  assert.doesNotMatch(card, /class="ax-b"|<ul class="ax-ev">/); /* kartu daftar tanpa tombol dan tanpa daftar event panjang */
});
