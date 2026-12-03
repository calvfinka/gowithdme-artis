import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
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
  assert.match(bp, /id="rk-sh" data-ok="\{esc\(t\["a_copied"\]\)\}" data-tx="\{esc\(share\)\}" hidden/);
  assert.match(bp, /https:\/\/wa\.me\/\?text=/);
  assert.match(bp, /navigator\.share/);
});

test("peringkat: teks bagikan memuat 3 artis teratas dan tautan; tombol Bagikan membawa teks itu", () => {
  assert.match(bp, /def _rk_text\(l,u\)/);
  assert.match(bp, /for i,r in enumerate\(RK\[:3\]\)/);
  assert.match(bp, /navigator\.share\(\{title:t,text:b\.dataset\.tx,url:u\}\)/);
  assert.match(bp, /share=_rk_text\(l,u\); wa="https:\/\/wa\.me\/\?text="\+_up\.quote\(share\)/);
});
test("peringkat: kartu og:image 1200x630 per bahasa, tanpa Pillow jatuh ke gambar bawaan, kartu besar hanya bila ada kartu", () => {
  assert.match(bp, /import gen_og_peringkat as _go/);
  assert.match(bp, /RK_CARD=\{l:\(_rk_card\(l\) if RK_ON else None\) for l in RK_SLUG\}/);
  assert.match(bp, /"summary_large_image" if card else "summary"/);
  assert.match(bp, /og:image:width" content="1200"/);
  assert.match(rd(".github/workflows/sinkron.yml"), /pip install --quiet pillow/);
});
test("gen_og_peringkat: JPG 1200x630, nama berhash berubah bila isi berubah, berkas lama dibersihkan (dilewati bila tanpa Pillow)", t => {
  const py = c => { try { return execFileSync("python3", ["-c", c], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" }).trim(); } catch (e) { return "ERR"; } };
  if (py("import PIL") === "ERR") return t.skip("tanpa Pillow");
  const out = py(`
import sys, os, tempfile
sys.path.insert(0, "tools")
import gen_og_peringkat as g
d = tempfile.mkdtemp()
r = [("Perunggu", "13 event"), ("For Revenge", "9 event"), ("Dongker", "6 event")]
a = g.build(d, "id", "Judul", r, "foot")
b = g.build(d, "id", "Judul", r, "foot")
c = g.build(d, "id", "Judul", [("Lain", "1 event")] + r[1:], "foot")
from PIL import Image
im = Image.open(os.path.join(d, "og", c))
print(a == b, a != c, im.size[0], im.size[1], im.format, sorted(os.listdir(os.path.join(d, "og"))) == [c], g.build(d, "id", "x", [], "f"))
`);
  assert.equal(out, "True True 1200 630 JPEG True None");
});
