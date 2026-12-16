#!/usr/bin/env python3
"""Cari link Spotify artis yang belum punya, lewat MusicBrainz (gratis, tanpa kunci).
Hanya MEMBUAT USULAN (usulan_spotify.sql + usulan_spotify.csv), tidak mengubah database.
Pakai: python3 tools/spotify_dari_musicbrainz.py [jumlah]   (kosong = semua)"""
import csv, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
URL = os.environ.get("SUPABASE_URL", "https://jhqkylnqvhrljpaknjcg.supabase.co").rstrip("/")
KEY = os.environ.get("SUPABASE_ANON_KEY", "sb_publishable_WEpourxfk4IKga2XyxKucQ_hkmxuJnY")
MB = "https://musicbrainz.org/ws/2/artist"
UA = "GoWithDME-Artis/1.0 (https://artis.gowithdme.com)"

def get(url, headers):
    for coba in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError) as e:
            if getattr(e, "code", 503) < 500 and getattr(e, "code", 0) != 429: raise
            time.sleep(3 * (coba + 1))
    raise RuntimeError("server tidak menjawab")

def mb(path):
    time.sleep(1.1)  # aturan MusicBrainz: maksimal 1 permintaan per detik
    return get(MB + path, {"User-Agent": UA, "Accept": "application/json"})

def kunci(s):
    s = unicodedata.normalize("NFKD", s.casefold())
    return re.sub(r"[^\w$&]|_", "", "".join(c for c in s if not unicodedata.combining(c))) or s

def cari(nama):
    """-> (status, url, negara, keterangan)"""
    frasa = nama.replace("\\", "\\\\").replace('"', '\\"')
    q = urllib.parse.urlencode({"query": f'artist:"{frasa}" OR alias:"{frasa}"', "fmt": "json", "limit": 25})
    k = kunci(nama)
    cocok = [a for a in mb("?" + q).get("artists", [])
             if k in {kunci(a["name"])} | {kunci(x["name"]) for x in a.get("aliases") or []}]
    if not cocok: return "tidak ketemu", "", "", "nama tidak ada di MusicBrainz"
    lokal = [a for a in cocok if a.get("country") == "ID"]
    pilih = lokal if lokal else cocok
    if len(pilih) > 1: return "ambigu", "", "", f"{len(pilih)} artis bernama sama"
    a = pilih[0]; negara = a.get("country") or "?"
    links = set()
    for r in mb(f"/{a['id']}?inc=url-rels&fmt=json").get("relations", []):
        m = re.match(r"https://open\.spotify\.com/artist/([A-Za-z0-9]{22})", (r.get("url") or {}).get("resource", ""))
        if m and not r.get("ended"): links.add(m.group(0))
    if len(links) != 1: return ("ambigu" if links else "tanpa link"), " ".join(sorted(links)), negara, "cek manual"
    # hanya artis Indonesia dan satu-satunya yang cocok yang langsung dipakai
    return ("yakin" if negara == "ID" else "perlu dicek"), links.pop(), negara, a.get("disambiguation", "")

def main():
    q = urllib.parse.urlencode({"select": "id,name,artist_links(platform)", "status": "eq.aktif", "order": "name", "limit": "1000"}, safe="(),")
    arts = [a for a in get(f"{URL}/rest/v1/artists?{q}", {"apikey": KEY, "Authorization": "Bearer " + KEY})
            if not any(l["platform"] == "spotify" for l in a["artist_links"])]
    if len(sys.argv) > 1 and sys.argv[1]: arts = arts[:int(sys.argv[1])]
    hasil = []
    for n, a in enumerate(arts, 1):
        try: status, url, negara, ket = cari(a["name"])
        except Exception as e: status, url, negara, ket = "error", "", "", str(e)
        hasil.append({"nama": a["name"], "status": status, "negara": negara, "spotify_url": url, "keterangan": ket, "artist_id": a["id"]})
        print(f"[{n}/{len(arts)}] {a['name']}: {status} {url}", flush=True)

    with open("usulan_spotify.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, ["nama", "status", "negara", "spotify_url", "keterangan", "artist_id"]); w.writeheader(); w.writerows(hasil)
    with open("usulan_spotify.sql", "w", encoding="utf-8") as f:
        f.write("-- Jalankan di Supabase > SQL Editor. Baris berawalan '-- ' belum aktif: buka link-nya,\n-- kalau artisnya benar hapus '-- ' di depan 'insert'.\n")
        for h in sorted(hasil, key=lambda h: h["status"] != "yakin"):
            if h["status"] not in ("yakin", "perlu dicek"): continue
            nm = " ".join(h["nama"].split())
            sql = (f"insert into public.artist_links(artist_id,platform,url,is_primary) select '{h['artist_id']}','spotify','{h['spotify_url']}',true "
                   f"where not exists (select 1 from public.artist_links where artist_id='{h['artist_id']}' and platform='spotify');")
            f.write(f"\n-- {nm} [{h['negara']}] {h['spotify_url']}\n" + ("" if h["status"] == "yakin" else "-- ") + sql + "\n")
    teks = "## Usulan link Spotify\n" + "\n".join(f"- {s}: {sum(h['status'] == s for h in hasil)}" for s in ("yakin", "perlu dicek", "ambigu", "tanpa link", "tidak ketemu", "error"))
    print(teks)
    if os.environ.get("GITHUB_STEP_SUMMARY"): open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8").write(teks + "\n")

if __name__ == "__main__": main()
