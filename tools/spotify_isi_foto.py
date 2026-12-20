#!/usr/bin/env python3
"""Isi foto + link Spotify artis. Daftar artis diambil LANGSUNG dari database (bukan CSV lama).
Env: SPOTIFY_ID, SPOTIFY_SECRET, SUPABASE_SERVICE_KEY (rahasia, jangan di-commit). SUPABASE_URL opsional.

Dua tugas:
  python3 tools/spotify_isi_foto.py [--isi] [--batas N]
      Cari artis aktif yang belum punya foto Spotify. Bila artis sudah punya link Spotify, ID dari link itu yang dipakai (nama tidak dicari ulang).
      Bila belum: cari lewat nama, hanya diterima bila SATU artis Spotify bernama persis sama. Nama kembar/ambigu dan yang tidak ketemu
      hanya dilaporkan (tidak ditebak). Dengan --isi: tulis foto ke artist_spotify_photo DAN link ke artist_links.
  python3 tools/spotify_isi_foto.py --link-dari-foto [--isi]
      Tanpa Spotify API: artis yang fotonya sudah ada tetapi belum punya link Spotify diberi link dari artist_spotify_photo.spotify_url.
Tanpa --isi semuanya hanya CEK (tidak menulis). Hasil: laporan_foto.csv.
Spotify tidak lagi mengirim genre/pengikut/popularitas untuk aplikasi ini, jadi tool ini TIDAK memakai data itu untuk menilai.
Nama di tools/spotify_lewati.txt (satu per baris) dilewati."""
import base64, csv, difflib, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = os.environ.get("SUPABASE_URL", "https://jhqkylnqvhrljpaknjcg.supabase.co").rstrip("/") + "/rest/v1/"
ISI, DARI_FOTO = "--isi" in sys.argv, "--link-dari-foto" in sys.argv
ARTIST_URL = re.compile(r"^https://open\.spotify\.com/artist/[A-Za-z0-9]{22}$")
ID_DARI_URL = re.compile(r"/artist/([A-Za-z0-9]{22})")

def arg(nama, bawaan):
    return int(sys.argv[sys.argv.index(nama) + 1]) if nama in sys.argv else bawaan
BATAS = arg("--batas", 120)

class Stop(Exception): pass

def http(url, headers, data=None, method=None):
    for coba in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers, method=method), timeout=60) as r:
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

def satu(x):  # PostgREST: relasi satu-satu bisa objek atau daftar
    return x[0] if isinstance(x, list) and x else (x if isinstance(x, dict) else None)

def cari_spotify(nama, S):
    for limit in (10, 5):
        q = urllib.parse.urlencode({"q": nama, "type": "artist", "limit": limit, "market": "ID"})
        try: return [x for x in http("https://api.spotify.com/v1/search?" + q, S)["artists"]["items"] if x]
        except RuntimeError as e:
            if "Invalid limit" in str(e) and limit == 10: continue
            raise

def tulis_link(H, artist_id, url):
    http(DB + "artist_links", dict(H, Prefer="return=minimal"), json.dumps({"artist_id": artist_id, "platform": "spotify", "url": url, "is_primary": True}).encode())

def tulis_foto(H, artist_id, sp, img):
    row = {"artist_id": artist_id, "spotify_url": sp, "image_url": img, "status": "ok", "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    http(DB + "artist_spotify_photo?on_conflict=artist_id", dict(H, Prefer="resolution=merge-duplicates,return=minimal"), json.dumps(row).encode())

def ringkas(hasil, judul, env):
    with open(f"{ROOT}/laporan_foto.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["nama", "status", "keterangan", "spotify_url", "image_url"]); w.writeheader(); w.writerows(hasil)
    jml = {}
    for h in hasil: jml[h["status"]] = jml.get(h["status"], 0) + 1
    teks = [judul, ", ".join(f"{k}: {v}" for k, v in sorted(jml.items())) or "tidak ada yang diproses", "", "### Perlu dicek / gagal"]
    teks += [f"- {h['nama']}: {h['keterangan']}" for h in hasil if h["status"] in ("gagal", "ambigu", "tidak-ketemu")][:120]
    print("\n".join(teks))
    if env.get("GITHUB_STEP_SUMMARY"): open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8").write("\n".join(teks) + "\n")

def ambil_artis(H):
    arts = http(DB + "artists?select=id,name,artist_links(platform,url,is_primary),artist_spotify_photo(spotify_url,image_url,status)&status=eq.aktif&order=name&limit=2000", H)
    for a in arts: a["foto"] = satu(a.pop("artist_spotify_photo", None))
    return arts

def spotify_link(a):
    links = sorted((l for l in a["artist_links"] if l["platform"] == "spotify"), key=lambda l: not l["is_primary"])
    return links[0]["url"] if links else None

def tugas_link_dari_foto(H, env):
    hasil = []
    for a in ambil_artis(H):
        f = a["foto"]
        if not f or f.get("status") != "ok" or spotify_link(a): continue
        url = f.get("spotify_url") or ""
        h = {"nama": a["name"], "status": "", "keterangan": "", "spotify_url": url, "image_url": ""}
        if not ARTIST_URL.match(url): h["status"], h["keterangan"] = "gagal", "spotify_url di tabel foto bukan link artis"
        else:
            try:
                if ISI: tulis_link(H, a["id"], url)
                h["status"] = "berhasil" if ISI else "cocok"
            except Exception as e: h["status"], h["keterangan"] = "gagal", str(e)[:160]
        hasil.append(h); print(f"{a['name']}: {h['status']} {h['keterangan']}", flush=True)
    ringkas(hasil, "## Link Spotify dari data foto" + ("" if ISI else " (CEK, belum ditulis)"), env)

def tugas_cari_foto(H, env):
    basic = base64.b64encode(f"{env['SPOTIFY_ID']}:{env['SPOTIFY_SECRET']}".encode()).decode()
    tok = http("https://accounts.spotify.com/api/token", {"Authorization": "Basic " + basic}, b"grant_type=client_credentials")["access_token"]
    S = {"Authorization": "Bearer " + tok}
    lewati = set()
    if os.path.exists(f"{ROOT}/tools/spotify_lewati.txt"):
        lewati = {x.strip() for x in open(f"{ROOT}/tools/spotify_lewati.txt", encoding="utf-8") if x.strip()}
    antre = [a for a in ambil_artis(H) if not (a["foto"] and a["foto"].get("status") == "ok") and a["name"] not in lewati][:BATAS]
    print(f"{len(antre)} artis tanpa foto Spotify diproses (maks {BATAS})")
    hasil, stop = [], ""
    for n, a in enumerate(antre, 1):
        nama = a["name"]; h = {"nama": nama, "status": "gagal", "keterangan": "", "spotify_url": "", "image_url": ""}
        try:
            if stop: raise RuntimeError("belum diproses: " + stop)
            ada_link = spotify_link(a)
            if ada_link:  # pakai ID dari link yang sudah ada
                m = ID_DARI_URL.search(ada_link)
                if not m: raise RuntimeError("link Spotify bukan link artis")
                art = http("https://api.spotify.com/v1/artists/" + m.group(1), S); sp = ada_link
            else:
                items = cari_spotify(nama, S)
                cocok = [x for x in items if kunci(x["name"]) == kunci(nama)]
                if not cocok:
                    mirip = sorted(((difflib.SequenceMatcher(None, kunci(x["name"]), kunci(nama)).ratio(), x) for x in items), key=lambda t: -t[0])
                    saran = [f'{x["name"]} {x["external_urls"]["spotify"]}' for r, x in mirip if r >= 0.8][:3]
                    h["status"] = "tidak-ketemu"; raise RuntimeError("tidak ada artis dengan nama persis" + (" | mirip: " + " ; ".join(saran) if saran else ""))
                if len(cocok) > 1:
                    h["status"] = "ambigu"; raise RuntimeError("nama sama dipakai beberapa artis: " + " ; ".join(x["external_urls"]["spotify"] for x in cocok[:4]) + " (pilih manual, lalu isi link di profil)")
                art = cocok[0]; sp = art["external_urls"]["spotify"]
            if not ARTIST_URL.match(sp): raise RuntimeError("link bukan link artis")
            if not art.get("images"): raise RuntimeError("artis tidak punya foto di Spotify")
            img = max(art["images"], key=lambda i: (i.get("width") or 0) * (i.get("height") or 0))["url"]
            if not img.startswith("https://i.scdn.co/image/"): raise RuntimeError("host foto tidak dikenal")
            h.update(spotify_url=sp, image_url=img)
            if ISI:
                if not ada_link: tulis_link(H, a["id"], sp)   # link dulu; kalau gagal, foto tidak ditulis
                tulis_foto(H, a["id"], sp, img)
            h["status"] = "berhasil" if ISI else "cocok"; time.sleep(0.5)
        except Stop as e: stop = h["keterangan"] = str(e); h["status"] = "gagal"
        except Exception as e:
            h["keterangan"] = str(e)
            if h["status"] == "gagal" and str(e).startswith("belum diproses"): pass
        hasil.append(h); print(f"[{n}/{len(antre)}] {nama}: {h['status']} {h['keterangan']}", flush=True)
    ringkas(hasil, "## Hasil isi foto + link" if ISI else "## Hasil cek (belum ditulis)", env)
    if stop: sys.exit(1)

def main():
    env = os.environ
    perlu = ("SUPABASE_SERVICE_KEY",) if DARI_FOTO else ("SPOTIFY_ID", "SPOTIFY_SECRET", "SUPABASE_SERVICE_KEY")
    for k in perlu:
        if not env.get(k): sys.exit(f"Secret {k} belum diisi")
    sk = env["SUPABASE_SERVICE_KEY"]
    H = {"apikey": sk, "Authorization": "Bearer " + sk, "Content-Type": "application/json"}
    (tugas_link_dari_foto if DARI_FOTO else tugas_cari_foto)(H, env)

if __name__ == "__main__":
    try: main()
    except Stop as e: sys.exit(str(e))
