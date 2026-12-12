// Logika murni API Developer (dipakai index.ts dan diuji di tests/api-keys.test.mjs). Tanpa Deno/Node API khusus.
export const KEY_RE = /^gwd_live_[0-9a-f]{48}$/;
export const SITE = "https://gowithdme.com";
export const DOCS = "https://docs.gowithdme.com/developer/api-event/";
export const ATTRIBUTION = {
  required: true,
  text: "Sumber data: GoWithDME (gowithdme.com)",
  text_en: "Data source: GoWithDME (gowithdme.com)",
  url: SITE,
};

// Kunci dari header `Authorization: Bearer ...` atau `X-API-Key`. Kembalikan null bila bentuknya salah (tanpa menyentuh database).
export function extractKey(headers) {
  const a = headers.get("authorization") || "";
  const m = /^Bearer\s+(\S+)$/i.exec(a);
  const k = (m ? m[1] : headers.get("x-api-key") || "").trim();
  return KEY_RE.test(k) ? k : null;
}

export async function sha256Hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function intParam(v, def, min, max) {
  const n = Number.parseInt(v ?? "", 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(Math.max(n, min), max);
}

export function dateParam(v) {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
}

export function textParam(v, max = 60) {
  return typeof v === "string" && v.length > 0 && v.length <= max ? v : null;
}

// Rute: /events, /events/{slug}, /mountains, /artists/top, /ping. Awalan fungsi (/functions/v1/api atau /api/v1) dibuang.
export function route(pathname) {
  const p = pathname.replace(/^\/(functions\/v1\/)?api(\/v1)?/, "").replace(/\/+$/, "") || "/";
  if (p === "/" || p === "/ping") return { name: "ping", scope: null };
  if (p === "/events") return { name: "events", scope: "events:read" };
  let m = /^\/events\/([a-z0-9-]{1,120})$/.exec(p);
  if (m) return { name: "event", scope: "events:read", slug: m[1] };
  if (p === "/mountains") return { name: "mountains", scope: "mountains:read" };
  if (p === "/artists/top") return { name: "top_artists", scope: "artists:read" };
  return null;
}

export const REASON_TEXT = {
  invalid_key: "Kunci tidak valid atau sudah dicabut.",
  app_not_active: "Aplikasi belum disetujui atau ditangguhkan.",
  scope_denied: "Kunci ini tidak punya izin (scope) untuk endpoint tersebut.",
  rate_limited: "Terlalu banyak permintaan per menit.",
  daily_quota: "Kuota harian habis.",
};

export function meta(extra = {}) {
  return { api_version: "v1", source: "GoWithDME", attribution: ATTRIBUTION, terms: DOCS, ...extra };
}
