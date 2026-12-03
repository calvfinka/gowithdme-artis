#!/usr/bin/env python3
"""Cari link Spotify artis lewat Spotify Web API resmi, lalu tulis SQL untuk artist_links.

Pakai:
  export SPOTIFY_ID=...  SPOTIFY_SECRET=...     # dari https://developer.spotify.com/dashboard (buat app, gratis)
  python3 spotify_cari.py nama.txt              # satu nama artis per baris (sama persis dengan nama di database)
Hasil: spotify_links.sql (tinjau dulu, lalu jalankan di SQL Editor) dan spotify_review.csv (semua kandidat).

Aturan aman: hanya nama yang SAMA PERSIS (huruf besar/kecil & tanda baca diabaikan) dan terpopuler yang jelas menang
yang ditulis aktif. Nama ambigu / kurang populer ditulis sebagai komentar -- cek manual dulu, jangan dijalankan buta.
"""
import base64, csv, json, os, re, sys, unicodedata, urllib.parse, urllib.request

def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", s)

def api(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)

def token():
    k = base64.b64encode(f'{os.environ["SPOTIFY_ID"]}:{os.environ["SPOTIFY_SECRET"]}'.encode()).decode()
    return api("https://accounts.spotify.com/api/token", b"grant_type=client_credentials",
               {"Authorization": "Basic " + k, "Content-Type": "application/x-www-form-urlencoded"})["access_token"]

def cari(name, tk):
    q = urllib.parse.urlencode({"q": name, "type": "artist", "limit": 10, "market": "ID"})
    return api("https://api.spotify.com/v1/search?" + q, headers={"Authorization": "Bearer " + tk})["artists"]["items"]

def putuskan(name, items):
    """-> (artis_terpilih | None, status). 'yakin' hanya bila persis satu nama sama dan cukup populer atau jauh mengungguli."""
    same = sorted((i for i in items if norm(i["name"]) == norm(name)), key=lambda i: -i.get("popularity", 0))
    if not same: return None, "tidak-ketemu"
    top = same[0]
    if len(same) > 1 and same[1].get("popularity", 0) * 2 > top.get("popularity", 0): return top, "ambigu"
    if top.get("popularity", 0) < 15: return top, "kurang-populer"
    return top, "yakin"

def q(s): return "'" + s.replace("'", "''") + "'"

def sql_for(name, a):
    url = "https://open.spotify.com/artist/" + a["id"]
    return (f"-- {name} -> {a['name']} (popularitas {a.get('popularity')}, {a.get('followers', {}).get('total')} pengikut)\n"
            f"insert into public.artist_links(artist_id, platform, url, is_primary)\n"
            f"select id, 'spotify', {q(url)}, true from public.artists where lower(nama_panggung)=lower({q(name)})\n"
            f"and not exists (select 1 from public.artist_links l where l.artist_id=artists.id and l.platform='spotify');\n"
            f"-- bila artis ini hanya punya link pencarian (/search/), ganti:\n"
            f"update public.artist_links l set url={q(url)} from public.artists a where a.id=l.artist_id "
            f"and lower(a.nama_panggung)=lower({q(name)}) and l.platform='spotify' and l.url like '%open.spotify.com/search/%';\n")

def main(path, find=cari):
    names = [n.strip() for n in open(path, encoding="utf-8") if n.strip()]
    tk = token() if find is cari else None
    out, rows = ["-- dihasilkan spotify_cari.py; baris berkomentar = perlu dicek manual\nbegin;\n"], []
    for n in names:
        items = find(n, tk) if find is cari else find(n)
        a, st = putuskan(n, items)
        rows.append([n, st, a and a["name"], a and a["id"], a and a.get("popularity"), a and a.get("followers", {}).get("total"), a and ",".join(a.get("genres", [])[:3])])
        if st == "yakin": out.append(sql_for(n, a))
        elif a: out.append("/* CEK MANUAL (" + st + ")\n" + sql_for(n, a) + "*/\n")
        else: out.append(f"-- {n}: tidak ketemu di Spotify\n")
        print(f"{st:15} {n}")
    out.append("commit;\n")
    open("spotify_links.sql", "w", encoding="utf-8").write("\n".join(out))
    with open("spotify_review.csv", "w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows([["nama_di_db", "status", "nama_spotify", "id", "popularitas", "pengikut", "genre"]] + rows)

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "nama.txt")
