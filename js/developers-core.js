/* Logika murni halaman /developers (tanpa DOM, bisa dites dengan node --test). Dipakai js/developers.js. */
(function(root){
"use strict";
var SCOPES=["events:read","mountains:read","artists:read"];
var RE_URL=/^https:\/\/[^\s]{4,200}$/;
var RE_EMAIL=/^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/i;
var RE_CHAN=/^(\+?[0-9][0-9 \-]{7,18}|@[A-Za-z0-9_]{5,32})$/;

/* Cermin aturan api_app_submit di database. Mengembalikan {ok, field, key} (key = kunci teks i18n) atau {ok:true, v:<nilai bersih>}. */
function validate(f){
  var v={
    name:String(f.name==null?"":f.name).trim(),
    url:String(f.url==null?"":f.url).trim(),
    purpose:String(f.purpose==null?"":f.purpose).trim(),
    cname:String(f.cname==null?"":f.cname).trim(),
    email:String(f.email==null?"":f.email).trim().toLowerCase(),
    chan:String(f.chan==null?"":f.chan).trim(),
    est:Number(f.est),
    scopes:(f.scopes||[]).filter(function(s,i,a){return SCOPES.indexOf(s)>=0&&a.indexOf(s)===i})
  };
  if(v.name.length<3||v.name.length>60)return{ok:false,field:"name",key:"dvj_e_name"};
  if(!RE_URL.test(v.url))return{ok:false,field:"url",key:"dvj_e_url"};
  if(v.purpose.length<40||v.purpose.split(/\s+/).length<6)return{ok:false,field:"purpose",key:"dvj_e_purpose_min"};
  if(v.purpose.length>500)return{ok:false,field:"purpose",key:"dvj_e_purpose_max"};
  if(v.cname.length<2||v.cname.length>80)return{ok:false,field:"cname",key:"dvj_e_cname"};
  if(!RE_EMAIL.test(v.email))return{ok:false,field:"email",key:"dvj_e_email"};
  if(!RE_CHAN.test(v.chan))return{ok:false,field:"chan",key:"dvj_e_chan"};
  if(!isFinite(v.est)||Math.floor(v.est)!==v.est||v.est<1||v.est>1000000)return{ok:false,field:"est",key:"dvj_e_est"};
  if(!v.scopes.length)return{ok:false,field:"scopes",key:"dvj_e_scopes"};
  return{ok:true,v:v};
}

/* Status kunci: "active" | "revoked" | "expired". */
function keyState(k,now){
  if(k.revoked_at)return"revoked";
  if(k.expires_at&&new Date(k.expires_at).getTime()<=(now==null?Date.now():now))return"expired";
  return"active";
}
function activeCount(keys,now){return(keys||[]).filter(function(k){return keyState(k,now)==="active"}).length}

/* Hanya aplikasi berstatus approved yang boleh menerbitkan kunci, maksimal 2 kunci aktif (sama dengan api_key_issue). */
function canIssue(app,keys,now){return!!app&&app.status==="approved"&&activeCount(keys,now)<2}

/* Tampilan awalan kunci: db menyimpan 8 karakter setelah gwd_live_. */
function prefixLabel(p){return"gwd_live_"+String(p||"")+"…"}

/* Kunci hanya boleh disalin bila berbentuk gwd_live_ + 48 heks. */
function looksLikeKey(k){return/^gwd_live_[0-9a-f]{48}$/.test(String(k||""))}

var api={SCOPES:SCOPES,validate:validate,keyState:keyState,activeCount:activeCount,canIssue:canIssue,prefixLabel:prefixLabel,looksLikeKey:looksLikeKey};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.IB_DevCore=api;
})(typeof window!=="undefined"?window:globalThis);
