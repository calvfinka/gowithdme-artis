import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const rd = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const bp = rd("tools/build.py"), css = rd("src/ranking.css");

test("peringkat: halaman dua bahasa, hreflang timbal balik, canonical sendiri, ItemList + Breadcrumb", () => {
  assert.match(bp, /RK_SLUG=\{"id":"paling-sering-manggung","en":"most-on-stage"\}/);
  assert.match(bp, /<link rel="canonical" href="\{u\}"><link rel="alternate" hreflang="\{l\}" href="\{u\}"><link rel="alternate" hreflang="\{o\}" href="\{BASE\}\/\{o\}\/\{RK_SLUG\[o\]\}">/);
  assert.match(bp, /"@type":"ItemList"/); assert.match(bp, /"@type":"BreadcrumbList"/);
});
test("peringkat: hanya artis dengan >=2 event mendatang; kurang dari 3 artis = halaman, tautan, dan sitemap ditiadakan", () => {
  assert.match(bp, /def _rk_items\(min_up=2,limit=30\)/);
  assert.match(bp, /RK_ON=len\(RK\)>=3/);
  assert.match(bp, /if RK_ON: _w\(f"\{d\}\/\{RK_SLUG\[l\]\}\.html",ranking_page\(l\)\)/);
  assert.match(bp, /if RK_ON:\n    _ralt=/);
  assert.match(bp, /\{rk_link\}<\/section>/);
});
test("peringkat: slug tidak boleh bentrok dengan slug artis, hitungan event unik, tanpa klaim popularitas", () => {
  assert.match(bp, /assert _l not in _used/);
  assert.match(bp, /tot=len\(\{x\["slug"\] for r in RK for x in r\["up"\]\}\)/);
  assert.match(bp, /bukan data popularitas atau streaming/);
  assert.match(bp, /not popularity or streaming data/);
});
test("peringkat: CSS hanya memakai token (tanpa warna heksa), tombol bagikan tersembunyi tanpa JS dan ada tautan WhatsApp", () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.match(bp, /id="rk-sh" data-ok="\{esc\(t\["a_copied"\]\)\}" hidden/);
  assert.match(bp, /https:\/\/wa\.me\/\?text=/);
  assert.match(bp, /navigator\.share/);
});
