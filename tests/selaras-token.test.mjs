// Token desain artis HARUS sama dengan nilai EFEKTIF situs utama (css/style.css ditimpa css/portal-pro.css).
// Nilai di bawah diukur di browser dari gowithdme.com pada 29 Nov 2026. Kalau situs utama berubah, ubah di sini DAN di 3 file CSS.
import test from "node:test"; import assert from "node:assert/strict"; import {readFileSync} from "node:fs";
const rd=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const LIGHT={bg:"#FFFFFF",side:"#F7F8FA",ink:"#0D1110",mute:"#5A6662",faint:"#8A9691",line:"#E5E9E7",hover:"#EEF2F0",sel:"#E3F1EB",brand:"#0E5A46","brand-ink":"#FFFFFF",accent:"#E4501A","accent-ink":"#FFFFFF"};
const DARK={bg:"#0D1110",side:"#151B19",ink:"#F1F5F3",mute:"#98A7A1",faint:"#66756F",line:"#232C28",hover:"#1C2421",sel:"#123328",brand:"#34D399","brand-ink":"#05241A",accent:"#FF6A33","accent-ink":"#1A0A03"};
const val=(blk,k)=>{const m=blk.match(new RegExp("--"+k+":([^;}]+)"));return m&&m[1].trim()};
function blocks(css){
  const light=css.match(/^:root\{([^}]*)\}/m)[1];
  const dark=css.match(/^:root\[data-theme="dark"\]\{([^}]*)\}/m)[1];
  return {light,dark};
}
for (const f of ["artists-index.css","artist-page.css"]) {
  test(`${f}: token terang = situs utama`,()=>{const b=blocks(rd(f)).light;for(const [k,v] of Object.entries(LIGHT)) assert.equal(val(b,k),v,`--${k}`)});
  test(`${f}: token gelap = situs utama (hijau #34D399)`,()=>{const b=blocks(rd(f)).dark;for(const [k,v] of Object.entries(DARK)) assert.equal(val(b,k),v,`--${k}`)});
  test(`${f}: radius & font = situs utama`,()=>{const b=blocks(rd(f)).light;assert.equal(val(b,"r-card"),"16px");assert.equal(val(b,"r-ctl"),"10px");assert.match(b,/--f:'Plus Jakarta Sans'/)});
  test(`${f}: tidak ada sisa warna lama`,()=>{const s=rd(f);for(const old of ["#4FC9A4","#161618","#111113","#F5F5F7","#1D1D1F","--bink","--aink"]) assert.ok(!s.includes(old),old)});
}
test("hanya satu cara tema: site-header tidak memakai --card",()=>assert.ok(!rd("site-header.css").includes("--card")));
test("subjudul Trending ditumpuk di bawah judul (tidak melayang kanan)",()=>{const s=rd("artists-index.css");assert.match(s,/\.ax-h\{display:block/);assert.ok(!/\.ax-h\{display:flex/.test(s))});
