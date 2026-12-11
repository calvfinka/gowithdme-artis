// Footer terklasifikasi harus ada di SEMUA halaman artis.gowithdme.com (artis, indeks, peringkat, 404, pemilih bahasa).
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
const rd=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
const bp=rd("tools/build.py"), ck=rd("tools/cek_hasil.py"), css=rd("src/site-footer.css");
test("site_footer dipasang di halaman artis, indeks, peringkat, 404, dan pemilih bahasa",()=>{
  assert.match(bp,/\{site_footer\(l\)\}<script>\{ART_JS\}/);
  assert.match(bp,/\{site_footer\(l\)\}<script>\{_read_src\("artists-index\.js"\)\}/);
  assert.match(bp,/\{site_footer\(l\)\}<script>\{RK_JS\}/);
  assert.equal((bp.match(/site_footer\("(id|en)","\/(id|en)\/"\)/g)||[]).length,3,"404 (id+en) dan pemilih bahasa");
});
test("footer lama polos (class=foot) sudah diganti",()=>{ assert.ok(!bp.includes('<footer class="foot">')); });
test("lima kelompok tautan: Artis, Jelajahi, Alat gunung, Layanan, Bantuan & legal",()=>{
  for (const k of ["g_art","g_exp","g_tool","g_svc","g_help"]) assert.ok(bp.includes('"'+k+'"'),"hilang: "+k);
  assert.ok(css.includes(".gf-cols{")&&css.includes("repeat(5,"));
});
test("cek_hasil.py mewajibkan footer di setiap halaman",()=>{ assert.ok(ck.includes("tidak ada footer terklasifikasi")); });
