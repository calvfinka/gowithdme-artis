import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
await import("../js/artis-edit.js");
const { parseList } = globalThis.GWM_Edit;
/* Aturan alamat dibaca langsung dari supabase/patch_artis_apple_music.sql lalu dicocokkan dengan keluaran parser. */
const sql = fs.readFileSync(new URL("../supabase/patch_artis_apple_music.sql", import.meta.url), "utf8");
const rules = {}; for (const m of sql.matchAll(/when '(\w+)'\s+then '([^']+)'/g)) rules[m[1]] = m[2];
const ok = (p, u) => !!rules[p] && !/\s/.test(u) && new RegExp("^https://([a-z0-9-]+\\.)*(" + rules[p] + ")(/|\\?|#|$)").test(u.toLowerCase());
const schema = fs.readFileSync(new URL("../supabase/schema_artis.sql", import.meta.url), "utf8");

test("SQL: delapan platform ada di patch dan di schema dasar", () => {
  assert.deepEqual(Object.keys(rules).sort(), ["applemusic", "instagram", "linktree", "spotify", "tiktok", "website", "x", "youtube"]);
  assert.match(schema, /platform in \('instagram','spotify','youtube','tiktok','x','applemusic','linktree','website'\)/);
  assert.match(schema, /when 'website'\s+then '\[a-z0-9-\]\+\\\.\[a-z\]\{2,\}'/);
});
test("SQL: contoh Perunggu lolos; link palsu ditolak", () => {
  assert.ok(ok("linktree", "https://linktr.ee/perunggu_") && ok("instagram", "https://instagram.com/perunggu_"));
  assert.ok(ok("youtube", "https://www.youtube.com/channel/UCTkiKmLQPAC_pR9Nbnc-4IA") && ok("website", "https://example.com/x") && ok("applemusic", "https://music.apple.com/id/artist/perunggu/123456"));
  for (const [p, u] of [["applemusic", "https://evil.com/music.apple.com"], ["linktree", "https://evil.com/linktr.ee"], ["website", "http://example.com"], ["website", "https://localhost"], ["instagram", "https://example.com/x"]]) assert.equal(ok(p, u), false, u);
});
test("SQL cocok dengan parser: semua keluaran parser lolos aturan database", () => {
  const corpus = ["https://linktr.ee/perunggu_", "https://instagram.com/perunggu_", "https://youtu.be/abc", "https://open.spotify.com/artist/1", "https://www.tiktok.com/@p",
    "https://twitter.com/p", "https://x.com/p?s=1", "https://perunggu.band/tour#a", "https://sub.domain.co.id/x", "https://INSTAGRAM.com/Perunggu_", "https://spoti.fi/x", "https://instagr.am/p", "https://music.apple.com/id/artist/x/1", "https://itunes.apple.com/id/artist/x/1"];
  for (const u of corpus) { const r = parseList("links", u); assert.equal(r.ok, true, u); const x = r.arr[0]; assert.ok(ok(x.platform, x.url), u + " -> " + x.platform); }
});
