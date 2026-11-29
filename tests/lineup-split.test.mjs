// Pemisah line-up di tools/build.py. File tes ini SAMA di repo utama dan repo artis (logikanya harus identik).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../tools/build.py", import.meta.url), "utf8");
const blok = src.slice(src.indexOf("_PLACE=re.compile"), src.indexOf("ARTISTS={}"));
function split(teks) {
  const py = "import re,sys,json\nimport unicodedata as _ud\nimport os\n" +
    "d=json.load(sys.stdin)\ng={'re':re,'_ud':_ud,'os':os,'__name__':'t'}\n" +
    "exec(d['blok'].split('# Direktori Artis')[0],g)\nprint(json.dumps(g['split_lineup'](d['teks'])))";
  return JSON.parse(execFileSync("python3", ["-c", py], { input: JSON.stringify({ blok, teks }), encoding: "utf8" }));
}

test("literal array Postgres: kurung dan kutip tidak ikut jadi nama", () => {
  assert.deepEqual(split('{NPD,Perunggu,"Nadin Amizah","Reality Club",Marbles}'),
    ["NPD", "Perunggu", "Nadin Amizah", "Reality Club", "Marbles"]);
  assert.deepEqual(split("{A1,NULL,B2}"), ["A1", "B2"]);
});
test("penanda catatan kaki [1] dan [1, 2] dibuang", () => {
  assert.deepEqual(split("Lavora\n\nRadioska [1, 2]"), ["Lavora", "Radioska"]);
  assert.deepEqual(split("MCPR\n\nKopral Jono [1]"), ["MCPR", "Kopral Jono"]);
});
test("tanda bulat memisahkan nama", () => {
  assert.deepEqual(split("Day 5 (26 Des - Malam Puncak): LAST CHILD • DMX on 7 • Gen Ambyar"),
    ["LAST CHILD", "DMX on 7", "Gen Ambyar"]);
});
test("nama asli yang mirip pola aneh tidak dirusak", () => {
  assert.deepEqual(split("510, $AFA, Mr. Jono & Joni, BLOND:ISH, HOPE!, Yovie & Nuno"),
    ["510", "$AFA", "Mr. Jono & Joni", "BLOND:ISH", "HOPE!", "Yovie & Nuno"]);
  assert.deepEqual(split("Band {live} Special, Grup [XYZ]"), ["Band {live} Special", "Grup [XYZ]"]);
});
test("titik di depan nama dipertahankan (.Feast), titik sisa kalimat tetap dibuang", () => {
  assert.deepEqual(split("Hindia, .Feast, dan .Feast"), ["Hindia", ".Feast", ".Feast"]);
  assert.deepEqual(split('{Hindia,.Feast}'), ["Hindia", ".Feast"]);
  assert.deepEqual(split("Tulus. , ..Raisa, . Kahitna, Enau."), ["Tulus", "Raisa", "Kahitna", "Enau"]);
});
