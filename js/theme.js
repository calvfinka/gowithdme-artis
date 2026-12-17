/* Tema terang/gelap. Dimuat di <head> supaya tidak berkedip. Default selalu terang; pilihan gelap pengunjung diingat. */
(function(){
  var K="gwm-theme",root=document.documentElement,pref=null;
  try{pref=localStorage.getItem(K)}catch(e){}
  function set(t,save){root.setAttribute("data-theme",t);if(save){try{localStorage.setItem(K,t)}catch(e){}}}
  set(pref==="dark"?"dark":"light");
  document.addEventListener("DOMContentLoaded",function(){
    [].forEach.call(document.querySelectorAll("#theme,#mmTheme"),function(b){
      b.addEventListener("click",function(){set(root.getAttribute("data-theme")==="dark"?"light":"dark",true)});
    });
  });
})();

/* Pelacak kunjungan untuk Panel Admin > Statistik > Situs Lain */
;(function(){
  try{
    if(window.__gwmTrack)return;window.__gwmTrack=1;var site="artis";
    var url="https://jhqkylnqvhrljpaknjcg.supabase.co",key="sb_publishable_WEpourxfk4IKga2XyxKucQ_hkmxuJnY";
    if(!site||!url||!key)return;
    if(navigator.doNotTrack==="1"||window.doNotTrack==="1")return;
    try{if(localStorage.getItem("gwm_notrack")==="1")return}catch(e){}
    var vid="";try{vid=localStorage.getItem("gwm_sv")||"";if(!/^[A-Za-z0-9_-]{8,40}$/.test(vid)){vid=(Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2)+Date.now().toString(36)).slice(0,22);localStorage.setItem("gwm_sv",vid)}}catch(e){return}
    var w=window.innerWidth||1024,device=w<600?"mobile":w<1024?"tablet":"desktop",lang=(navigator.language||"").slice(0,2).toLowerCase(),ref="";
    try{if(document.referrer){var h=new URL(document.referrer).hostname;if(h!==location.hostname)ref=h}}catch(e){}
    function send(kind,target){
      try{var p=(location.pathname||"/").slice(0,200);if(p.charAt(0)!=="/")p="/"+p;
        fetch(url+"/rest/v1/rpc/site_track",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json",apikey:key,Authorization:"Bearer "+key},
          body:JSON.stringify({p_site:site,p_kind:kind,p_path:p,p_target:target||null,p_vid:vid,p_device:device,p_lang:lang||null,p_ref:ref||null})}).catch(function(){})}catch(e){}}
    send("view");
    var last="",lastAt=0;
    document.addEventListener("click",function(ev){
      try{var el=ev.target&&ev.target.closest?ev.target.closest("[data-track],a[href]"):null;if(!el)return;var t=el.getAttribute("data-track");
        if(!t){var a=el.tagName==="A"?el:null;if(!a)return;var u=new URL(a.href,location.href);if(!/^https?:$/.test(u.protocol)||u.hostname===location.hostname)return;t="keluar: "+u.hostname}
        var now=Date.now();if(t===last&&now-lastAt<1500)return;last=t;lastAt=now;send("click",t)}catch(e){}
    },true);
  }catch(e){}
})();
