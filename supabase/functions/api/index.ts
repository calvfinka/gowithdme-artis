// api: API Developer GoWithDME Tahap 1 (baca-saja, wajib kunci). Deploy: supabase functions deploy api --no-verify-jwt
// Kunci dicek lewat RPC api_authorize (service_role). Data lewat api_events_v1 / api_mountains_v1 (whitelist kolom publik).
// Alamat: https://<proyek>.supabase.co/functions/v1/api/events  (nanti dipetakan ke api.gowithdme.com lewat Worker).
import { createClient } from "npm:@supabase/supabase-js@2";
import { REASON_TEXT, dateParam, extractKey, intParam, meta, route, sha256Hex, textParam } from "./core.js";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-api-key, content-type",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Expose-Headers": "X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After",
};
const send = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", ...CORS, ...extra } });
const fail = (status: number, reason: string, extra: Record<string, string> = {}) =>
  send(status, { error: { code: status, reason, message: (REASON_TEXT as Record<string, string>)[reason] || reason } }, extra);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "GET" && req.method !== "HEAD") return fail(405, "method_not_allowed", { Allow: "GET, HEAD, OPTIONS" });
  const url = new URL(req.url);
  const r = route(url.pathname);
  if (!r) return fail(404, "not_found");

  const key = extractKey(req.headers);
  if (!key) return fail(401, "invalid_key", { "WWW-Authenticate": 'Bearer realm="GoWithDME API"' });
  const hash = await sha256Hex(key);
  const scope = r.scope; // null (ping) = cukup kunci valid, tanpa cek scope
  const { data: auth, error: ae } = await db.rpc("api_authorize", { p_hash: hash, p_scope: scope });
  if (ae || !auth) return fail(503, "unavailable");
  const rl: Record<string, string> = {};
  if (auth.limit != null) { rl["X-RateLimit-Limit"] = String(auth.limit); rl["X-RateLimit-Remaining"] = String(auth.remaining ?? 0); }
  if (!auth.ok) {
    if (auth.retry_after) rl["Retry-After"] = String(auth.retry_after);
    return fail(auth.code || 403, auth.reason || "forbidden", rl);
  }

  const q = url.searchParams;
  const limit = intParam(q.get("limit"), 50, 1, 100);
  const offset = intParam(q.get("offset"), 0, 0, 100000);
  let out: { total: number; data: unknown };
  if (r.name === "ping") {
    return send(200, { meta: meta(), ok: true, app: auth.app, daily_remaining: auth.daily_remaining }, rl);
  } else if (r.name === "events" || r.name === "event") {
    const { data, error } = await db.rpc("api_events_v1", {
      p_limit: r.name === "event" ? 1 : limit, p_offset: r.name === "event" ? 0 : offset,
      p_city: textParam(q.get("city")), p_category: textParam(q.get("category")), p_from: dateParam(q.get("from")), p_slug: r.slug ?? null,
    });
    if (error) return fail(500, "db", rl);
    out = data;
    if (r.name === "event") {
      if (!out.total) return fail(404, "not_found", rl);
      return send(200, { meta: meta({ count: 1 }), data: (out.data as unknown[])[0] }, rl);
    }
  } else if (r.name === "top_artists") {
    const topLimit = intParam(q.get("limit"), 20, 1, 50);
    const period = q.get("period") === "past30" ? "past30" : "active";
    const { data, error } = await db.rpc("api_top_artists_v1", { p_limit: topLimit, p_scope: period, p_city: textParam(q.get("city")) });
    if (error) return fail(500, "db", rl);
    return send(200, { meta: meta({ total: data.total, limit: topLimit, offset: 0 }), data: data.data }, rl);
  } else {
    const { data, error } = await db.rpc("api_mountains_v1", { p_limit: intParam(q.get("limit"), 100, 1, 200), p_offset: offset, p_province: textParam(q.get("province")) });
    if (error) return fail(500, "db", rl);
    out = data;
  }
  return send(200, { meta: meta({ total: out.total, limit, offset }), data: out.data }, rl);
});
