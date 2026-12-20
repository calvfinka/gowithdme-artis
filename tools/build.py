# Bangun situs Direktori Artis (artis.gowithdme.com): data/events.json -> id/<artis>.html, en/<artis>.html,
# indeks id/ dan en/, pengalih bahasa di akar, 404.html, sitemap.xml, robots.txt.
# Dipindah dari tools/build.py repo utama (gowithdme). Jalankan:  python3 tools/gen_events.py && python3 tools/build.py
#
# PENTING: logika nama -> slug di bawah (split_lineup, _akey, _aslug, dan perulangan ARTISTS) HARUS sama persis dengan
# yang ada di tools/build.py repo utama, karena halaman event di repo utama menaut ke artis.gowithdme.com/<bahasa>/<slug>.
# Ubah di salah satu repo, ubah juga di repo satunya.
import os,re,json,time,html as _h
from datetime import date as _date, datetime as _dtm, timezone as _tzm, timedelta as _tdm
import unicodedata as _ud
import urllib.parse as _up
# Kode Google AdSense (pub-8926061392028986). Auto ads diatur dari akun AdSense. Hapus isi konstanta ini ("") untuk mematikan di seluruh situs.
ADSENSE='<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8926061392028986" crossorigin="anonymous"></script>'
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..")
# Alamat situs ini (canonical, hreflang, sitemap) dan situs utama (halaman event, poster, gambar pratinjau).
# Untuk uji lokal:  GWM_SITE=http://localhost:8000 python3 tools/build.py
BASE=os.environ.get("GWM_SITE","https://artis.gowithdme.com").rstrip("/")
MAIN=os.environ.get("GWM_MAIN","https://gowithdme.com").rstrip("/")
VER=os.environ.get("GWM_VER") or time.strftime("%Y%m%d%H%M")  # GWM_VER tetap -> build ulang tidak mengubah file (dipakai workflow)
LANGS=["id","en"]
# tanggal "hari ini" menurut WIB (UTC+7); build di server UTC tidak boleh salah hari antara 00:00-07:00 WIB
_NOW=os.environ.get("GWM_TODAY") or (_dtm.now(_tzm.utc)+_tdm(hours=7)).date().isoformat()
EV=[]
PROF={}   # slug -> profil dari Supabase (data/artists.json, diisi gen_events.py); kosong bila belum ada
if os.path.exists(ROOT+"/data/artists.json"):
    try: PROF=json.load(open(ROOT+"/data/artists.json",encoding="utf-8"))
    except Exception: PROF={}
if os.path.exists(ROOT+"/data/events.json"):
    EV=[e for e in json.load(open(ROOT+"/data/events.json",encoding="utf-8")) if e.get("slug") and e.get("title") and e.get("event_date")]
CAT={"id":{"konser":"Konser","pameran":"Pameran","naikgunung":"Naik Gunung","festival":"Festival","komedi":"Komedi","seminar":"Seminar & Konferensi","meetup":"Meetup","lainnya":"Lainnya"},"en":{"konser":"Concert","pameran":"Exhibition","naikgunung":"Hiking","festival":"Festival","komedi":"Comedy","seminar":"Seminars & Conferences","meetup":"Meetup","lainnya":"Other"}}
TX={"id":{"note":"Cek ulang jadwal dan harga di kanal resmi penyelenggara sebelum membeli tiket."},
    "en":{"note":"Please re-check schedule and price on the organizer's official channel before buying tickets."}}
MON={"id":["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"],"en":["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]}
def fdate(l,d):
    y,m,dd=map(int,d[:10].split("-")); return f"{dd} {MON[l][m-1]} {y}"
def esc(x): return _h.escape(str(x),quote=True)
def ldj(o): return '<script type="application/ld+json">'+json.dumps(o,ensure_ascii=False).replace("</","<\\/")+'</script>'

TX["id"].update({"lineup_h":"Pengisi acara","a_title":"{a}: Jadwal Konser & Tiket","a_desc":"Jadwal konser dan festival {a}: {n} event di GoWithDME. {nx}","a_next":"Event terdekat: {t} pada {d}.","a_none":"Belum ada jadwal mendatang.","a_up":"Jadwal mendatang","a_past":"Event sebelumnya","a_qwhen":"Kapan {a} konser?","a_qnone":"Belum ada jadwal {a} yang akan datang di GoWithDME. Halaman ini diperbarui saat ada event baru.","a_all":"Semua artis","a_index_t":"Daftar Artis & Pengisi Acara","a_index_d":"Daftar artis dan pengisi acara konser dan festival di Indonesia beserta jadwalnya.","a_count":"{n} event","a_ended":"selesai"})
TX["en"].update({"lineup_h":"Line-up","a_title":"{a}: Concert Dates & Tickets","a_desc":"Concert and festival dates for {a}: {n} events on GoWithDME. {nx}","a_next":"Next show: {t} on {d}.","a_none":"No upcoming dates yet.","a_up":"Upcoming shows","a_past":"Past events","a_qwhen":"When is {a} playing next?","a_qnone":"There are no upcoming {a} dates on GoWithDME yet. This page is updated when new events are added.","a_all":"All artists","a_index_t":"Artists & Performers","a_index_d":"Artists and performers at concerts and festivals in Indonesia, with their dates.","a_count":"{n} events","a_ended":"ended"})
_PLACE=re.compile(r"menyusul|segera|soon|tba|tbc|tbd|lainnya|and more|to be announced|pengumuman|line-?up|musisi|guest star|masih banyak|^day\s*\d|^kategori\s|\b(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|january|february|march|june|july|august|october|december)\s+20\d\d",re.I)
def _akey(n): return re.sub(r"[^0-9a-z]+","",_ud.normalize("NFKD",n).encode("ascii","ignore").decode().lower() or n.lower()) or re.sub(r"\W+","",n.casefold())
def _aslug(n):
    a=_ud.normalize("NFKD",n).encode("ascii","ignore").decode().lower()
    return re.sub(r"[^0-9a-z]+","-",a).strip("-")
def rapikan_lineup(txt):
    # Sebagian baris tersimpan sebagai literal array Postgres {A,"B C"} (sama dengan js/lineup-core.js di repo utama); [1] / [1, 2] = sisa catatan kaki.
    s=(txt or "").strip()
    if len(s)>1 and s[0]=="{" and s[-1]=="}":
        xs=[""]; q=False; it=iter(s[1:-1])
        for c in it:
            if q and c=="\\": xs[-1]+=next(it,c)
            elif c=='"': q=not q
            elif c=="," and not q: xs.append("")
            else: xs[-1]+=c
        s=", ".join(x for x in (" ".join(v.split()) for v in xs) if x and x.upper()!="NULL")
    return re.sub(r"[ \t]*\[[ \t]*\d+(?:[ \t]*[,;][ \t]*\d+)*[ \t]*\]","",s)
def _kupas(x,buang):
    # buang tanda baca di tepi, KECUALI satu titik di depan huruf yang memang bagian nama (mis. .Feast)
    y=x.strip(buang); i=x.find(y)
    if y[:1].isalpha() and i>0 and x[i-1]=="." and (i==1 or x[i-2] in " \t\"'“”‘’"): y="."+y
    return y
def split_lineup(txt):
    txt=rapikan_lineup(txt)
    t=re.sub(r"\.\s*Day\s*\d+\s*\([^)]*\):\s*",", ",txt); t=re.sub(r"^\s*Day\s*\d+\s*\([^)]*\):\s*","",t)
    t=re.sub(r"\.\s+Dan masih.*$","",t,flags=re.I)
    out=[]
    for x in re.split(r"[,;\n•]",t):
        x=_kupas(re.sub(r"\([^)]*\)","",x)," .\t\"'“”‘’"); x=re.sub(r"^Day\s*\d+\s*:\s*","",x,flags=re.I); x=_kupas(re.sub(r"^(dan|and)\s+","",x,flags=re.I)," .\"'")
        if re.fullmatch(r"day\s*\d+",x,re.I): continue
        if len(x)<2 or len(x)>60 or _PLACE.search(x): continue
        out.append(x)
    return out
ARTISTS={}   # key -> {"names":Counter,"events":[e..],"slug":...}
import collections as _col
for _e in EV:
    if _e.get("lineup"): _e["lineup"]=rapikan_lineup(_e["lineup"])   # tampilan, FAQ, dan JSON-LD ikut bersih
    seen=set()
    for _n in split_lineup(_e.get("lineup") or ""):
        k=_akey(_n)
        if not k or k in seen: continue
        seen.add(k); a=ARTISTS.setdefault(k,{"names":_col.Counter(),"events":[]}); a["names"][_n]+=1; a["events"].append(_e)
_used=set()
for k,a in sorted(ARTISTS.items()):
    # nama tampilan = ejaan paling sering dipakai; seri: yang bukan huruf besar semua
    a["name"]=sorted(a["names"].items(),key=lambda kv:(-kv[1],kv[0].isupper(),kv[0]))[0][0]
    sl=_aslug(a["name"]) or k; base=sl; i=2
    while sl in _used: sl=f"{base}-{i}"; i+=1
    _used.add(sl); a["slug"]=sl
# ---- halaman artis: status event dihitung dari tanggal hari ini (WIB), bukan tanggal mesin build; JS (src/artist-page.js) menghitung ulang saat dibuka ----
TX["id"].update({"a_live":"Sedang berlangsung","a_today":"Hari ini","a_tmrw":"Besok","a_in":"H-{n}","a_nosched":"Belum ada jadwal","a_role":"Artis & pengisi acara","a_stat_total":"Total event","a_stat_up":"Mendatang","a_stat_city":"Kota","a_nx":"Penampilan berikutnya","a_ticket":"Tiket & info resmi","a_detail":"Lihat detail","a_pastn":"Event sebelumnya","a_with_h":"Sering satu line-up dengan","a_with_n":"{n}× bersama","a_faq_h":"Pertanyaan umum","a_upd":"Data diperbarui {d} (WIB)","a_lang":"English","a_home":"Beranda","a_f_where":"Di mana {a} akan tampil?","a_f_where_a":"{a} dijadwalkan tampil di {c}.","a_f_price":"Berapa harga tiket untuk menonton {a}?","a_f_price_a":"Untuk {t}: {p}.","a_f_count":"Berapa kali {a} tampil di GoWithDME?","a_f_count_a":"{a} tercatat di {n} event: {u} mendatang dan {p} sudah selesai.","a_f_with":"Siapa saja yang satu line-up dengan {a}?","a_f_with_a":"Nama yang paling sering tampil di event yang sama: {x}.","a_f_live_a":"{t} sedang berlangsung sampai {d}.","a_nx_range":"{a} – {b}","a_all_ev":"Lihat Semua ({n})","a_less_ev":"Sembunyikan"})
TX["en"].update({"a_live":"Happening now","a_today":"Today","a_tmrw":"Tomorrow","a_in":"In {n} days","a_nosched":"No dates yet","a_role":"Artist & performer","a_stat_total":"Total events","a_stat_up":"Upcoming","a_stat_city":"Cities","a_nx":"Next show","a_ticket":"Tickets & official info","a_detail":"View details","a_pastn":"Past events","a_with_h":"Often on the same bill as","a_with_n":"{n}× together","a_faq_h":"FAQ","a_upd":"Data updated {d} (WIB)","a_lang":"Bahasa Indonesia","a_home":"Home","a_f_where":"Where is {a} playing?","a_f_where_a":"{a} is scheduled to play in {c}.","a_f_price":"How much are tickets to see {a}?","a_f_price_a":"For {t}: {p}.","a_f_count":"How many shows does {a} have on GoWithDME?","a_f_count_a":"{a} appears in {n} events: {u} upcoming and {p} already finished.","a_f_with":"Who plays on the same bill as {a}?","a_f_with_a":"Names that most often share a line-up: {x}.","a_f_live_a":"{t} is happening now through {d}.","a_nx_range":"{a} – {b}","a_all_ev":"View all ({n})","a_less_ev":"Show less"})
TX["id"].update({"a_share":"Bagikan","a_copied":"Tautan disalin"})
TX["en"].update({"a_share":"Share","a_copied":"Link copied"})
_NOSCHED=re.compile(r"menyusul|segera|soon|tba|tbc|tbd|info",re.I)
def _aend(x): return max((x.get("end_date") or x["event_date"])[:10],x["event_date"][:10])
def _ast(x,today=None):
    today=today or _NOW; s=x["event_date"][:10]; e=_aend(x)
    return "ended" if e<today else ("live" if s<=today else "up")
def _alabel(l,st,x):
    t=TX[l]
    if st=="ended": return t["a_ended"]
    if st=="live": return t["a_live"]
    n=(_date.fromisoformat(x["event_date"][:10])-_date.fromisoformat(_NOW)).days
    return t["a_today"] if n<=0 else (t["a_tmrw"] if n==1 else t["a_in"].format(n=n))
def _ainitials(nm):
    w=[x for x in re.split(r"[\s\-_.]+",nm) if re.search(r"[0-9A-Za-zÀ-￿]",x)]
    w=[re.sub(r"^[^0-9A-Za-zÀ-￿]+","",x) for x in w]
    s="".join(x[0] for x in w[:2]) if len(w)>1 else (w[0][:2] if w else "?")
    return s.upper()
def _avatar(slug,name):
    # inisial + foto artis (data/artists.json) menimpanya; foto gagal dimuat -> inisial tetap tampil
    ph=(PROF.get(slug) or {}).get("photo") or ""
    img=f'<img src="{esc(ph)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">' if ph.startswith("https://") else ""
    return esc(_ainitials(name))+img
def _atitle(l,x): return x.get("title_en") if l=="en" and x.get("title_en") else x["title"]
def _awhere(x):
    v=(x.get("venue") or "").strip(); c=(x.get("city") or "").strip()
    return ", ".join(p for p in (v,c) if p and not (p==c and v.lower().endswith(c.lower()))) 
def _aposter(x):
    pu=x.get("poster_url") or ""
    if not pu: return ""
    if re.match(r"https?://",pu): return pu
    return MAIN+"/"+pu.lstrip("/")  # poster lokal ada di repo utama (assets/posters/...)
def _aprice(x):
    p=(x.get("price_label") or "").strip()
    return "" if (not p or _NOSCHED.search(p)) else p
def _arange(l,x):
    sd=x["event_date"][:10]; ed=_aend(x)
    return fdate(l,sd)+((" – "+fdate(l,ed)) if ed!=sd else "")
# ---- data terstruktur Event: description, performer, offers terisi otomatis dari data event ----
_RP=re.compile(r"(?:Rp\.?\s*)(\d[\d.,]*)\s*(k|rb|ribu)?|(?:mulai(?:\s+dari)?)\s+(\d[\d.,]*)\s*(k|rb|ribu)?",re.I)
def _parse_prices(label):
    """'Mulai Rp100.000', 'Rp600.000 – Rp1.250.000', 'Rp1500K', 'Rp. 170,000' -> daftar angka rupiah. 'Gratis' -> [0]. Tidak jelas -> []."""
    p=(label or "").strip()
    if not p: return []
    out=[]
    for m in _RP.finditer(p):
        raw=m.group(1) or m.group(3); suf=(m.group(2) or m.group(4) or "").lower()
        n=int(re.sub(r"\D","",raw) or 0)
        if suf: n*=1000
        if n>=1000: out.append(n)
    if not out and re.match(r"\s*gratis",p,re.I): return [0]
    return out
def _aoffers(l,x,ended):
    pr=_parse_prices(x.get("price_label"))
    tu=x.get("ticket_url") or ""
    url=tu if re.match(r"https?://",tu) else f"{MAIN}/{l}/e/{x['slug']}"
    if not pr and not tu: return None
    o={"@type":"Offer","url":url,"priceCurrency":"IDR"}
    if not ended: o["availability"]="https://schema.org/InStock"
    if pr:
        lo,hi=min(pr),max(pr)
        if lo==hi: o["price"]=str(lo)
        else: o={"@type":"AggregateOffer","url":url,"priceCurrency":"IDR","lowPrice":str(lo),"highPrice":str(hi),**({"availability":o["availability"]} if "availability" in o else {})}
    return o
_DESC={"id":("{t} berlangsung di {w}, {r}.","Line-up: {p}.","Harga tiket: {h}."),"en":("{t} takes place at {w}, {r}.","Line-up: {p}.","Ticket price: {h}.")}
def _adesc(l,x,perf):
    d=_DESC[l]; w=_awhere(x) or "Indonesia"
    out=[d[0].format(t=_atitle(l,x),w=w,r=_arange(l,x))]
    if perf: out.append(d[1].format(p=", ".join(perf[:8])))
    h=_aprice(x)
    if h: out.append(d[2].format(h=h))
    return " ".join(out)
def _aperformers(x,aname):
    names=split_lineup(x.get("lineup") or "")[:12]
    if aname and _akey(aname) not in {_akey(n) for n in names}: names=[aname]+names
    return names
def _aevent_ld(l,x,aname=None):
    sd=x["event_date"][:10]; ed=_aend(x)
    perf=_aperformers(x,aname)
    o={"@type":"Event","name":_atitle(l,x),"description":_adesc(l,x,perf),"startDate":sd,"endDate":ed,"url":f"{MAIN}/{l}/e/{x['slug']}",
       "eventStatus":"https://schema.org/EventScheduled","eventAttendanceMode":"https://schema.org/OfflineEventAttendanceMode",
       "location":{"@type":"Place","name":x.get("venue") or x.get("city") or "Indonesia","address":{"@type":"PostalAddress","addressLocality":x.get("city") or "","addressCountry":"ID"}}}
    if perf: o["performer"]=[{"@type":"PerformingGroup","name":n} for n in perf]
    of=_aoffers(l,x,_ast(x)=="ended")
    if of: o["offers"]=of
    pu=x.get("poster_url") or ""
    if pu: o["image"]=[pu if re.match(r"https?://",pu) else MAIN+"/"+pu.lstrip("/")]
    return o
def _acompanions(a,limit=8):
    me=_akey(a["name"]); c=_col.Counter(); seen={}
    for x in a["events"]:
        for n in split_lineup(x.get("lineup") or ""):
            k=_akey(n)
            if k and k!=me and k in ARTISTS: c[k]+=1
    return [(ARTISTS[k],n) for k,n in sorted(c.items(),key=lambda kv:(-kv[1],ARTISTS[kv[0]]["name"].lower()))[:limit]]
SHARE_BTN='<button type="button" class="bt shr" id="share" data-copied="{c}" hidden><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg>{l}</button>'
def artist_page(l,a):
    o="en" if l=="id" else "id"; t=TX[l]; nm=a["name"]; u=f"{BASE}/{l}/{a['slug']}"
    evs=a["events"]
    cur=sorted([x for x in evs if _ast(x)!="ended"],key=lambda x:x["event_date"])
    pa=sorted([x for x in evs if _ast(x)=="ended"],key=lambda x:(_aend(x),x["event_date"]),reverse=True)
    nxe=cur[0] if cur else None
    nx=t["a_next"].format(t=_atitle(l,nxe),d=fdate(l,nxe["event_date"])) if nxe else t["a_none"]
    title=t["a_title"].format(a=nm); desc=t["a_desc"].format(a=nm,n=len(evs),nx=nx)
    cities=_col.Counter((x.get("city") or "").strip() for x in evs if (x.get("city") or "").strip())
    cats=[]
    for x in evs:
        c=CAT[l].get(x.get("category"),"")
        if c and c not in cats: cats.append(c)
    comp=_acompanions(a)
    # ---- kartu event: minimalis, hanya Tanggal - Nama Event - Kota. Seluruh kartu menaut ke halaman event di situs utama. ----
    CAPN=3   # jumlah kartu yang tampil; sisanya di balik tombol "Lihat Semua" (diatur JS; tanpa JS semua tetap terlihat)
    def card(x,idx=0):
        st=_ast(x); tt=_atitle(l,x); sd=x["event_date"][:10]; ed=_aend(x); city=(x.get("city") or "").strip()
        d1=int(sd[8:10]); mo=MON[l][int(sd[5:7])-1]
        big=f"{d1}–{int(ed[8:10])}" if (ed!=sd and ed[:7]==sd[:7]) else str(d1)   # beberapa hari dalam bulan yang sama: "12–14"
        pin=f'<span class="ct"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>{esc(city)}</span>' if city else ""
        oth=[n for n in split_lineup(x.get("lineup") or "") if _akey(n)!=_akey(nm)]; pr=_aprice(x) if st!="ended" else ""; bits=[]
        if oth: bits.append("<span>"+esc(t["a_bill"].format(x=", ".join(oth[:2])+(f" +{len(oth)-2}" if len(oth)>2 else "")))+"</span>")
        if pr: bits.append(f"<span><b>{esc(pr)}</b></span>")
        sub=f'<span class="sb">{"".join(bits)}</span>' if bits else ""
        return (f'<li class="ev" data-s="{sd}" data-e="{ed}" data-t="{esc(tt)}" data-fd="{esc(fdate(l,sd))}" data-st="{st}"{" data-x" if idx>=CAPN else ""}>'
            f'<a class="evc" href="{MAIN}/{l}/e/{esc(x["slug"])}"><time class="dt" datetime="{sd}" title="{esc(_arange(l,x))}"><b>{big}</b><i>{mo} {sd[:4]}</i></time>'
            f'<span class="bo"><strong class="ttl">{esc(tt)}</strong>{pin}{sub}</span></a></li>')
    def cards(xs): return "".join(card(x,i) for i,x in enumerate(xs))
    # kedua daftar selalu ada di HTML (JS memindahkan kartu di antaranya); yang kosong disembunyikan
    all_btn=lambda i,n: f'<button type="button" class="bt evall" id="{i}" aria-expanded="false" hidden>{esc(t["a_all_ev"].format(n=n))}</button>'
    cta=(f'<a class="cta" href="{MAIN}/{l}/event?e={esc(nxe["slug"])}&amp;teman=1"><span>{esc(t["a_cta_teman"].format(a=nm))}</span>'
         '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>') if (cur and nxe) else ""
    ic=lambda d: f'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{d}</svg>'
    I_CAL=ic('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'); I_PIN=ic('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'); I_TAG=ic('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>')
    nxh=""
    if nxe:
        det=f"{MAIN}/{l}/e/{esc(nxe['slug'])}"; tu=nxe.get("ticket_url") or ""; po=_aposter(nxe); wh=_awhere(nxe); pr=_aprice(nxe); st0=_ast(nxe)
        li="".join(f"<li>{i}<span>{v}</span></li>" for i,v in ((I_CAL,f"<b>{esc(_arange(l,nxe))}</b>"),(I_PIN,esc(wh) if wh else ""),(I_TAG,esc(pr) if pr else "")) if v)
        tk=f'<a class="bt pri" href="{esc(tu)}" target="_blank" rel="noopener nofollow">{esc(t["a_ticket"])}</a>' if re.match(r"https?://",tu) else ""
        calb=(f'<button type="button" class="bt" id="cal" hidden data-id="{esc(nxe["slug"])}" data-t="{esc(_atitle(l,nxe))}" data-s="{nxe["event_date"][:10]}" data-e="{_aend(nxe)}" data-w="{esc(wh)}" data-u="{det}">{esc(t["a_cal"])}</button>')
        img=f'<a class="nx-po" href="{det}" tabindex="-1" aria-hidden="true"><img src="{esc(po)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></a>' if po else ""
        nxh=(f'<section class="nx" id="nx" data-s="{nxe["event_date"][:10]}" data-e="{_aend(nxe)}" aria-labelledby="nx-t">{img}<div class="nx-b"><p class="nx-k">{esc(t["a_nx"])} <span class="pill st-{st0}" id="nx-st">{esc(_alabel(l,st0,nxe))}</span></p>'
             f'<h2 class="nx-t" id="nx-t"><a href="{det}">{esc(_atitle(l,nxe))}</a></h2><ul class="nx-m">{li}</ul><div class="nx-a">{tk}<a class="bt{"" if tk else " pri"}" href="{det}">{esc(t["a_detail"])}</a>{calb}</div>{cta}</div></section>')
    # ---- "Jejak panggung": ringkasan dari data event (kota, jenis acara, harga, rentang tahun) ----
    topc=cities.most_common(4); mx=max([n for _,n in topc] or [1])
    bars="".join(f'<li><span>{esc(c)}</span><i style="--w:{round(n*100/mx)}%"></i><b>{n}×</b></li>' for c,n in topc)
    yrs=sorted({x["event_date"][:4] for x in evs}); span=yrs[0] if len(yrs)==1 else f"{yrs[0]} – {yrs[-1]}"
    prr=_aprange(l,cur) or _aprange(l,evs)
    catc=''.join(f"<span class=\"chip\">{esc(c)}</span>" for c in cats)
    foot_h=(f'<section class="sec" id="jejak"><h2>{t["a_foot_h"]}</h2><div class="jj">'
            +(f'<div class="jj-c jj-w"><h3>{t["a_foot_city"]}</h3><ul class="jj-b">{bars}</ul></div>' if bars else "")
            +f'<div class="jj-c"><h3>{t["a_foot_cat"]}</h3><div class="hinfo">{catc}</div><p class="jj-s">{esc(t["a_foot_span"].format(a=span))}</p></div>'
            +(f'<div class="jj-c"><h3>{t["a_foot_price"]}</h3><p class="jj-p">{esc(prr)}</p></div>' if prr else "")+'</div></section>')
    rl=_arelated(a,comp)
    relh=(f'<section class="sec"><h2>{t["a_rel_h"]}</h2><div class="rel">'+"".join(f'<a class="rc" href="{esc(b["slug"])}"><span class="mi" style="--h:{sum(map(ord,b["slug"]))%360}" aria-hidden="true">{_avatar(b["slug"],b["name"])}</span><span><strong>{esc(b["name"])}</strong><small>{esc(t["a_rel_why"].format(c=c))}</small></span></a>' for b,c in rl)+'</div></section>') if rl else ""
    lst=cur[1:] if nxe else cur
    up_h=(f'<section class="sec" id="sec-up"{"" if lst else " hidden"}><h2>{t["a_up"]} <em id="n-up">{len(cur)}</em></h2>'
          f'<ul class="evl" id="up">{cards(lst)}</ul>{all_btn("up-all",len(lst))}</section>')
    noup=f'<p class="noup" id="noup"{" hidden" if cur else ""}>{esc(t["a_qnone"].format(a=nm))}</p>'
    pa_h=(f'<section class="sec" id="sec-pa"{"" if pa else " hidden"}><details class="more"{" open" if not cur else ""}><summary>{t["a_past"]} <em id="n-pa">{len(pa)}</em></summary>'
          f'<ul class="evl" id="pa">{cards(pa)}</ul>{all_btn("pa-all",len(pa))}</details></section>')
    # ---- hero: [1] foto + nama + info profil (diisi JS dari database), [2] baris ikon link resmi (diisi JS) ----
    hue=sum(map(ord,a["slug"]))%360
    # ---- [4b] Data Spotify: hanya yang benar-benar terisi dari Spotify API (tools/spotify_isi_data.py); kosong = bagian tidak tampil ----
    sp=PROF.get(a["slug"],{}).get("spotify") or {}
    sp_h=""
    if sp.get("id") and re.fullmatch(r"[A-Za-z0-9]{22}",sp["id"]) and (sp.get("followers") or sp.get("popularity") or sp.get("genres")):
        _fn=lambda n:f"{n:,}".replace(",",".") if l=="id" else f"{n:,}"
        ch=""
        if sp.get("followers"): ch+=f'<span class="chip"><small>{esc(t["sp_fol"])}</small>{_fn(sp["followers"])}</span>'
        if sp.get("popularity"): ch+=f'<span class="chip"><small>{esc(t["sp_pop"])}</small>{sp["popularity"]}/100</span>'
        if sp.get("genres"): ch+="".join(f'<span class="chip"><small>{esc(t["sp_gen"])}</small>{esc(g)}</span>' for g in sp["genres"])
        sp_h=(f'<section class="sec" id="spotify"><h2>{esc(t["sp_h"])}</h2><div class="spd">'
              +(f'<div class="hinfo">{ch}</div>' if ch else "")
              +f'<p class="spsrc"><a href="https://open.spotify.com/artist/{sp["id"]}" target="_blank" rel="noopener nofollow">{esc(t["sp_open"])}</a> · {esc(t["sp_src"].format(d=sp.get("at") or "-"))}</p></div></section>')
    prof_h='<section class="sec" id="prof" hidden></section>'  # [4] biografi dan sisanya; diisi js/artis-edit.js dari database (profil yang sudah disetujui)
    hero=(f'<section class="hero" style="--h:{hue}"><div class="av" id="av" style="--h:{hue}" aria-hidden="true">{esc(_ainitials(nm))}</div>'
          f'<div class="who"><p class="eyebrow">{esc(t["a_role"])}</p><h1>{esc(nm)}</h1><div class="hinfo" id="hinfo" hidden></div><p class="cred" id="hcred" hidden></p><div class="hact">{SHARE_BTN.format(l=esc(t["a_share"]),c=esc(t["a_copied"]))}</div></div>'
          f'<div class="hlinks" id="hlinks" role="list" hidden></div></section>')
    nco=len({_akey(n) for x in evs for n in split_lineup(x.get("lineup") or "")}-{_akey(nm)})
    jt="#nx" if nxe else ("#sec-pa" if pa else "#noup")
    jump=(f'<nav class="jump" aria-label="{esc(t["a_j_aria"])}"><div>'+"".join(f'<a href="{h}" id="{i}"{" hidden" if i=="j-p" else ""}>{esc(n)}</a>' for h,n,i in ((jt,t["a_j_sched"],"j-s"),("#prof",t["a_j_prof"],"j-p"),("#jejak",t["a_j_foot"],"j-f"),("#faq",t["a_j_faq"],"j-q")))+'</div></nav>')
    stats=(f'<dl class="stats"><div><dd>{len(evs)}</dd> <dt>{t["a_stat_total"]}</dt></div>'
           f'<div><dd id="st-up">{len(cur)}</dd> <dt>{t["a_stat_up"]}</dt></div>'
           f'<div><dd>{len(cities)}</dd> <dt>{t["a_stat_city"]}</dt></div>'
           f'<div><dd>{nco}</dd> <dt>{t["a_stat_co"]}</dt></div></dl>')
    withh=(f'<section class="sec"><h2>{t["a_with_h"]} {esc(nm)}</h2><div class="with">'+"".join(f'<a href="{esc(b["slug"])}"><span class="wa" style="--h:{sum(map(ord,b["slug"]))%360}" aria-hidden="true">{_avatar(b["slug"],b["name"])}</span>{esc(b["name"])} <small>{t["a_with_n"].format(n=n)}</small></a>' for b,n in comp)+'</div></section>') if comp else ""
    # ---- FAQ: hanya pertanyaan yang jawabannya benar-benar ada di data ----
    qa=[(t["a_qwhen"].format(a=nm),(t["a_f_live_a"].format(t=_atitle(l,nxe),d=fdate(l,_aend(nxe))) if (nxe and _ast(nxe)=="live") else (nx if cur else t["a_qnone"].format(a=nm))))]
    ucity=[]
    for x in cur:
        c=(x.get("city") or "").strip()
        if c and c not in ucity: ucity.append(c)
    if ucity: qa.append((t["a_f_where"].format(a=nm),t["a_f_where_a"].format(a=nm,c=", ".join(ucity[:4])+(f" +{len(ucity)-4}" if len(ucity)>4 else ""))))
    pe=next((x for x in cur if _aprice(x)),None)
    if pe: qa.append((t["a_f_price"].format(a=nm),t["a_f_price_a"].format(t=_atitle(l,pe),p=_aprice(pe))))
    qa.append((t["a_f_count"].format(a=nm),t["a_f_count_a"].format(a=nm,n=len(evs),u=len(cur),p=len(pa))))
    if comp: qa.append((t["a_f_with"].format(a=nm),t["a_f_with_a"].format(x=", ".join(b["name"] for b,_ in comp[:5]))))
    faq=f'<section class="sec" id="faq"><h2>{t["a_faq_h"]}</h2><div class="faq">'+"".join(f'<details{" open" if i==0 else ""}><summary>{esc(q)}</summary><p>{esc(ans)}</p></details>' for i,(q,ans) in enumerate(qa))+"</div></section>"
    # ---- paragraf ringkas (HTML statis): kalimat faktual dari data event + profil yang sudah ada ----
    pf=PROF.get(a["slug"],{})
    _tc=[c for c,_ in cities.most_common(3)]
    ring=t["a_ring"].format(a=nm,n=len(evs),s=span,k=len(cities),c=(t["a_ring_c"].format(c=", ".join(_tc)) if _tc else ""))
    if pf.get("kota_asal"): ring+=t["a_ring_o"].format(x=pf["kota_asal"])
    if pf.get("genre"): ring+=t["a_ring_g"].format(x=pf["genre"])
    ring_h=f'<p class="ring">{esc(ring)}</p>'
    # artis kecil: profil kosong -> jelaskan asal data dan ajak melengkapi (hilang otomatis lewat JS bila profil sudah terisi)
    if not (pf.get("bio_singkat") or pf.get("links")):
        ring_h+=f'<aside class="lengkapi" id="lengkapi"><b>{esc(t["a_lg_h"])}</b><p>{esc(t["a_lg_p"].format(a=nm))}</p><a class="lg-a" href="#prof">{esc(t["a_lg_cta"])}</a></aside>'
    # ---- data terstruktur ----
    ld={"@context":"https://schema.org","@type":"PerformingGroup","name":nm,"url":u,"inLanguage":l,"event":[_aevent_ld(l,x,nm) for x in (cur+pa)[:12]]}
    ld["description"]=(pf.get("bio_singkat") or ring)[:300]
    if pf.get("genre"): ld["genre"]=[g.strip() for g in pf["genre"].split(",") if g.strip()][:6]
    if pf.get("kota_asal"): ld["foundingLocation"]=pf["kota_asal"]
    _sa=[x["url"] for x in pf.get("links",[]) if x.get("url") and "/search" not in x["url"]]  # tautan pencarian bukan akun resmi
    if _sa: ld["sameAs"]=_sa[:10]
    bc={"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[
        {"@type":"ListItem","position":1,"name":"GoWithDME","item":f"{MAIN}/{l}/"},
        {"@type":"ListItem","position":2,"name":t["a_all"],"item":f"{BASE}/{l}/"},
        {"@type":"ListItem","position":3,"name":nm,"item":u}]}
    fld={"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":ans}} for q,ans in qa]}
    # Pratinjau tautan: foto artis bila ada (dari data/artists.json, diisi gen_events.py), kalau tidak gambar umum situs.
    # Foto persegi -> kartu Twitter "summary"; gambar umum 1200x630 -> "summary_large_image".
    ph=pf.get("photo") or ""; ph=ph if ph.startswith("https://") else ""
    if ph: ld["image"]=ph
    ogd=desc[:200]; ogi=ph or f"{MAIN}/assets/og-image{'' if l=='id' else '-en'}.png"; tcard="summary" if ph else "summary_large_image"
    ogwh="" if ph else '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
    data=" ".join(f'data-{k}="{esc(v)}"' for k,v in (("l-ended",t["a_ended"]),("l-live",t["a_live"]),("l-today",t["a_today"]),("l-tmrw",t["a_tmrw"]),("l-in",t["a_in"]),("l-none",t["a_nosched"]),("l-lead",t["a_next"]),("l-none2",t["a_none"]),("l-all",t["a_all_ev"]),("l-less",t["a_less_ev"]),("l-more",t["a_more_links"])))
    return f"""<!DOCTYPE html>
<html lang="{l}" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)} | GoWithDME</title><meta name="description" content="{esc(desc[:300])}">
<link rel="canonical" href="{u}"><link rel="alternate" hreflang="{l}" href="{u}"><link rel="alternate" hreflang="{o}" href="{BASE}/{o}/{a['slug']}"><link rel="alternate" hreflang="x-default" href="{BASE}/id/{a['slug']}">
<meta property="og:type" content="website"><meta property="og:site_name" content="GoWithDME"><meta property="og:locale" content="{"id_ID" if l=="id" else "en_US"}"><meta property="og:url" content="{u}"><meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(ogd)}"><meta property="og:image" content="{ogi}">{ogwh}<meta property="og:image:alt" content="{esc(nm)}"><meta name="twitter:card" content="{tcard}"><meta name="twitter:title" content="{esc(title)}"><meta name="twitter:description" content="{esc(ogd)}"><meta name="twitter:image" content="{ogi}"><meta name="twitter:image:alt" content="{esc(nm)}">
<meta name="theme-color" content="#0E5A46"><link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
<script src="../js/theme.js?v={VER}"></script>
<link rel="stylesheet" href="../css/artis-edit.css?v={VER}">
<style>{ART_CSS}{EV_CSS}{HDR_CSS}{FTR_CSS}</style>{ldj(ld)}{ldj(bc)}{ldj(fld)}{ADSENSE}</head><body>
{site_bar(l,f'../{o}/{esc(a["slug"])}')}
<div class="top"><nav class="crumb" aria-label="Breadcrumb"><a href="./">{t["a_all"]}</a><span aria-hidden="true">›</span><span aria-current="page">{esc(nm)}</span></nav></div>
<main id="m" data-slug="{esc(a['slug'])}" {data}>
{hero}{ring_h}{jump}{stats}{nxh}{up_h}{noup}{pa_h}{prof_h}{sp_h}{foot_h}{withh}{relh}{faq}
</main>
{site_footer(l)}<script>{ART_JS}</script><script src="../js/artis-edit.js?v={VER}" defer></script></body></html>
"""
TX["id"].update({"rk_t":"Artis Paling Sering Manggung","rk_d":"Peringkat artis dengan jadwal manggung terbanyak di event mendatang di Indonesia, diperbarui otomatis dari line-up event di GoWithDME.","rk_intro":"{a} artis dengan jadwal terbanyak, tampil di {e} event mendatang di {c} kota.","rk_ev":"{n} event","rk_city":"{n} kota","rk_next":"Berikutnya","rk_wa":"WhatsApp","rk_wa_t":"Artis paling sering manggung di Indonesia (event mendatang):","rk_wa_more":"Peringkat lengkap:","rk_all":"Lihat peringkat lengkap","rk_note":"Peringkat dihitung dari berapa kali nama artis muncul di line-up event yang belum berakhir. Ini bukan data popularitas atau streaming, dan line-up bisa berubah sewaktu-waktu."})
TX["en"].update({"rk_t":"Artists Most on Stage","rk_d":"Ranking of artists with the most upcoming performances at events in Indonesia, updated automatically from event line-ups on GoWithDME.","rk_intro":"{a} artists with the most dates, playing {e} upcoming events across {c} cities.","rk_ev":"{n} events","rk_city":"{n} cities","rk_next":"Next","rk_wa":"WhatsApp","rk_wa_t":"Artists most on stage in Indonesia (upcoming events):","rk_wa_more":"Full ranking:","rk_all":"See the full ranking","rk_note":"The ranking counts how often an artist appears in the line-up of events that have not ended. It is not popularity or streaming data, and line-ups can change at any time."})
RK_SLUG={"id":"paling-sering-manggung","en":"most-on-stage"}

# ---- indeks artis (/<bahasa>/): grid kartu + cari, filter huruf, urutan. CSS/JS ada di src/artists-index.css dan .js, di-inline ke halaman ini saja (CSS global tidak tersentuh) ----
TX["id"].update({"a_theme":"Ganti tema terang/gelap","a_cta_teman":"Cari teman nonton {a}","a_count1":"{n} event","a_more":"Tampilkan {n} lagi","a_showing":"Menampilkan {a} dari {b}","a_has_up":"Ada jadwal","a_search":"Cari artis...","a_search_l":"Cari artis","a_trend_h":"Paling Sering Manggung","a_trend_d":"Nama yang paling sering muncul di line-up.","a_sort":"Urutkan","a_sort_e":"Event Terbanyak","a_sort_a":"A-Z","a_letter":"Filter berdasarkan huruf","a_all_l":"Semua","a_view":"Lihat Event","a_view_l":"Lihat event {a}","a_noup":"Belum ada jadwal mendatang","a_found1":"1 artis","a_foundn":"{n} artis","a_empty":"Tidak ada artis yang cocok.","a_reset":"Hapus filter","a_intro":"{n} artis dan pengisi acara konser dan festival di seluruh Indonesia."})
TX["en"].update({"a_theme":"Switch light/dark theme","a_cta_teman":"Find a buddy for {a}","a_count1":"{n} event","a_more":"Show {n} more","a_showing":"Showing {a} of {b}","a_has_up":"Has shows","a_search":"Search artist...","a_search_l":"Search artists","a_trend_h":"Most on Stage","a_trend_d":"The names in the most line-ups.","a_sort":"Sort","a_sort_e":"Most Events","a_sort_a":"A-Z","a_letter":"Filter by letter","a_all_l":"All","a_view":"View Events","a_view_l":"View events for {a}","a_noup":"No upcoming dates yet","a_found1":"1 artist","a_foundn":"{n} artists","a_empty":"No artists match your search.","a_reset":"Clear filters","a_intro":"{n} artists and performers from concerts and festivals across Indonesia."})
TX["id"].update({"a_bill":"Bersama {x}","a_stat_co":"Rekan satu panggung","a_foot_h":"Jejak panggung","a_foot_city":"Kota paling sering","a_foot_cat":"Jenis acara","a_foot_price":"Kisaran harga tiket","a_foot_span":"Tercatat di GoWithDME: {a}","a_free":"Gratis","a_rel_h":"Artis lain yang mungkin kamu suka","a_rel_why":"Juga tampil di {c}"})
TX["en"].update({"a_bill":"With {x}","a_stat_co":"Co-performers","a_foot_h":"Stage footprint","a_foot_city":"Most-played cities","a_foot_cat":"Event types","a_foot_price":"Ticket price range","a_foot_span":"On GoWithDME: {a}","a_free":"Free","a_rel_h":"You might also like","a_rel_why":"Also playing in {c}"})
TX["id"].update({"a_lg_h":"Tentang halaman ini","a_lg_p":"Jadwal dan jumlah event di sini berasal dari line-up yang tercatat di GoWithDME; buka tiap event untuk melihat sumbernya. {a} belum punya bio dan tautan resmi di sini. Kami sengaja tidak menebak akun, karena akun yang keliru lebih merugikan daripada kosong. Kamu bagian dari {a} atau timnya? Lengkapi profil supaya fans menemukan akun yang benar. Perubahan butuh akun GoWithDME dan diperiksa admin sebelum tayang.","a_lg_cta":"Lengkapi profil atau laporkan yang keliru"})
TX["en"].update({"a_lg_h":"About this page","a_lg_p":"The schedule and event count here come from line-ups listed on GoWithDME; open any event to see its source. {a} has no bio or official links here yet. We deliberately don't guess accounts, because a wrong account is worse than none. Are you part of {a} or their team? Complete the profile so fans find the right accounts. Changes need a GoWithDME account and are reviewed by an admin before going live.","a_lg_cta":"Complete the profile or report a mistake"})
TX["id"].update({"a_ring":"{a} tercatat tampil di {n} event di GoWithDME ({s}), di {k} kota{c}.","a_ring_c":", antara lain {c}","a_ring_o":" Asal: {x}.","a_ring_g":" Genre: {x}."})
TX["en"].update({"a_ring":"{a} is listed at {n} events on GoWithDME ({s}), across {k} cities{c}.","a_ring_c":", including {c}","a_ring_o":" From: {x}.","a_ring_g":" Genre: {x}."})
TX["id"].update({"sp_h":"Di Spotify","sp_fol":"Pengikut","sp_pop":"Popularitas","sp_gen":"Genre","sp_trk":"Lagu teratas","sp_open":"Buka di Spotify","sp_src":"Sumber: Spotify, diperbarui {d}. Angka bisa berubah kapan saja."})
TX["en"].update({"sp_h":"On Spotify","sp_fol":"Followers","sp_pop":"Popularity","sp_gen":"Genre","sp_trk":"Top tracks","sp_open":"Open in Spotify","sp_src":"Source: Spotify, updated {d}. Figures change over time."})
TX["id"].update({"a_cal":"Tambah ke kalender","a_j_aria":"Lompat ke bagian","a_j_sched":"Jadwal","a_j_prof":"Profil","a_j_foot":"Jejak","a_j_faq":"FAQ","a_more_links":"Tautan lainnya"})
TX["en"].update({"a_cal":"Add to calendar","a_j_aria":"Jump to section","a_j_sched":"Schedule","a_j_prof":"Profile","a_j_foot":"Footprint","a_j_faq":"FAQ","a_more_links":"More links"})
def _rp(n): return "Rp"+f"{n:,}".replace(",",".")
def _aprange(l,xs):
    ps=[p for x in xs for p in _parse_prices(x.get("price_label"))]
    if not ps: return ""
    pos=[p for p in ps if p>0]
    if not pos: return TX[l]["a_free"]
    lo,hi=min(pos),max(pos)
    return _rp(lo) if lo==hi else f"{_rp(lo)} – {_rp(hi)}"
def _arelated(a,comp,limit=6):
    # artis lain yang punya jadwal mendatang di kota yang sama dengan jadwal artis ini; yang sudah "sering bersama" tidak diulang
    skip={_akey(a["name"])}|{_akey(b["name"]) for b,_ in comp}
    mine=_col.Counter((x.get("city") or "").strip() for x in a["events"] if (x.get("city") or "").strip())
    cats={x.get("category") for x in a["events"] if x.get("category")}; out=[]
    for k,b in ARTISTS.items():
        if k in skip or not _hasup(b): continue
        bc=_col.Counter((x.get("city") or "").strip() for x in b["events"] if _aend(x)>=_NOW)
        sh=[c for c in bc if c in mine]
        if not sh: continue
        why=sorted(sh,key=lambda c:(-mine[c],c))[0]
        out.append((len(sh)*2+len(cats&{x.get("category") for x in b["events"]}),b,why))
    out.sort(key=lambda r:(-r[0],-len(r[1]["events"]),r[1]["name"].lower()))
    return [(b,c) for _,b,c in out[:limit]]
def _read_src(n): return open(f"{ROOT}/src/{n}",encoding="utf-8").read().strip()
LOGO_MARK='<svg class="mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect class="mk-bg" width="32" height="32" rx="7.5"/><path class="mk-g" d="M23.35 11.75A8.5 8.5 0 1 0 24.5 16"/><path class="mk-b" d="M16.5 16H24.5"/></svg>'
LOGO_WORD='<span class="w">GoWith<b>DME</b></span>'
THEME_BTN='<button type="button" class="ico-btn" id="theme" aria-label="{lb}" title="{lb}"><svg class="t-moon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg><svg class="t-sun" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>'

# ---- footer terklasifikasi: satu pembangun untuk semua halaman (artis, indeks, peringkat, 404, pemilih bahasa) ----
FT={"id":{"tag":"Direktori artis dan pengisi acara GoWithDME: jadwal tampil dan tombol tiket resmi.","aria":"Footer",
 "g_art":"Artis","art_all":"Semua artis","art_rk":"Paling sering manggung",
 "g_exp":"Jelajahi","exp_event":"Event","exp_mount":"Gunung","exp_buddy":"Cari teman","exp_ticket":"Tiket","exp_comm":"Komunitas",
 "g_tool":"Alat gunung","t_time":"Estimasi waktu","t_temp":"Suhu puncak","t_pack":"Berat ransel","t_split":"Patungan","t_list":"Packing","t_log":"Logistik",
 "g_svc":"Layanan GoWithDME","s_blog":"Blog","s_ai":"Dea AI","s_search":"Pencarian","s_tpl":"Template Blogger","s_docs":"Panduan",
 "g_help":"Bantuan & legal","h_about":"Tentang","h_help":"Bantuan","h_contact":"Kontak","h_terms":"Syarat","h_priv":"Privasi","h_copy":"Hak cipta","h_ig":"Instagram",
 "no_sell":"GoWithDME tidak menjual tiket. Beli lewat kanal resmi penyelenggara.","upd":"Data diperbarui {d} (WIB)","rights":"Seluruh hak dilindungi."},
 "en":{"tag":"GoWithDME's directory of artists and performers: performance dates and official ticket buttons.","aria":"Footer",
 "g_art":"Artists","art_all":"All artists","art_rk":"Most on stage",
 "g_exp":"Explore","exp_event":"Events","exp_mount":"Mountains","exp_buddy":"Find a buddy","exp_ticket":"Tickets","exp_comm":"Community",
 "g_tool":"Hiking tools","t_time":"Time estimate","t_temp":"Summit temperature","t_pack":"Pack weight","t_split":"Cost split","t_list":"Packing list","t_log":"Logistics",
 "g_svc":"GoWithDME services","s_blog":"Blog","s_ai":"Dea AI","s_search":"Search","s_tpl":"Blogger templates","s_docs":"Guides",
 "g_help":"Help & legal","h_about":"About","h_help":"Help","h_contact":"Contact","h_terms":"Terms","h_priv":"Privacy","h_copy":"Copyright","h_ig":"Instagram",
 "no_sell":"GoWithDME does not sell tickets. Buy through the organizer's official channel.","upd":"Data updated {d} (WIB)","rights":"All rights reserved."}}
DOCS="https://docs.gowithdme.com"
def site_footer(l,base=""):
    # base="" untuk halaman di id/ atau en/ (tautan relatif); base="/id/" untuk halaman akar (404, pemilih bahasa).
    f=FT[l]; t=TX[l]
    def a(h,n,cur=False): return f'<li><a href="{h}"'+(' aria-current="page"' if cur else "")+f'>{esc(n)}</a></li>'
    def grp(i,h,items): return f'<nav aria-labelledby="gf-{i}"><p class="gf-h" id="gf-{i}">{esc(h)}</p><ul>{"".join(items)}</ul></nav>'
    home=base or "./"
    art=[a(home,f["art_all"])]+([a(f"{base}{RK_SLUG[l]}",f["art_rk"])] if RK_ON else [])
    exp=[a(f"{MAIN}/{l}/{p}",f[k]) for p,k in (("event","exp_event"),("gunung","exp_mount"),("teman","exp_buddy"),("tiket","exp_ticket"),("komunitas","exp_comm"))]
    tool=[a(f"{MAIN}/{l}/alat-{p}",f[k]) for p,k in (("waktu","t_time"),("suhu","t_temp"),("ransel","t_pack"),("patungan","t_split"),("packing","t_list"),("logistik","t_log"))]
    svc=[a(u,f[k]) for u,k in (("https://blog.gowithdme.com/","s_blog"),("https://ai.gowithdme.com/","s_ai"),("https://search.gowithdme.com/","s_search"),("https://template.gowithdme.com/","s_tpl"),(DOCS+("/" if l=="id" else "/en/"),"s_docs"))]
    help_=[a(f"{MAIN}/{l}/about",f["h_about"]),a(f"{MAIN}/{l}/bantuan",f["h_help"]),a(f"{MAIN}/{l}/bantuan#kontak",f["h_contact"]),
           a(f"{MAIN}/{l}/terms",f["h_terms"]),a(f"{MAIN}/{l}/privacy",f["h_priv"]),a(f"{MAIN}/{l}/copyright",f["h_copy"])]
    yr=_NOW[:4]
    return (f'<footer class="gf" lang="{l}" aria-label="{esc(f["aria"])}"><div class="gf-in">'
      f'<div class="gf-top"><a class="gf-logo" href="{MAIN}/{l}/" aria-label="GoWithDME">{LOGO_MARK}{LOGO_WORD}</a><p>{esc(f["tag"])}</p></div>'
      f'<div class="gf-cols">{grp("a",f["g_art"],art)}{grp("e",f["g_exp"],exp)}{grp("t",f["g_tool"],tool)}{grp("s",f["g_svc"],svc)}{grp("h",f["g_help"],help_)}</div>'
      f'<div class="gf-bot"><p>{esc(t["note"])}</p><p>{esc(f["no_sell"])}</p><p>{esc(f["upd"].format(d=fdate(l,_NOW)))} · <a href="https://www.instagram.com/gowithdme" rel="noopener">{esc(f["h_ig"])} @gowithdme</a></p><p>&copy; {yr} <a href="{MAIN}/{l}/">GoWithDME</a>. {esc(f["rights"])}</p></div></div></footer>')

def site_bar(l,lang_href=""):
    t=TX[l]; o="en" if l=="id" else "id"
    lg=f'<a class="lang" href="{lang_href}" hreflang="{o}" lang="{o}" aria-label="{esc(t["a_lang"])}">{o.upper()}</a>' if lang_href else ""
    return f'<header class="gb"><div class="gb-in"><a class="logo" href="{MAIN}/{l}/" aria-label="GoWithDME">{LOGO_MARK}{LOGO_WORD}</a><span class="sp"></span><div class="right">{lg}{THEME_BTN.format(lb=esc(t["a_theme"]))}</div></div></header>'

_PIN='<span class="ct"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>{c}</span>'
def _aletter(n):
    m=re.search(r"[A-Z0-9]",_ud.normalize("NFKD",n).encode("ascii","ignore").decode().upper())
    return m.group() if m and m.group().isalpha() else "#"
def _hasup(a): return any((x.get("end_date") or x["event_date"])[:10]>=_NOW for x in a["events"])
def _axcard(l,a,rank=0,dup=False):
    # rank>0: kartu Trending (besar). dup: salinan Trending di grid utama (disembunyikan CSS saat tampilan awal).
    t=TX[l]; n=len(a["events"]); nm=esc(a["name"]); sl=esc(a["slug"])
    up=sorted([x for x in a["events"] if (x.get("end_date") or x["event_date"])[:10]>=_NOW],key=lambda x:x["event_date"])[:2]
    def row(x):
        tt=_atitle(l,x); sd=x["event_date"][:10]; ed=_aend(x); d1=int(sd[8:10]); mo=MON[l][int(sd[5:7])-1]
        big=f"{d1}–{int(ed[8:10])}" if (ed!=sd and ed[:7]==sd[:7]) else str(d1)
        pin=_PIN.format(c=esc(x["city"].strip())) if (x.get("city") or "").strip() else ""
        return (f'<li class="ev" data-st="{_ast(x)}"><a class="evc" href="{MAIN}/{l}/e/{esc(x["slug"])}"><time class="dt" datetime="{sd}" title="{esc(_arange(l,x))}"><b>{big}</b><i>{mo} {sd[:4]}</i></time>'
                f'<span class="bo"><strong class="ttl">{esc(tt)}</strong>{pin}</span></a></li>')
    evs=f'<ul class="ax-ev evl">{"".join(map(row,up))}</ul>' if up else f'<p class="ax-ev ax-no">{t["a_noup"]}</p>'
    btn=f'<a class="ax-b" href="{sl}" aria-label="{esc(t["a_view_l"].format(a=a["name"]))}">{t["a_view"]}</a>'
    name=f'<h3 class="ax-n"><a href="{sl}">{nm}</a></h3>'
    if rank:
        k=f'<p class="ax-k"><b>{n}</b> {t["a_count"].format(n="").strip()}</p>'
        hue=sum(map(ord,a["slug"]))%360  # warna inisial sama dengan avatar di halaman artis
        av=f'<span class="ax-av" style="--h:{hue}" aria-hidden="true">{esc(_ainitials(a["name"]))}</span>'
        return f'<li class="ax-t" data-slug="{sl}"><div class="ax-top"><span class="ax-rk">#{rank}</span>{k}</div><div class="ax-id">{av}{name}</div>{evs}{btn}</li>'
    k=f'<p class="ax-k">{(t["a_count1"] if n==1 else t["a_count"]).format(n=n)}</p>'
    # kartu daftar dipadatkan: hanya event terdekat (teks biasa); seluruh kartu menaut ke halaman artis lewat tautan nama
    if up:
        x=up[0]; sd=x["event_date"][:10]; ed=_aend(x); d1=int(sd[8:10]); mo=MON[l][int(sd[5:7])-1]
        big=f"{d1}–{int(ed[8:10])}" if (ed!=sd and ed[:7]==sd[:7]) else str(d1)
        pin=_PIN.format(c=esc(x["city"].strip())) if (x.get("city") or "").strip() else ""
        nx=(f'<div class="ev ax-nx" data-st="{_ast(x)}"><div class="evc"><time class="dt" datetime="{sd}"><b>{big}</b><i>{mo} {sd[:4]}</i></time>'
            f'<span class="bo"><strong class="ttl">{esc(_atitle(l,x))}</strong>{pin}</span></div></div>')
    else: nx=f'<p class="ax-nx ax-no">{t["a_noup"]}</p>'
    return f'<li class="ax-c" data-l="{_aletter(a["name"])}"{" data-u" if up else ""}{" data-t" if dup else ""}>{name}{k}{nx}</li>'
def _sbcfg():
    # URL + kunci anon Supabase dibaca dari js/artis-edit.js (satu-satunya sumber). Hanya kunci publik; gagal baca -> tanpa foto, indeks tetap jalan.
    try:
        m=re.search(r'var CFG = \{ url: "([^"]+)", key: "([^"]+)"',open(os.path.join(ROOT,"js","artis-edit.js"),encoding="utf-8").read())
        return (m.group(1),m.group(2)) if m else ("","")
    except OSError: return ("","")
def artist_index(l):
    o="en" if l=="id" else "id"; t=TX[l]; u=f"{BASE}/{l}/"; sbu,sbk=_sbcfg()
    items=sorted(ARTISTS.values(),key=lambda a:(-len(a["events"]),not _hasup(a),a["name"].lower()))  # jumlah event sama -> yang punya jadwal mendatang lebih dulu
    letters=sorted({_aletter(a["name"]) for a in items},key=lambda c:(c!="#",c))
    trend="".join(_axcard(l,a,i+1) for i,a in enumerate(items[:3]))
    rk_link=f'<p class="rk-note"><a href="{RK_SLUG[l]}">{t["rk_all"]} →</a></p>' if RK_ON else ""
    cards="".join(_axcard(l,a,0,i<3) for i,a in enumerate(items))
    chips=f'<button type="button" data-l="" aria-pressed="true">{t["a_all_l"]}</button>'+"".join(f'<button type="button" data-l="{c}" aria-pressed="false">{c}</button>' for c in letters)
    return f"""<!DOCTYPE html>
<html lang="{l}" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{t["a_index_t"]} | GoWithDME</title><meta name="description" content="{esc(t["a_index_d"])}">
<link rel="canonical" href="{u}"><link rel="alternate" hreflang="{l}" href="{u}"><link rel="alternate" hreflang="{o}" href="{BASE}/{o}/"><link rel="alternate" hreflang="x-default" href="{BASE}/id/">
<meta name="theme-color" content="#0E5A46"><link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
<script src="../js/theme.js?v={VER}"></script>
<style>{_read_src("artists-index.css")}{EV_CSS}{HDR_CSS}{FTR_CSS}</style><noscript><style>.ax-tools{{display:none}}</style></noscript>{ADSENSE}</head>
<body>{site_bar(l,f'../{o}/')}<div class="ax ax-def" id="ax" data-sb="{esc(sbu)}" data-k="{esc(sbk)}" data-f1="{esc(t["a_found1"])}" data-fn="{esc(t["a_foundn"])}" data-more="{esc(t["a_more"])}" data-showing="{esc(t["a_showing"])}">
<h1>{t["a_index_t"]}</h1><p class="ax-intro">{t["a_intro"].format(n=len(items))}</p>
<div class="ax-tools"><div class="ax-row">
<label class="ax-search"><span class="ax-sr">{t["a_search_l"]}</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input id="ax-q" type="search" placeholder="{esc(t["a_search"])}" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
<div class="ax-opts"><div class="ax-sort" role="group" aria-label="{t["a_sort"]}"><button type="button" data-s="e" aria-pressed="true">{t["a_sort_e"]}</button><button type="button" data-s="a" aria-pressed="false">{t["a_sort_a"]}</button></div><button type="button" class="ax-tg" id="ax-up" aria-pressed="false">{t["a_has_up"]}</button></div>
</div><div class="ax-az" role="group" aria-label="{t["a_letter"]}">{chips}</div></div>
<section class="ax-trend" aria-labelledby="ax-th"><div class="ax-h"><h2 id="ax-th">{t["a_trend_h"]}</h2><p>{t["a_trend_d"]}</p></div><ul class="ax-tr">{trend}</ul>{rk_link}</section>
<section aria-labelledby="ax-ah"><div class="ax-h"><h2 id="ax-ah">{t["a_all"]}</h2><p id="ax-count" aria-live="polite">{t["a_foundn"].format(n=len(items)-3)}</p></div>
<ul class="ax-grid">{cards}</ul>
<div class="ax-foot" id="ax-foot" hidden><p id="ax-info" aria-live="polite"></p><button type="button" id="ax-more"></button></div>
<div class="ax-empty" id="ax-empty" hidden><p>{t["a_empty"]}</p><button type="button" id="ax-reset">{t["a_reset"]}</button></div></section>
</div>{site_footer(l)}<script>{_read_src("artists-index.js")}</script></body></html>
"""
def _rk_items(min_up=2,limit=30):
    out=[]
    for a in ARTISTS.values():
        up=sorted([x for x in a["events"] if (x.get("end_date") or x["event_date"])[:10]>=_NOW],key=lambda x:x["event_date"])
        if len(up)<min_up: continue
        cities=[]
        for x in up:
            c=(x.get("city") or "").strip()
            if c and c not in cities: cities.append(c)
        out.append({"a":a,"up":up,"cities":cities})
    out.sort(key=lambda r:(-len(r["up"]),-len(r["cities"]),r["a"]["name"].lower()))
    return out[:limit]
RK=_rk_items()
RK_ON=len(RK)>=3  # kurang dari 3 artis memenuhi: halaman tidak dibuat (tipis), tautan dan sitemap ikut ditiadakan
for _l in RK_SLUG.values(): assert _l not in _used,"slug artis bentrok dengan halaman peringkat: "+_l
RK_CSS=_read_src("ranking.css")
def _rk_card(l):
    """Kartu og:image 1200x630 berisi 3 artis teratas. Tanpa Pillow -> None (halaman memakai gambar bawaan)."""
    try: import gen_og_peringkat as _go
    except Exception: return None
    t=TX[l]; rows=[(r["a"]["name"],f'{t["rk_ev"].format(n=len(r["up"]))} · {t["rk_city"].format(n=len(r["cities"]))}') for r in RK[:3]]
    try: return _go.build(ROOT,l,t["rk_t"],rows,t["a_upd"].format(d=fdate(l,_NOW)))
    except Exception as ex: print("gen_og_peringkat dilewati:",ex); return None
RK_CARD={l:(_rk_card(l) if RK_ON else None) for l in RK_SLUG}
def _rk_text(l,u):
    """Teks bagikan: isi peringkat (3 teratas), bukan sekadar judul, karena angka lebih menarik diketuk."""
    t=TX[l]; top="\n".join(f'{i+1}. {r["a"]["name"]} ({t["rk_ev"].format(n=len(r["up"]))})' for i,r in enumerate(RK[:3]))
    return f'{t["rk_wa_t"]}\n{top}\n{t["rk_wa_more"]} {u}'
RK_JS=("(function(){var b=document.getElementById('rk-sh');if(!b)return;b.hidden=false;var u=location.href.split('#')[0],t=document.title;"
 "b.addEventListener('click',function(){if(navigator.share){navigator.share({title:t,text:b.dataset.tx,url:u}).catch(function(){});return}"
 "var d=function(){var o=b.textContent;b.textContent=b.dataset.ok;setTimeout(function(){b.textContent=o},1800)};"
 "if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(u).then(d,function(){});else{var i=document.createElement('input');i.value=u;document.body.appendChild(i);i.select();try{document.execCommand('copy');d()}catch(e){}document.body.removeChild(i)}})})();")
def ranking_page(l):
    o="en" if l=="id" else "id"; t=TX[l]; u=f"{BASE}/{l}/{RK_SLUG[l]}"
    tot=len({x["slug"] for r in RK for x in r["up"]}); cs={c for r in RK for c in r["cities"]}  # event unik (satu event bisa memuat banyak artis)
    intro=t["rk_intro"].format(a=len(RK),e=tot,c=len(cs))
    def row(i,r):
        a=r["a"]; n=len(r["up"]); k=len(r["cities"]); x=r["up"][0]
        sd=x["event_date"][:10]; pin=f' · {esc(x["city"].strip())}' if (x.get("city") or "").strip() else ""
        cl=esc(", ".join(r["cities"][:6]))+(" …" if k>6 else "")
        return (f'<li><span class="rk-n">{i}</span><div><h2 class="rk-t"><a href="{esc(a["slug"])}">{esc(a["name"])}</a></h2>'
                f'<p class="rk-m">{t["rk_ev"].format(n=n)} · {t["rk_city"].format(n=k)}</p>'
                f'<p class="rk-c">{cl}</p>'
                f'<p class="rk-x"><b>{t["rk_next"]}:</b> {fdate(l,sd)}{pin} · <a href="{MAIN}/{l}/e/{esc(x["slug"])}">{esc(_atitle(l,x))}</a></p></div></li>')
    rows="".join(row(i+1,r) for i,r in enumerate(RK))
    share=_rk_text(l,u); wa="https://wa.me/?text="+_up.quote(share)
    ld={"@context":"https://schema.org","@type":"CollectionPage","name":t["rk_t"],"description":t["rk_d"],"url":u,"inLanguage":l,
        "mainEntity":{"@type":"ItemList","numberOfItems":len(RK),"itemListOrder":"https://schema.org/ItemListOrderDescending",
        "itemListElement":[{"@type":"ListItem","position":i+1,"name":r["a"]["name"],"url":f"{BASE}/{l}/{r['a']['slug']}"} for i,r in enumerate(RK)]}}
    bc={"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[
        {"@type":"ListItem","position":1,"name":"GoWithDME","item":f"{MAIN}/{l}/"},
        {"@type":"ListItem","position":2,"name":t["a_index_t"],"item":f"{BASE}/{l}/"},
        {"@type":"ListItem","position":3,"name":t["rk_t"],"item":u}]}
    card=RK_CARD.get(l)
    ogi=f"{BASE}/og/{card}" if card else f"{MAIN}/assets/og-image{'' if l=='id' else '-en'}.png"
    ogw='<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' if card else ""
    return f"""<!DOCTYPE html>
<html lang="{l}" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(t["rk_t"])} | GoWithDME</title><meta name="description" content="{esc(t["rk_d"])}">
<link rel="canonical" href="{u}"><link rel="alternate" hreflang="{l}" href="{u}"><link rel="alternate" hreflang="{o}" href="{BASE}/{o}/{RK_SLUG[o]}"><link rel="alternate" hreflang="x-default" href="{BASE}/id/{RK_SLUG['id']}">
<meta property="og:type" content="website"><meta property="og:site_name" content="GoWithDME"><meta property="og:locale" content="{"id_ID" if l=="id" else "en_US"}"><meta property="og:url" content="{u}"><meta property="og:title" content="{esc(t["rk_t"])}"><meta property="og:description" content="{esc(t["rk_d"])}"><meta property="og:image" content="{ogi}">{ogw}<meta name="twitter:card" content="{"summary_large_image" if card else "summary"}"><meta name="twitter:title" content="{esc(t["rk_t"])}"><meta name="twitter:description" content="{esc(t["rk_d"])}"><meta name="twitter:image" content="{ogi}">
<meta name="theme-color" content="#0E5A46"><link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet">
<script src="../js/theme.js?v={VER}"></script>
<style>{_read_src("artists-index.css")}{HDR_CSS}{RK_CSS}{FTR_CSS}</style>{ldj(ld)}{ldj(bc)}{ADSENSE}</head>
<body>{site_bar(l,f'../{o}/{RK_SLUG[o]}')}<main class="ax">
<nav class="ax-crumb" aria-label="Breadcrumb"><a href="./">{t["a_index_t"]}</a> <span aria-hidden="true">›</span> <span aria-current="page">{esc(t["rk_t"])}</span></nav>
<h1>{esc(t["rk_t"])}</h1><p class="ax-intro">{esc(intro)}</p>
<div class="rk-bar"><button type="button" id="rk-sh" data-ok="{esc(t["a_copied"])}" data-tx="{esc(share)}" hidden>{t["a_share"]}</button><a href="{esc(wa)}" target="_blank" rel="noopener">{t["rk_wa"]}</a><span class="rk-upd">{t["a_upd"].format(d=fdate(l,_NOW))}</span></div>
<ol class="rk">{rows}</ol>
<p class="rk-note">{t["rk_note"]}</p>
</main>{site_footer(l)}<script>{RK_JS}</script></body></html>
"""
assert "index" not in _used,"ada artis bernama 'Index': slugnya bentrok dengan index.html. Ganti nama di data event atau beri pengecualian di kedua repo."
HDR_CSS=_read_src("site-header.css"); FTR_CSS=_read_src("site-footer.css"); EV_CSS=_read_src("event-row.css"); ART_CSS=_read_src("artist-page.css"); ART_JS=_read_src("artist-page.js")

# ---- tulis halaman ----
def _w(p,s):
    with open(p,"w",encoding="utf-8") as f: f.write(s)
for l in LANGS:
    d=f"{ROOT}/{l}"; os.makedirs(d,exist_ok=True)
    for f in os.listdir(d):
        if f.endswith(".html"): os.remove(f"{d}/{f}")
    for a in ARTISTS.values(): _w(f"{d}/{a['slug']}.html",artist_page(l,a))
    _w(f"{d}/index.html",artist_index(l))
    if RK_ON: _w(f"{d}/{RK_SLUG[l]}.html",ranking_page(l))

# ---- akar situs: pilih bahasa dari bahasa peramban (localStorage tidak terbagi antar-subdomain) ----
_CSS=("*{box-sizing:border-box}:root{--ink:#1d1d1f;--mute:#6e6e73;--faint:#8e8e93;--line:#d8d8dc;--brand:#0e5a46;--card:#fff;--accent:#E4501A}"
 "body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:#f5f5f7;color:#1d1d1f;"
 "font:16px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}main{max-width:440px;margin:auto;padding:24px;text-align:center}h1{margin:0 0 10px;font-size:22px;line-height:1.3}"
 "main p{margin:0 0 24px;color:#6e6e73;font-size:15px}main nav{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}"
 "main a{padding:12px 22px;border-radius:12px;border:1px solid #0e5a46;color:#0e5a46;text-decoration:none;font-weight:600;font-size:15px}"
 "main a.pri{background:#0e5a46;color:#fff}a:focus-visible{outline:3px solid #34d399;outline-offset:2px}.gf{margin-top:0}"
 "")
_T=TX_ROOT={"id":("Daftar Artis & Pengisi Acara","Daftar artis dan pengisi acara konser dan festival di Indonesia beserta jadwalnya."),
            "en":("Artists & Performers","Artists and performers at concerts and festivals in Indonesia, with their dates.")}
_w(ROOT+"/index.html",f'''<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0E5A46">
<title>{esc(_T["id"][0])} | GoWithDME</title><meta name="description" content="{esc(_T["id"][1])}">
<link rel="canonical" href="{BASE}/id/"><link rel="alternate" hreflang="id" href="{BASE}/id/"><link rel="alternate" hreflang="en" href="{BASE}/en/"><link rel="alternate" hreflang="x-default" href="{BASE}/id/">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml"><style>{_CSS}{FTR_CSS}</style>
<noscript><meta http-equiv="refresh" content="0;url=id/"></noscript>
<script>(function(){{var l=/^id/i.test(navigator.language||"")?"id":"en";location.replace(l+"/"+location.search+location.hash)}})()</script></head>
<body><main><h1>{esc(_T["id"][0])}</h1><p>{esc(_T["id"][1])}</p><nav><a class="pri" href="id/">Bahasa Indonesia</a><a href="en/">English</a></nav></main>{site_footer("id","/id/")}</body></html>
''')

# ---- 404.html (GitHub Pages memakainya untuk alamat yang tidak ada; artis baru muncul setelah sinkron berikutnya) ----
_w(ROOT+"/404.html",f'''<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#0E5A46">
<title>404 | GoWithDME</title><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><style>{_CSS}{FTR_CSS}</style></head>
<body><main><h1 id="h">Halaman artis tidak ditemukan</h1><p id="p">Artis ini belum ada di daftar, atau alamatnya sudah berubah. Halaman artis baru muncul beberapa menit setelah event dengan line-up-nya terbit.</p>
<nav><a class="pri" id="a1" href="/id/">Semua artis</a><a href="{MAIN}/id/">GoWithDME</a></nav></main>
{site_footer("id","/id/")}{site_footer("en","/en/").replace("<footer ","<footer hidden id=\"gf-en\" ",1)}
<script>(function(){{if(/^\\/en(\\/|$)/.test(location.pathname)||(!/^\\/id(\\/|$)/.test(location.pathname)&&!/^id/i.test(navigator.language||""))){{
document.documentElement.lang="en";document.getElementById("h").textContent="Artist page not found";
document.getElementById("p").textContent="This artist is not listed yet, or the address has changed. Artist pages appear a few minutes after an event with their line-up is published.";
var a=document.getElementById("a1");a.textContent="All artists";a.href="/en/";var fi=document.querySelector("footer.gf"),fe=document.getElementById("gf-en");if(fi&&fe){{fi.hidden=true;fe.hidden=false}}}}}})()</script></body></html>
''')

# ---- sitemap.xml dan robots.txt ----
_OLD=(_date.fromisoformat(_NOW)-_tdm(days=30)).isoformat()  # artis yang semua eventnya berakhir >30 hari lalu: halaman tetap ada, tapi keluar dari sitemap
_lms=[(x.get("created_at") or x["event_date"])[:10] for x in EV]
rows=[]
for l in LANGS:
    alt="".join(f'<xhtml:link rel="alternate" hreflang="{x}" href="{BASE}/{x}/"/>' for x in LANGS)
    rows.append(f"<url><loc>{BASE}/{l}/</loc>"+(f"<lastmod>{max(_lms)}</lastmod>" if _lms else "")+f"{alt}</url>")
if RK_ON:
    _ralt="".join(f'<xhtml:link rel="alternate" hreflang="{x}" href="{BASE}/{x}/{RK_SLUG[x]}"/>' for x in LANGS)
    _rlm=max((e.get("created_at") or e["event_date"])[:10] for r in RK for e in r["up"])
    for l in LANGS: rows.append(f"<url><loc>{BASE}/{l}/{RK_SLUG[l]}</loc><lastmod>{_rlm}</lastmod>{_ralt}</url>")
for a in ARTISTS.values():
    if all((x.get("end_date") or x["event_date"])[:10]<_OLD for x in a["events"]): continue
    alt="".join(f'<xhtml:link rel="alternate" hreflang="{x}" href="{BASE}/{x}/{a["slug"]}"/>' for x in LANGS)
    lm=max((x.get("created_at") or x["event_date"])[:10] for x in a["events"])
    ph=(PROF.get(a["slug"]) or {}).get("photo") or ""
    img=f"<image:image><image:loc>{esc(ph)}</image:loc></image:image>" if ph.startswith("https://") else ""
    for l in LANGS: rows.append(f"<url><loc>{BASE}/{l}/{a['slug']}</loc><lastmod>{lm}</lastmod>{alt}{img}</url>")
_w(ROOT+"/sitemap.xml",'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'+f'<xhtml:script src="js/sitemap-view.js?v={VER}" defer="defer"></xhtml:script>'+"".join(rows)+"</urlset>\n")
_w(ROOT+"/robots.txt",f"User-agent: *\nAllow: /\nSitemap: {BASE}/sitemap.xml\n")
print("selesai ->",BASE,"|",len(EV),"event,",len(ARTISTS),"artis,",len(rows),"URL di sitemap")
