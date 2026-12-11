// Komponen artis diselaraskan dengan situs utama: baris event satu bahasa desain, header (bahasa + tema), tautan silang "Cari teman".
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
const rd=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
const bp=rd("tools/build.py"), ev=rd("src/event-row.css"), ix=rd("src/artists-index.css"), ap=rd("src/artist-page.css"), hd=rd("src/site-header.css");

test("event-row.css di-inline ke halaman artis DAN indeks (satu sumber gaya kartu event)",()=>{
  assert.match(bp,/<style>\{ART_CSS\}\{EV_CSS\}\{HDR_CSS\}\{FTR_CSS\}<\/style>/);
  assert.match(bp,/artists-index\.css"\)\}\{EV_CSS\}\{HDR_CSS\}/);
  assert.match(bp,/EV_CSS=_read_src\("event-row\.css"\)/);
});
test("aturan kartu event hanya ada di event-row.css (tidak ganda di halaman artis / indeks)",()=>{
  for (const sel of [".ev{",".evc{",".ev .dt{",".ev .ttl{",".ev .ct{"]) {
    assert.ok(ev.includes(sel),"hilang di event-row.css: "+sel);
    assert.ok(!ap.includes("\n"+sel) && !ix.includes("\n"+sel),"ganda di CSS halaman: "+sel);
  }
  assert.ok(!/\.ax-ev li\{|\.ax-ev li a|\.ax-nt\{|\.ax-nx\{/.test(ix),"sisa gaya baris event lama di indeks");
});
test("urutan DOM baris event: tanggal (time.dt) -> nama (.ttl) -> kota (.ct), di halaman artis, Trending, dan kartu daftar",()=>{
  const rows=bp.match(/<time class="dt"[^\n]*\n?[^\n]*class="ttl"[^\n]*\{pin\}/g)||[];
  assert.ok(rows.length>=3,"harus 3 tempat: kartu artis, Trending, kartu daftar; ditemukan "+rows.length);
  for (const r of rows) assert.ok(r.indexOf('class="dt"')<r.indexOf('class="ttl"') && r.indexOf('class="ttl"')<r.indexOf("{pin}"));
});
test("lebar wadah sempit: tanggal jadi chip di atas nama (container query), supaya nama tidak 3 baris di kartu setengah layar",()=>{
  assert.match(ev,/container-type:inline-size/); assert.match(ev,/@container \(max-width:219px\)/);
  assert.match(ix,/\.ax-tr>li:not\(:first-child\) \.ax-ev li:nth-child\(n\+2\)\{display:none\}/);
});
test("header: tombol tema (#theme, dipakai js/theme.js) + tautan bahasa di KEDUA halaman, gaya = situs utama",()=>{
  assert.match(bp,/id=\\?"theme\\?"/); assert.match(bp,/site_bar\(l,f'\.\.\/\{o\}\/\{esc\(a\["slug"\]\)\}'\)/); assert.match(bp,/site_bar\(l,f'\.\.\/\{o\}\/'\)/);
  assert.match(hd,/\.gb \.ico-btn\{width:32px;height:32px;border-radius:8px/); assert.match(hd,/\.gb \.lang\{/);
  assert.match(rd("js/theme.js"),/#theme,#mmTheme/);
  assert.ok(!/\n\.lang/.test(ap),"gaya .lang ganda di artist-page.css");
});
test("tautan silang: halaman artis -> event utama -> ajakan teman (event?e=<slug>&teman=1); bukan CSS global",()=>{
  assert.match(bp,/\{MAIN\}\/\{l\}\/event\?e=\{esc\(nxe\["slug"\]\)\}&amp;teman=1/);
  assert.match(bp,/a_cta_teman/); assert.match(ap,/\.cta\{/);
  assert.match(bp,/href="\{MAIN\}\/\{l\}\/e\/\{esc\(x\["slug"\]\)\}"/);
});
test("kartu indeks tetap lengkap di HTML (bot/SEO): kartu daftar tidak disembunyikan oleh perubahan ini",()=>{
  assert.match(bp,/class="ax-c" data-l=/); assert.match(ix,/\.ax:not\(\.ax-def\) \.ax-trend\{display:none\}/);
});
