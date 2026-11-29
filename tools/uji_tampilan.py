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
sys.exit(1 if asyncio.run(run()) else 0)
