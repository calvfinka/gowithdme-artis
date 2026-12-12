// Uji API Developer Tahap 1: logika murni (core.js) dan jaminan keamanan di schema_api.sql.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import * as core from "../supabase/functions/api/core.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const sql = readFileSync(path.join(root, "supabase/schema_api.sql"), "utf8");
const good = "gwd_live_" + "a1b2c3d4".repeat(6);
const H = (o) => new Headers(o);

test("extractKey: Bearer dan X-API-Key; bentuk salah ditolak tanpa ke database", () => {
  assert.equal(core.extractKey(H({ authorization: `Bearer ${good}` })), good);
  assert.equal(core.extractKey(H({ "x-api-key": good })), good);
  for (const bad of ["", "Bearer", `Bearer ${good}x`, "Bearer gwd_live_xyz", `Basic ${good}`, "Bearer " + good.toUpperCase()])
    assert.equal(core.extractKey(H({ authorization: bad })), null, bad);
  assert.equal(core.extractKey(H({})), null);
});

test("sha256Hex cocok dengan vektor uji baku", async () => {
  assert.equal(await core.sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("parameter dibatasi", () => {
  assert.equal(core.intParam("999", 50, 1, 100), 100);
  assert.equal(core.intParam("-5", 50, 1, 100), 1);
  assert.equal(core.intParam("abc", 50, 1, 100), 50);
  assert.equal(core.dateParam("2026-12-31"), "2026-12-31");
  assert.equal(core.dateParam("31-12-2026"), null);
  assert.equal(core.dateParam("2026-13-45"), null);
  assert.equal(core.textParam("x".repeat(61)), null);
});

test("rute: awalan fungsi dibuang, scope sesuai", () => {
  assert.deepEqual(core.route("/functions/v1/api/events"), { name: "events", scope: "events:read" });
  assert.deepEqual(core.route("/api/v1/events/"), { name: "events", scope: "events:read" });
  assert.deepEqual(core.route("/events/konser-a-1"), { name: "event", scope: "events:read", slug: "konser-a-1" });
  assert.equal(core.route("/mountains").scope, "mountains:read");
  assert.deepEqual(core.route("/api/v1/artists/top"), { name: "top_artists", scope: "artists:read" });
  assert.equal(core.route("/ping").scope, null);
  assert.equal(core.route("/events/../x"), null);
  assert.equal(core.route("/admin"), null);
});

test("respons membawa atribusi dan tautan aturan", () => {
  const m = core.meta({ total: 1 });
  assert.equal(m.attribution.required, true);
  assert.match(m.attribution.text, /GoWithDME/);
  assert.equal(m.total, 1);
});

test("schema_api.sql: tabel tertutup, hash saja, fungsi data hanya service_role", () => {
  for (const t of ["api_apps", "api_keys", "api_usage_min", "api_usage_day", "api_mountains"])
    assert.match(sql, new RegExp(`alter table ${t} enable row level security`), `RLS ${t}`);
  assert.match(sql, /revoke all on api_apps, api_keys, api_usage_min, api_usage_day, api_mountains from anon, authenticated/);
  assert.match(sql, /grant select \(id, app_id, key_prefix, created_at, expires_at, revoked_at, last_used_at\) on api_keys/);
  assert.doesNotMatch(sql, /grant select[^;]*key_hash/i, "key_hash tidak boleh bisa dibaca klien");
  assert.match(sql, /key_hash text not null unique/);
  assert.doesNotMatch(sql, /\bkey_plain\b|\bapi_key text\b/);
  assert.match(sql, /revoke all on function api_authorize[\s\S]*?from public, anon, authenticated;\s*grant execute on function api_authorize[\s\S]*?to service_role/);
  assert.match(sql, /if not is_owner\(\) then/);
});

test("kolom API event di SQL sama dengan whitelist tools/gen_api.py", () => {
  const py = readFileSync(path.join(root, "tools/gen_api.py"), "utf8");
  const fields = [...py.match(/FIELDS = \[([\s\S]*?)\]/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  const fn = sql.slice(sql.indexOf("function api_events_v1"), sql.indexOf("function api_mountains_v1"));
  for (const f of fields) assert.ok(fn.includes(`'${f}'`), `kolom ${f} hilang di api_events_v1`);
  for (const bad of ["poster_url", "contact_wa", "affiliate_note", "boost_score", "sponsor_label", "source_ig", "extra_posters"])
    assert.ok(!fn.includes(`'${bad}'`), `kolom privat bocor: ${bad}`);
});

test("api_gunung_data.sql sesuai js/gunung-data.js", () => {
  const r = spawnSync("python3", ["tools/gen_api_gunung_sql.py", "--check"], { cwd: root });
  assert.equal(r.status, 0);
});
