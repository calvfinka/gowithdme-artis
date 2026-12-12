#!/usr/bin/env python3
"""Buat tools/nama.txt: artis aktif yang BELUM punya link Spotify, diurutkan dari yang paling sering manggung.
Dipakai sebelum spotify_cari.py (lihat .github/workflows/spotify-usulan.yml).
Pakai:  python3 tools/spotify_daftar.py [jumlah]      # default 60
"""
import json, os, re, sys, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = os.environ.get("SUPABASE_URL", "https://jhqkylnqvhrljpaknjcg.supabase.co").rstrip("/")
KEY = os.environ.get("SUPABASE_ANON_KEY", "sb_publishable_WEpourxfk4IKga2XyxKucQ_hkmxuJnY")
N = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("JUMLAH", "60"))
q = urllib.parse.urlencode({"select": "name,artist_links(platform)", "status": "eq.aktif", "limit": "3000"}, safe="*,().")
req = urllib.request.Request(f"{URL}/rest/v1/artists?{q}", headers={"apikey": KEY, "Authorization": "Bearer " + KEY})
rows = json.load(urllib.request.urlopen(req, timeout=60))
tampil = {}
for e in json.load(open(os.path.join(ROOT, "data", "events.json"), encoding="utf-8")):
    for x in re.split(r"[,;\n]", e.get("lineup") or ""):
        k = x.strip(' {}"').lower(); tampil[k] = tampil.get(k, 0) + 1
cand = []
for r in rows:
    if any(l.get("platform") == "spotify" for l in (r.get("artist_links") or [])): continue
    cand.append((tampil.get(r["name"].strip().lower(), 0), r["name"]))
cand.sort(key=lambda x: (-x[0], x[1].lower()))
names = [n for _, n in cand[:N]]
open(os.path.join(ROOT, "tools", "nama.txt"), "w", encoding="utf-8").write("\n".join(names) + "\n")
print(f"{len(names)} nama ditulis ke tools/nama.txt (dari {len(cand)} artis tanpa Spotify yang punya event)")
