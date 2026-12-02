import test from "node:test"; import assert from "node:assert/strict";
await import("../src/artist-page.js");
const { ics } = globalThis.GWM_Artist;
test("ics: event seharian, DTEND eksklusif, karakter khusus di-escape", () => {
  const t = ics({ uid: "a@x", t: "Fest, A; B", s: "2026-12-11", e: "2026-12-13", w: "Gedung, Kota", u: "https://gowithdme.com/id/e/a", now: "20261202T000000Z" });
  assert.ok(t.startsWith("BEGIN:VCALENDAR\r\n") && t.endsWith("END:VCALENDAR\r\n"));
  assert.match(t, /DTSTART;VALUE=DATE:20261211\r\n/); assert.match(t, /DTEND;VALUE=DATE:20261214\r\n/);
  assert.match(t, /SUMMARY:Fest\\, A\\; B\r\n/); assert.match(t, /LOCATION:Gedung\\, Kota\r\n/);
});
test("ics: satu hari & akhir bulan", () => {
  const t = ics({ uid: "b@x", t: "X", s: "2026-12-31", e: "", now: "20261202T000000Z" });
  assert.match(t, /DTEND;VALUE=DATE:20270101\r\n/);
});
test("ics: baris panjang dilipat <=75 karakter", () => {
  const t = ics({ uid: "c@x", t: "J".repeat(200), s: "2026-12-01", now: "20261202T000000Z" });
  assert.ok(t.split("\r\n").every(l => l.length <= 75));
});
