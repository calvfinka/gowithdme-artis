#!/usr/bin/env python3
"""Isi artist_spotify_data (genre, pengikut, popularitas, lagu teratas, album) dari Spotify Web API.

Aturan keakuratan:
- Artis dicari lewat ID Spotify dari artist_links (platform spotify) atau artist_spotify_photo.spotify_url. Tidak mencari lewat nama,
  jadi nama kembar (mis. Aldi Taher) tidak tertukar. Artis tanpa link Spotify dilewati (usulan link: spotify-usulan.yml).
- Kolom yang tidak dikirim Spotify disimpan KOSONG, bukan ditebak. Halaman hanya menampilkan yang terisi.
- artists.genre hanya diisi bila masih kosong dan Spotify punya genre; yang sudah diisi manusia tidak ditimpa (--genre).
- Endpoint yang ditolak Spotify (403/404) tidak menghentikan proses: baris disimpan berstatus 'sebagian' dengan keterangan.

Env: SPOTIFY_ID, SPOTIFY_SECRET, SUPABASE_SERVICE_KEY (rahasia, jangan di-commit). SUPABASE_URL opsional.
Pakai: python3 tools/spotify_isi_data.py                  -> cek saja, tidak menulis
       python3 tools/spotify_isi_data.py --isi            -> tulis ke artist_spotify_data
       python3 tools/spotify_isi_data.py --isi --genre    -> sekaligus isi artists.genre yang masih kosong
       --batas N     proses paling banyak N artis (default 150, terlama diperbarui dulu)
       --umur HARI   lewati yang diperbarui kurang dari HARI hari lalu (default 7)"""
import base64, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

DB = os.environ.get("SUPABASE_URL", "https://jhqkylnqvhrljpaknjcg.supabase.co").rstrip("/") + "/rest/v1/"
ISI, GENRE = "--isi" in sys.argv, "--genre" in sys.argv
ID_RE = re.compile(r"open\.spotify\.com/(?:intl-[a-z]+/)?artist/([A-Za-z0-9]{22})")

def arg(nama, bawaan):
    return int(sys.argv[sys.argv.index(nama) + 1]) if nama in sys.argv else bawaan

BATAS, UMUR = arg("--batas", 150), arg("--umur", 7)

class Stop(Exception): pass

def http(url, headers, data=None, method=None):
    for coba in range(5):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
                return json.loads(body) if body else None
        except urllib.error.HTTPError as e:
            if e.code == 429:
                tunggu = int(e.headers.get("Retry-After") or 5)
                if tunggu > 120: raise Stop(f"kuota Spotify habis, coba lagi {tunggu // 60} menit lagi")
                time.sleep(tunggu + 1); continue
            if e.code >= 500: time.sleep(2 ** coba); continue
            pesan = f"HTTP {e.code}: {e.read().decode(errors='replace')[:160]}"
            if e.code == 401: raise Stop(pesan)
            raise RuntimeError(pesan)
    raise RuntimeError("gagal setelah 5 percobaan")

def spotify_id(url):
    m = ID_RE.search(url or "")
    return m.group(1) if m else None

def lagu(t):
    return {"id": t["id"], "nama": t["name"], "url": (t.get("external_urls") or {}).get("spotify", ""),
            "album": (t.get("album") or {}).get("name", ""), "tahun": ((t.get("album") or {}).get("release_date") or "")[:4]}

def album(a):
    return {"id": a["id"], "nama": a["name"], "jenis": a.get("album_type", ""), "tahun": (a.get("release_date") or "")[:4],
            "url": (a.get("external_urls") or {}).get("spotify", "")}

def main():
    env = os.environ
    for k in ("SPOTIFY_ID", "SPOTIFY_SECRET", "SUPABASE_SERVICE_KEY"):
        if not env.get(k): sys.exit(f"Secret {k} belum diisi")
    sk = env["SUPABASE_SERVICE_KEY"]
    H = {"apikey": sk, "Authorization": "Bearer " + sk, "Content-Type": "application/json"}
    basic = base64.b64encode(f"{env['SPOTIFY_ID']}:{env['SPOTIFY_SECRET']}".encode()).decode()
    tok = http("https://accounts.spotify.com/api/token", {"Authorization": "Basic " + basic}, b"grant_type=client_credentials")["access_token"]
    S = {"Authorization": "Bearer " + tok}

    arts = http(DB + "artists?select=id,name,genre,artist_links(platform,url,is_primary),artist_spotify_photo(spotify_url)&status=eq.aktif&limit=2000", H)
    lama = {r["artist_id"]: r for r in http(DB + "artist_spotify_data?select=artist_id,spotify_id,fetched_at&limit=3000", H)}
    sekarang = time.time()

    antre = []
    for a in arts:
        links = sorted((l for l in a["artist_links"] if l["platform"] == "spotify"), key=lambda l: not l["is_primary"])
        sid = next((spotify_id(l["url"]) for l in links if spotify_id(l["url"])), None)
        if not sid:  # cadangan: tautan yang tersimpan di tabel foto
            foto = a.get("artist_spotify_photo")
            foto = foto if isinstance(foto, list) else ([foto] if foto else [])
            sid = next((spotify_id(f.get("spotify_url")) for f in foto if spotify_id(f.get("spotify_url"))), None)
        if not sid: continue
        r = lama.get(a["id"])
        if r and r["spotify_id"] == sid:
            umur = (sekarang - time.mktime(time.strptime(r["fetched_at"][:19], "%Y-%m-%dT%H:%M:%S"))) / 86400
            if umur < UMUR: continue
        antre.append((r["fetched_at"] if r else "", a, sid))
    antre.sort(key=lambda t: t[0])
    antre = antre[:BATAS]
    print(f"{len(antre)} artis diproses (ID Spotify diambil dari link, bukan dari nama)")

    jml = {"ok": 0, "sebagian": 0, "gagal": 0}; catatan = []; stop = ""
    for n, (_, a, sid) in enumerate(antre, 1):
        nama, ket, st = a["name"], [], "ok"
        row = {"artist_id": a["id"], "spotify_id": sid, "genres": [], "followers": None, "popularity": None,
               "top_tracks": [], "albums": [], "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        try:
            if stop: raise RuntimeError("belum diproses: " + stop)
            art = http("https://api.spotify.com/v1/artists/" + sid, S)
            row["spotify_name"] = art.get("name")
            row["genres"] = [g for g in (art.get("genres") or []) if g][:8]
            row["followers"] = (art.get("followers") or {}).get("total")
            row["popularity"] = art.get("popularity")
            for kolom in ("genres", "followers", "popularity"):
                if row[kolom] in (None, []): ket.append(f"{kolom} kosong dari Spotify")
            try:
                tt = http(f"https://api.spotify.com/v1/artists/{sid}/top-tracks?market=ID", S)
                row["top_tracks"] = [lagu(t) for t in (tt or {}).get("tracks", [])][:5]
            except RuntimeError as e: ket.append("lagu teratas ditolak: " + str(e)[:60])
            try:
                al = http(f"https://api.spotify.com/v1/artists/{sid}/albums?include_groups=album,single&market=ID&limit=20", S)
                row["albums"] = [album(x) for x in (al or {}).get("items", [])][:12]
            except RuntimeError as e: ket.append("album ditolak: " + str(e)[:60])
            if row["followers"] is None: st = "sebagian"
            time.sleep(0.4)
        except Stop as e: stop = str(e); st = "gagal"; ket.append(stop)
        except Exception as e: st = "gagal"; ket.append(str(e)[:120])
        row["status"], row["keterangan"] = st, "; ".join(ket)[:300] or None
        jml[st] += 1
        if st != "gagal" and ISI:
            http(DB + "artist_spotify_data?on_conflict=artist_id", dict(H, Prefer="resolution=merge-duplicates,return=minimal"), json.dumps(row).encode())
            if GENRE and row["genres"] and not (a.get("genre") or "").strip():
                g = ", ".join(row["genres"][:4])
                http(DB + "artists?id=eq." + a["id"] + "&or=(genre.is.null,genre.eq.)", dict(H, Prefer="return=minimal"), json.dumps({"genre": g}).encode(), "PATCH")
                catatan.append(f"genre diisi: {nama} -> {g}")
        if st != "ok": catatan.append(f"{nama} [{st}]: {row['keterangan']}")
        print(f"[{n}/{len(antre)}] {nama}: {st} {row['keterangan'] or ''}", flush=True)

    teks = ["## Hasil isi data Spotify" if ISI else "## Hasil cek Spotify (belum ditulis)", ", ".join(f"{k}: {v}" for k, v in jml.items())]
    if catatan: teks += ["", "### Catatan"] + [f"- {c}" for c in catatan[:80]]
    print("\n".join(teks))
    if env.get("GITHUB_STEP_SUMMARY"): open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8").write("\n".join(teks) + "\n")
    if stop: sys.exit(1)

if __name__ == "__main__":
    try: main()
    except Stop as e: sys.exit(str(e))
