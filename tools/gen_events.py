# Ambil event terbit yang punya line-up dari Supabase -> data/events.json (bahan build.py).
# Jalankan:  python3 tools/gen_events.py   lalu   python3 tools/build.py
# Hanya membaca lewat kunci anon (publik, dijaga RLS): event berstatus published. Kolomnya sengaja dipersempit
# ke yang dipakai halaman artis supaya egress Supabase kecil. Kunci boleh ditimpa lewat SUPABASE_URL / SUPABASE_ANON_KEY.
import os,sys,json,urllib.request,urllib.parse
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..")
URL=os.environ.get("SUPABASE_URL","https://jhqkylnqvhrljpaknjcg.supabase.co").rstrip("/")
KEY=os.environ.get("SUPABASE_ANON_KEY","sb_publishable_WEpourxfk4IKga2XyxKucQ_hkmxuJnY")
COLS="slug,title,title_en,category,venue,event_date,end_date,lineup,price_label,poster_url,ticket_url,created_at,cities(name)"
q=urllib.parse.urlencode({"select":COLS,"status":"eq.published","lineup":"not.is.null","order":"event_date.asc","limit":"2000"},safe="*,().")
req=urllib.request.Request(f"{URL}/rest/v1/events?{q}",headers={"apikey":KEY,"Authorization":"Bearer "+KEY})
try: rows=json.load(urllib.request.urlopen(req,timeout=60))
except Exception as e: sys.exit(f"gagal mengambil event: {e}")
if not rows: sys.exit("Supabase mengembalikan 0 event: data lama dibiarkan (cek RLS atau kunci).")
out=[]
for r in rows:
    r["city"]=(r.pop("cities",None) or {}).get("name")
    out.append(r)
os.makedirs(ROOT+"/data",exist_ok=True)
json.dump(out,open(ROOT+"/data/events.json","w",encoding="utf-8"),ensure_ascii=False,indent=1)
print(len(out),"event ->","data/events.json")

# Profil artis (bio, genre, asal, tautan resmi) -> data/artists.json. Dipakai build.py agar info ini ada di HTML statis
# (terbaca Google tanpa JavaScript). Gagal mengambil tidak menghentikan build: file lama dipertahankan.
try:
    qa=urllib.parse.urlencode({"select":"slug,name,genre,kota_asal,tahun_aktif_mulai,tahun_aktif_selesai,bio_singkat,label,artist_links(platform,url,is_primary)","status":"eq.aktif","limit":"3000"},safe="*,().")
    ra=urllib.request.Request(f"{URL}/rest/v1/artists?{qa}",headers={"apikey":KEY,"Authorization":"Bearer "+KEY})
    arows=json.load(urllib.request.urlopen(ra,timeout=60))
    if arows:
        pf={}
        for r in arows:
            ln=[{"platform":x.get("platform"),"url":x.get("url")} for x in (r.pop("artist_links",None) or []) if str(x.get("url") or "").startswith("https://")]
            d={k:v for k,v in r.items() if k!="slug" and v not in (None,"")}
            if ln: d["links"]=ln
            if d: pf[r["slug"]]=d
        # Foto untuk pratinjau tautan (og:image di Twitter/X, Facebook, WhatsApp; crawler-nya tidak menjalankan JavaScript, jadi harus ada di HTML).
        # Urutan sama dengan halaman artis: foto Spotify (status ok) dulu, lalu foto unggahan utama yang sudah disetujui. RLS anon sudah menyaring status.
        # Dibaca terpisah: gagal di sini hanya berarti tanpa foto, profil di atas tetap diperbarui.
        try:
            import re as _re
            _ok=_re.compile(r"^https://(?:image-cdn-[a-z0-9-]+\.spotifycdn\.com|i\.scdn\.co)/image/[A-Za-z0-9]+$")
            _hdr={"apikey":KEY,"Authorization":"Bearer "+KEY}
            def _get(path): return json.load(urllib.request.urlopen(urllib.request.Request(f"{URL}/rest/v1/{path}",headers=_hdr),timeout=60))
            _act={r["slug"] for r in arows}
            _foto={}
            for r in _get("artist_photos?select=storage_path,is_main,artists(slug)&is_main=eq.true&limit=3000"):
                sl=(r.get("artists") or {}).get("slug"); sp=r.get("storage_path") or ""
                if sl in _act and sp: _foto[sl]=f"{URL}/storage/v1/object/public/artist-photos/"+"/".join(urllib.parse.quote(x,safe="") for x in sp.split("/"))
            for r in _get("artist_spotify_photo?select=image_url,artists(slug)&limit=3000"):
                sl=(r.get("artists") or {}).get("slug"); u=r.get("image_url") or ""
                if sl in _act and _ok.match(u): _foto[sl]=u   # Spotify menimpa unggahan, sama seperti di halaman
            for sl,u in _foto.items(): pf.setdefault(sl,{})["photo"]=u
            # Data Spotify (tools/spotify_isi_data.py): hanya kolom yang benar-benar terisi; kosong = tidak ditampilkan.
            try:
                _sp=0
                for r in _get("artist_spotify_data?select=spotify_id,genres,followers,popularity,fetched_at,artists(slug)&limit=3000"):
                    sl=(r.get("artists") or {}).get("slug")
                    if sl not in _act: continue
                    d={"id":r["spotify_id"],"at":(r.get("fetched_at") or "")[:10]}
                    if r.get("genres"): d["genres"]=r["genres"][:4]
                    if r.get("followers"): d["followers"]=r["followers"]
                    if r.get("popularity"): d["popularity"]=r["popularity"]
                    pf.setdefault(sl,{})["spotify"]=d; _sp+=1
                print(_sp,"artis dengan data Spotify")
            except Exception as e:
                print("peringatan: data Spotify tidak diambil (halaman tanpa blok Spotify):",e)
            print(len(_foto),"foto artis untuk pratinjau tautan")
        except Exception as e:
            print("peringatan: foto artis tidak diambil (pratinjau memakai gambar umum):",e)
        json.dump(pf,open(ROOT+"/data/artists.json","w",encoding="utf-8"),ensure_ascii=False,indent=1)
        print(len(pf),"profil artis ->","data/artists.json")
except Exception as e:
    print("peringatan: profil artis tidak diambil, data lama dipakai:",e)
