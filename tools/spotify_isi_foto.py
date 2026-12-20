#!/usr/bin/env python3
"""Isi artist_spotify_photo.image_url dari Spotify API.
Env: SPOTIFY_ID, SPOTIFY_SECRET, SUPABASE_SERVICE_KEY (rahasia, jangan di-commit).
Pakai: python3 tools/spotify_isi_foto.py          -> cek saja, tidak menulis
       python3 tools/spotify_isi_foto.py --isi    -> tulis ke Supabase
       tambahkan --pilih-indonesia agar nama ambigu dipilih otomatis bila hanya satu kandidat berlabel Indonesia
Nama di tools/spotify_lewati.txt (satu per baris) dilewati."""
import base64, csv, difflib, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.environ.get("SUPABASE_URL", "https://jhqkylnqvhrljpaknjcg.supabase.co").rstrip("/") + "/rest/v1/"
REFRESH = {"Axl Rose", "Littlefingers"}
ISI = "--isi" in sys.argv
PILIH = "--pilih-indonesia" in sys.argv  # ambigu: pilih otomatis jika hanya satu kandidat berlabel genre Indonesia

def indo(x): return any("indo" in g.lower() for g in (x.get("genres") or []))

class Stop(Exception): pass

def http(url, headers, data=None):
    for coba in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=60) as r:
                body = r.read()
                return json.loads(body) if body else None
        except urllib.error.HTTPError as e:
            if e.code == 429:
                tunggu = int(e.headers.get("Retry-After") or 5)
                if tunggu > 120: raise Stop(f"kuota Spotify habis, coba lagi {tunggu//60} menit lagi")
                time.sleep(tunggu + 1); continue
            if e.code >= 500: time.sleep(2 ** coba); continue
            pesan = f"HTTP {e.code}: {e.read().decode(errors='replace')[:200]}"
            if e.code in (401, 403): raise Stop(pesan)
            raise RuntimeError(pesan)
    raise RuntimeError("gagal setelah 5 percobaan")

def kunci(s):
    s = unicodedata.normalize("NFKD", s.casefold())
    return re.sub(r"[^\w$&]|_", "", "".join(c for c in s if not unicodedata.combining(c))) or s

def main():
    env = os.environ
    for k in ("SPOTIFY_ID", "SPOTIFY_SECRET", "SUPABASE_SERVICE_KEY"):
        if not env.get(k): sys.exit(f"Secret {k} belum diisi")
    sk = env["SUPABASE_SERVICE_KEY"]
    H = {"apikey": sk, "Authorization": "Bearer " + sk, "Content-Type": "application/json"}
    basic = base64.b64encode(f"{env['SPOTIFY_ID']}:{env['SPOTIFY_SECRET']}".encode()).decode()
    tok = http("https://accounts.spotify.com/api/token", {"Authorization": "Basic " + basic}, b"grant_type=client_credentials")["access_token"]
    S = {"Authorization": "Bearer " + tok}

    names = [r["nama"] for r in csv.DictReader(open(f"{ROOT}/tools/artis_tanpa_foto_spotify.csv", encoding="utf-8-sig"))]
    lewati = set()
    if os.path.exists(f"{ROOT}/tools/spotify_lewati.txt"):
        lewati = {x.strip() for x in open(f"{ROOT}/tools/spotify_lewati.txt", encoding="utf-8") if x.strip()}
    arts = {}
    for a in http(DB + "artists?select=id,name,artist_links(platform,url,is_primary)&status=eq.aktif&limit=1000", H):
        arts.setdefault(a["name"], []).append(a)
    foto = {p["artist_id"]: p["image_url"] for p in http(DB + "artist_spotify_photo?select=artist_id,image_url&limit=1000", H)}

    hasil, stop = [], ""
    for n, nama in enumerate(names, 1):
        status, ket, sp, img, gen = "gagal", "", "", "", ""
        try:
            if stop: raise RuntimeError("belum diproses: " + stop)
            baris = arts.get(nama, [])
            if len(baris) != 1: raise RuntimeError("nama tidak ada / ganda di tabel artists")
            a = baris[0]
            if nama in lewati: status, ket = "dilewati", "ada di spotify_lewati.txt"
            elif foto.get(a["id"]) and nama not in REFRESH: status, ket = "dilewati", "sudah ada foto"
            else:
                links = sorted((l for l in a["artist_links"] if l["platform"] == "spotify"), key=lambda l: not l["is_primary"])
                if links:  # sudah punya link: pakai ID dari link itu, tidak mencari nama
                    m = re.search(r"/artist/([A-Za-z0-9]+)", links[0]["url"])
                    if not m: raise RuntimeError("link Spotify bukan link artis")
                    art = http("https://api.spotify.com/v1/artists/" + m.group(1), S)
                    sp = links[0]["url"]  # harus sama persis dengan link, agar cron tidak mengosongkan foto
                else:
                    q = urllib.parse.urlencode({"q": nama, "type": "artist", "limit": 10, "market": "ID"})
                    items = [x for x in http("https://api.spotify.com/v1/search?" + q, S)["artists"]["items"] if x]
                    cocok = [x for x in items if kunci(x["name"]) == kunci(nama)]
                    if not cocok:
                        mirip = sorted(((difflib.SequenceMatcher(None, kunci(x["name"]), kunci(nama)).ratio(), x) for x in items), key=lambda t: -t[0])
                        saran = [f'{x["name"]} {x["external_urls"]["spotify"]}' for r, x in mirip if r >= 0.8][:3]
                        raise RuntimeError("tidak ada artis dengan nama persis" + (" | mirip: " + " ; ".join(saran) if saran else ""))
                    if len(cocok) > 1:
                        indo_c = [x for x in cocok if indo(x)]
                        if PILIH and len(indo_c) == 1:
                            cocok = indo_c; ket = "dipilih otomatis (satu-satunya berlabel Indonesia), periksa hasilnya"
                        else:
                            raise RuntimeError("ambigu: " + " ; ".join(x["external_urls"]["spotify"] + " [" + ", ".join((x.get("genres") or [])[:3]) + "]" for x in cocok[:4]))
                    art = cocok[0]; sp = art["external_urls"]["spotify"]
                if not art.get("images"): raise RuntimeError("artis tidak punya foto di Spotify")
                gen = ", ".join((art.get("genres") or [])[:5])
                img = max(art["images"], key=lambda i: (i.get("width") or 0) * (i.get("height") or 0))["url"]
                if not img.startswith("https://i.scdn.co/image/"): raise RuntimeError("host foto tidak dikenal")
                if ISI:
                    row = {"artist_id": a["id"], "spotify_url": sp, "image_url": img, "status": "ok",
                           "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
                    http(DB + "artist_spotify_photo?on_conflict=artist_id", dict(H, Prefer="resolution=merge-duplicates,return=minimal"), json.dumps(row).encode())
                status = "berhasil" if ISI else "cocok"
                time.sleep(0.5)
        except Stop as e: stop = ket = str(e)
        except Exception as e: ket = str(e)
        hasil.append({"nama": nama, "status": status, "keterangan": ket, "spotify_url": sp, "image_url": img, "genre_spotify": gen})
        print(f"[{n}/{len(names)}] {nama}: {status} {ket}", flush=True)

    with open(f"{ROOT}/laporan_foto.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(hasil[0])); w.writeheader(); w.writerows(hasil)
    jml = {s: sum(h["status"] == s for h in hasil) for s in ("berhasil" if ISI else "cocok", "gagal", "dilewati")}
    teks = [("## Hasil isi foto" if ISI else "## Hasil cek (belum ditulis)"), ", ".join(f"{k}: {v}" for k, v in jml.items()), "", "### Gagal"]
    teks += [f"- {h['nama']}: {h['keterangan']}" for h in hasil if h["status"] == "gagal"]
    oto = [h for h in hasil if h["keterangan"].startswith("dipilih otomatis")]
    if oto: teks += ["", "### Dipilih otomatis (periksa)"] + [f"- {h['nama']}: {h['spotify_url']} [{h['genre_spotify']}]" for h in oto]
    print("\n".join(teks))
    if env.get("GITHUB_STEP_SUMMARY"):
        open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8").write("\n".join(teks) + "\n")
    if stop: sys.exit(1)

if __name__ == "__main__":
    try: main()
    except Stop as e: sys.exit(str(e))
