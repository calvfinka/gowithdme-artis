/* GoWithDME: indeks artis (/a/). Cari, filter huruf, urutan. Semua kartu sudah ada di HTML (bisa dibaca bot);
   skrip ini hanya menyembunyikan/mengurutkan ulang. URL tidak diubah. */
(function(){
  var root=document.getElementById("ax"); if(!root) return;
  var grid=root.querySelector(".ax-grid"), q=document.getElementById("ax-q"),
      empty=document.getElementById("ax-empty"), cnt=document.getElementById("ax-count");
  function fold(s){return (s.normalize?s.normalize("NFD").replace(/[\u0300-\u036f]/g,""):s).toLowerCase()}
  function compact(s){return s.replace(/[^a-z0-9]+/g,"")}
  var col=window.Intl&&Intl.Collator?new Intl.Collator("en",{numeric:true,sensitivity:"base"}):null;
  var PAGE=24, more=document.getElementById("ax-more"), foot=document.getElementById("ax-foot"), info=document.getElementById("ax-info"), upBtn=document.getElementById("ax-up");
  var items=[].map.call(grid.children,function(el){
    var n=fold(el.querySelector(".ax-n").textContent);
    return {el:el,n:n,c:compact(n),l:el.getAttribute("data-l"),t:el.hasAttribute("data-t"),u:el.hasAttribute("data-u")};
  });
  var byName=items.slice().sort(function(a,b){
    var x=a.c||a.n,y=b.c||b.n; return col?col.compare(x,y):(x<y?-1:x>y?1:0);
  });
  var st={q:"",l:"",s:"e",u:false,lim:PAGE}, timer;
  function press(box,attr,val){
    [].forEach.call(box.querySelectorAll("button"),function(b){b.setAttribute("aria-pressed",String(b.getAttribute(attr)===val))});
  }
  function order(){
    var f=document.createDocumentFragment();
    (st.s==="a"?byName:items).forEach(function(it){f.appendChild(it.el)});
    grid.appendChild(f);
  }
  /* Daftar ditampilkan bertahap (PAGE kartu, lalu "Tampilkan lagi") supaya halaman tidak memanjang; semua kartu tetap ada di HTML untuk bot.
     Tanpa JS semua kartu tampil. Setiap ganti cari/huruf/urutan/filter, batas kembali ke PAGE. */
  function apply(){
    var term=fold(st.q.trim()), ct=compact(term), words=term?term.split(/\s+/):[], def=!term&&!st.l&&st.s==="e"&&!st.u, total=0, vis=0, rest;
    (st.s==="a"?byName:items).forEach(function(it){
      var ok=(!st.l||it.l===st.l)&&(!st.u||it.u)&&(!term||(ct&&it.c.indexOf(ct)>-1)||words.every(function(w){return it.n.indexOf(w)>-1}));
      if(!ok){it.el.hidden=true; return}
      if(def&&it.t){it.el.hidden=false; return} /* salinan Trending: disembunyikan CSS, tidak dihitung */
      total++;
      if(total<=st.lim){it.el.hidden=false; vis++} else it.el.hidden=true;
    });
    root.classList.toggle("ax-def",def);
    cnt.textContent=(total===1?root.getAttribute("data-f1"):root.getAttribute("data-fn")).replace("{n}",total);
    rest=total-vis; foot.hidden=rest<=0;
    if(rest>0){
      more.textContent=root.getAttribute("data-more").replace("{n}",Math.min(PAGE,rest));
      info.textContent=root.getAttribute("data-showing").replace("{a}",vis).replace("{b}",total);
    }
    empty.hidden=total>0;
  }
  q.addEventListener("input",function(){
    clearTimeout(timer); timer=setTimeout(function(){st.q=q.value; st.lim=PAGE; apply()},90);
  });
  root.querySelector(".ax-az").addEventListener("click",function(e){
    var b=e.target.closest("button"); if(!b) return;
    st.l=b.getAttribute("data-l"); st.lim=PAGE; press(this,"data-l",st.l); apply();
  });
  root.querySelector(".ax-sort").addEventListener("click",function(e){
    var b=e.target.closest("button"); if(!b||b.getAttribute("data-s")===st.s) return;
    st.s=b.getAttribute("data-s"); st.lim=PAGE; press(this,"data-s",st.s); order(); apply();
  });
  upBtn.addEventListener("click",function(){
    st.u=!st.u; st.lim=PAGE; upBtn.setAttribute("aria-pressed",String(st.u)); apply();
  });
  more.addEventListener("click",function(){st.lim+=PAGE; apply()});
  document.getElementById("ax-reset").addEventListener("click",function(){
    st={q:"",l:"",s:"e",u:false,lim:PAGE}; q.value=""; upBtn.setAttribute("aria-pressed","false");
    press(root.querySelector(".ax-az"),"data-l",""); press(root.querySelector(".ax-sort"),"data-s","e");
    order(); apply(); q.focus();
  });
  apply(); /* batas awal berlaku sejak halaman dibuka */

  /* Foto 3 artis Trending. Inisial sudah ada di HTML; foto hanya menggantikan bila artis punya foto utama yang sudah disetujui.
     Satu permintaan untuk ketiganya, disimpan 10 menit di sessionStorage. Gagal apa pun = inisial tetap tampil. */
  (function(){
    var sb=root.getAttribute("data-sb"), key=root.getAttribute("data-k"), cards=[].slice.call(root.querySelectorAll(".ax-t[data-slug]"));
    if(!sb||!key||!cards.length||!window.fetch) return;
    var slugs=cards.map(function(c){return c.getAttribute("data-slug")}), CK="gwm-ax-foto2", map=null;
    function put(){
      cards.forEach(function(c){
        var url=map&&map[c.getAttribute("data-slug")], av=c.querySelector(".ax-av"); if(!url||!av) return;
        var img=new Image(); img.alt=""; img.decoding="async"; img.referrerPolicy="no-referrer";
        img.onload=function(){av.appendChild(img); requestAnimationFrame(function(){img.className="in"})};
        img.src=url;
      });
    }
    try{var c0=JSON.parse(sessionStorage.getItem(CK)||"null"); if(c0&&c0.k===slugs.join(",")&&Date.now()-c0.t<6e5){map=c0.m; put(); return}}catch(e){}
    fetch(sb+"/rest/v1/artists?slug=in.("+slugs.map(encodeURIComponent).join(",")+")&select="+encodeURIComponent("slug,artist_photos(storage_path,is_main),artist_spotify_photo(image_url)"),
      {headers:{apikey:key,Accept:"application/json"}})
      .then(function(r){if(!r.ok) throw 0; return r.json()})
      .then(function(rows){
        map={}; (rows||[]).forEach(function(a){
          var sp=[].concat(a.artist_spotify_photo||[])[0], m=(a.artist_photos||[]).filter(function(p){return p.is_main})[0];
          if(sp&&sp.image_url) map[a.slug]=sp.image_url; else if(m) map[a.slug]=sb+"/storage/v1/object/public/artist-photos/"+String(m.storage_path).split("/").map(encodeURIComponent).join("/");
        });
        try{sessionStorage.setItem(CK,JSON.stringify({t:Date.now(),k:slugs.join(","),m:map}))}catch(e){}
        put();
      }).catch(function(){});
  })();
})();
