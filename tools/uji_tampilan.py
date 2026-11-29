#!/usr/bin/env python3
"""Uji tampilan (Playwright) pada hasil build: python3 tools/build.py && python3 tools/uji_tampilan.py
Cek 360 & 1000px, terang/gelap, JS hidup/mati: tanpa geser samping, token = situs utama, subjudul Trending utuh, kartu tidak kosong."""
import sys, os, asyncio
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES={"indeks-id":"id/index.html","indeks-en":"en/index.html","artis-id":"id/reality-club.html","artis-en":"en/reality-club.html"}
EXP={"light":{"--bg":"#FFFFFF","--ink":"#0D1110","--line":"#E5E9E7","--brand":"#0E5A46"},"dark":{"--bg":"#0D1110","--ink":"#F1F5F3","--line":"#232C28","--brand":"#34D399"}}
JS='''(E)=>{const cs=getComputedStyle(document.documentElement);const bad=[];
 for(const k in E){const v=cs.getPropertyValue(k).trim().toUpperCase();if(v!==E[k].toUpperCase())bad.push(k+"="+v)}
 const o={sw:document.documentElement.scrollWidth,w:innerWidth,bad,
  bodyBg:getComputedStyle(document.body).backgroundColor,font:getComputedStyle(document.body).fontFamily.split(",")[0]};
 const p=document.querySelector(".ax-trend .ax-h p");if(p){const r=p.getBoundingClientRect();o.subOk=r.left>=0&&r.right<=innerWidth&&p.scrollWidth<=p.clientWidth+1}
 return o}'''
async def run():
    from playwright.async_api import async_playwright
    gagal=0
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for name,path in PAGES.items():
            if not os.path.exists(os.path.join(ROOT,path)): print("LEWAT",path); continue
            for scheme in ("light","dark"):
                for w in (360,1000):
                    for js in (True,False):
                        ctx=await b.new_context(viewport={"width":w,"height":800},color_scheme=scheme,java_script_enabled=js)
                        pg=await ctx.new_page()
                        await pg.route("**/*",lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
                        await pg.goto("file://"+os.path.join(ROOT,path)); await pg.wait_for_timeout(300)
                        if not js:
                            # JS benar-benar mati: cek lewat piksel (warna latar = token --bg) dan lebar tangkapan layar penuh
                            from PIL import Image; import io
                            png=await pg.screenshot(full_page=True); im=Image.open(io.BytesIO(png)).convert("RGB")
                            want=EXP[scheme]["--bg"].lstrip("#"); px="%02X%02X%02X"%im.getpixel((2,im.height-3))
                            ok= px==want and im.width<=w+1
                            if not ok: gagal+=1
                            print(("OK   " if ok else "GAGAL"),name,scheme,w,"nojs","" if ok else f"piksel={px} want={want} lebar={im.width}")
                            await ctx.close(); continue
                        r=await pg.evaluate(JS,EXP[scheme])
                        ok = r["sw"]<=r["w"] and not r["bad"] and r["font"].strip("'\"")=="Plus Jakarta Sans" and r.get("subOk",True)
                        if not ok: gagal+=1
                        print(("OK   " if ok else "GAGAL"),name,scheme,w,"js" if js else "nojs",r if not ok else "")
                        await ctx.close()
        await b.close()
    print("\nSELESAI:", "semua lulus" if not gagal else f"{gagal} gagal"); return gagal

KOMP='''()=>{const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];const o={};
 const th=q("#theme");o.theme=!!th;if(th){const a=document.documentElement.dataset.theme;th.click();o.toggled=document.documentElement.dataset.theme!==a;th.click()}
 const lg=q(".gb .lang");o.lang=lg?lg.getAttribute("href"):null;
 const hb=q(".gb").getBoundingClientRect();o.hdrH=Math.round(hb.height);
 // urutan visual tiap baris event: tanggal sebelum nama sebelum kota (kiri->kanan ATAU atas->bawah)
 o.bad=[];all(".ev").forEach(e=>{const d=e.querySelector(".dt"),t=e.querySelector(".ttl"),c=e.querySelector(".ct");if(!d||!t)return;
  const a=d.getBoundingClientRect(),b=t.getBoundingClientRect();if(!(a.right<=b.left+1||a.bottom<=b.top+1))o.bad.push("tgl-nama:"+(t.textContent||"").slice(0,20));
  if(c){const k=c.getBoundingClientRect();if(!(k.top>=b.bottom-1))o.bad.push("nama-kota:"+(t.textContent||"").slice(0,20))}
  const lh=parseFloat(getComputedStyle(t).lineHeight);if(b.height>lh*2+2)o.bad.push(">2baris:"+(t.textContent||"").slice(0,20))});
 o.nEv=all(".ev").length;o.cta=q(".cta")?q(".cta").getAttribute("href"):null;
 o.tr=all(".ax-tr>li").map(li=>Array.from(li.querySelectorAll(".ev")).filter(e=>e.offsetParent).length);
 o.trH=all(".ax-tr>li").map(li=>Math.round(li.getBoundingClientRect().height));
 o.sw=document.documentElement.scrollWidth;o.w=innerWidth;return o}'''
async def komponen():
    gagal=0
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for name,path in PAGES.items():
            f=os.path.join(ROOT,path)
            if not os.path.exists(f): continue
            html=open(f,encoding="utf-8").read(); idx=name.startswith("indeks")
            for scheme in ("light","dark"):
                for w in (360,1000):
                    ctx=await b.new_context(viewport={"width":w,"height":900},color_scheme=scheme); pg=await ctx.new_page()
                    await pg.route("**/*",lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())  # gagal load: font + Supabase + situs utama diputus
                    await pg.goto("file://"+f); await pg.wait_for_timeout(300)
                    r=await pg.evaluate(KOMP); err=[]
                    if not r["theme"] or not r["toggled"]: err.append("tombol tema tidak bekerja")
                    if r["lang"] is None: err.append("tautan bahasa hilang")
                    if r["bad"]: err.append(r["bad"][:3])
                    if r["sw"]>r["w"]: err.append("geser samping")
                    if idx and w<640 and r["tr"][1:]!=[1,1]: err.append(f"Trending #2/#3 harus 1 event di HP: {r['tr']}")
                    if idx and w<640 and r["trH"][1]>330: err.append(f"kartu Trending #2 terlalu tinggi: {r['trH']}")
                    if not idx and not (r["cta"] and "event?e=" in r["cta"] and "teman=1" in r["cta"]): err.append(f"CTA Cari teman hilang/salah: {r['cta']}")
                    if idx and html.count('class="ax-c"')<300: err.append("kartu indeks tidak lengkap di HTML (SEO)")
                    if err: gagal+=1
                    print(("OK   " if not err else "GAGAL"),"komponen",name,scheme,w,err if err else "")
                    await ctx.close()
        await b.close()
    return gagal
g=asyncio.run(run())+asyncio.run(komponen())
print("\nTOTAL:", "semua lulus" if not g else f"{g} gagal"); sys.exit(1 if g else 0)
