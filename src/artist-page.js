/* GoWithDME: halaman artis (/a/<nama>). Di-inline oleh tools/build.py ke setiap halaman artis (id dan en).
   Halaman dibangun statis, jadi status "mendatang / berlangsung / selesai" dihitung saat build dan bisa basi
   sampai sinkron berikutnya. Skrip ini menghitung ulang status memakai tanggal HARI INI di Jakarta (WIB):
   menggeser event yang sudah lewat ke "Event sebelumnya", memperbarui hitung mundur dan angka, lalu menampilkan 3 kartu pertama (sisanya di balik "Lihat Semua").
   Tanpa JavaScript halaman tetap lengkap (HTML dari build). */
(function () {
  "use strict";

  /* ---- inti murni (diuji di tests/artist-page.test.mjs) ---- */
  function ms(d) { var p = d.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  /* s = tanggal mulai, e = tanggal selesai (YYYY-MM-DD), today = hari ini (YYYY-MM-DD) */
  function status(s, e, today) {
    if (!e || e < s) e = s;
    if (e < today) return "ended";
    if (s <= today) return "live";
    return "up";
  }
  function daysUntil(s, today) { return Math.round((ms(s) - ms(today)) / 864e5); }
  function label(st, s, today, L) {
    if (st === "ended") return L.ended;
    if (st === "live") return L.live;
    var n = daysUntil(s, today);
    if (n <= 0) return L.today;
    if (n === 1) return L.tmrw;
    return L["in"].replace("{n}", n);
  }
  /* pisahkan jadi {cur, past}: cur menaik menurut tanggal mulai, past menurun menurut tanggal selesai */
  function split(items, today) {
    var cur = [], past = [];
    items.forEach(function (it) {
      var st = status(it.s, it.e, today);
      (st === "ended" ? past : cur).push({ it: it, st: st });
    });
    cur.sort(function (a, b) { return a.it.s < b.it.s ? -1 : a.it.s > b.it.s ? 1 : 0; });
    past.sort(function (a, b) {
      var x = a.it.e || a.it.s, y = b.it.e || b.it.s;
      return x < y ? 1 : x > y ? -1 : (a.it.s < b.it.s ? 1 : a.it.s > b.it.s ? -1 : 0);
    });
    return { cur: cur, past: past };
  }
  /* file kalender (.ics) untuk event seharian penuh; DTEND eksklusif (hari terakhir + 1). o = {uid,t,s,e,w,u,now} */
  function esc(x) { return String(x || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  function d8(d) { return d.replace(/-/g, ""); }
  function fold(l) { var o = []; while (l.length > 73) { o.push(l.slice(0, 73)); l = " " + l.slice(73); } o.push(l); return o.join("\r\n"); }
  function ics(o) {
    var e = !o.e || o.e < o.s ? o.s : o.e, end = new Date(ms(e) + 864e5).toISOString().slice(0, 10);
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GoWithDME//Artis//ID", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", "UID:" + o.uid, "DTSTAMP:" + o.now,
      "DTSTART;VALUE=DATE:" + d8(o.s), "DTEND;VALUE=DATE:" + d8(end), "SUMMARY:" + esc(o.t)];
    if (o.w) L.push("LOCATION:" + esc(o.w));
    if (o.u) L.push("URL:" + o.u, "DESCRIPTION:" + esc(o.u));
    L.push("END:VEVENT", "END:VCALENDAR");
    return L.map(fold).join("\r\n") + "\r\n";
  }
  var core = { status: status, daysUntil: daysUntil, label: label, split: split, ics: ics };
  if (typeof globalThis !== "undefined") globalThis.GWM_Artist = core;
  if (typeof document === "undefined") return;

  /* ---- bagian DOM ---- */
  var m = document.getElementById("m");
  if (!m) return;
  var today;
  try {
    today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch (e) { return; }
  if (!/^\d{4}-\d\d-\d\d$/.test(today)) return;

  var d = m.dataset;
  var L = { ended: d.lEnded, live: d.lLive, today: d.lToday, tmrw: d.lTmrw, "in": d.lIn };
  var up = document.getElementById("up"), pa = document.getElementById("pa");
  if (!up || !pa) return;
  var lis = [].slice.call(m.querySelectorAll("li.ev[data-s]"));
  var byEl = [];
  var items = lis.map(function (li, i) { byEl[i] = li; return { i: i, s: li.dataset.s, e: li.dataset.e }; });
  var r = split(items, today);

  function paint(li, st) { li.setAttribute("data-st", st); }
  r.cur.forEach(function (x) { var li = byEl[x.it.i]; paint(li, x.st); up.appendChild(li); });
  r.past.forEach(function (x) { var li = byEl[x.it.i]; paint(li, "ended"); pa.appendChild(li); });

  function $(id) { return document.getElementById(id); }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }
  var nx0 = $("nx"), tot = r.cur.length + (nx0 && status(nx0.dataset.s, nx0.dataset.e, today) !== "ended" ? 1 : 0);   // event "berikutnya" ada di kartu sorot, bukan di daftar
  show("sec-up", r.cur.length > 0);
  show("sec-pa", r.past.length > 0);
  show("noup", tot === 0);
  var n1 = $("n-up"), n2 = $("n-pa"), n3 = $("st-up");
  if (n1) n1.textContent = tot;
  if (n2) n2.textContent = r.past.length;
  if (n3) n3.textContent = tot;

  /* Daftar manggung ringkas: tampil CAP kartu pertama, sisanya di balik tombol "Lihat Semua".
     Tanpa JavaScript semua kartu tetap terlihat (HTML dari build). */
  var CAP = 3;
  function cap(list, btn) {
    var kids = [].slice.call(list.children), n = kids.length;
    kids.forEach(function (li, i) { if (i >= CAP) li.setAttribute("data-x", ""); else li.removeAttribute("data-x"); });
    if (!btn) return;
    if (n <= CAP + 1) { list.classList.remove("cap", "open"); btn.hidden = true; return; }   // cuma 1 yang tersisa: tampilkan saja
    var open = list.classList.contains("open");
    list.classList.add("cap");
    btn.hidden = false;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.textContent = open ? d.lLess : d.lAll.replace("{n}", n);
    if (!btn._on) {
      btn._on = true;
      btn.addEventListener("click", function () {
        var o = list.classList.toggle("open");
        btn.setAttribute("aria-expanded", o ? "true" : "false");
        btn.textContent = o ? d.lLess : d.lAll.replace("{n}", list.children.length);
      });
    }
  }
  cap(up, $("up-all")); cap(pa, $("pa-all"));

  /* kartu "Penampilan berikutnya" (dari build): sembunyikan bila sudah lewat, segarkan hitung mundur */
  var nx = $("nx");
  if (nx) {
    var nst = status(nx.dataset.s, nx.dataset.e, today), np = $("nx-st");
    if (nst === "ended") nx.hidden = true;
    else if (np) { np.className = "pill st-" + nst; np.textContent = label(nst, nx.dataset.s, today, L); }
  }

  /* Pemutar Spotify: link Spotify artis (diisi js/artis-edit.js ke #hlinks dari database) dipakai untuk menyematkan player.
     Browser memblokir audio otomatis tanpa sentuhan, jadi pengunjung cukup menekan play sekali. Tanpa link Spotify artis: tidak tampil. */
  var hl = $("hlinks"), hero = m.querySelector(".hero");
  var spBusy = false;
  function spotify() {
    if (!hl || !hero || $("sp") || spBusy) return;
    var a = hl.querySelector('a[href*="open.spotify.com"]'), mt = a && /open\.spotify\.com\/(?:intl-[a-z]+\/)?artist\/([A-Za-z0-9]+)/.exec(a.href);
    if (!mt) return;
    function pasang() {
      if ($("sp")) return;
      var dark = document.documentElement.getAttribute("data-theme") === "dark", en = /^en/i.test(document.documentElement.lang);
      var sec = document.createElement("section"); sec.id = "sp"; sec.className = "sp";
      var f = document.createElement("iframe");
      f.src = "https://open.spotify.com/embed/artist/" + mt[1] + "?utm_source=generator" + (dark ? "&theme=0" : "");
      f.title = en ? "Listen on Spotify" : "Dengarkan di Spotify"; f.loading = "lazy"; f.height = "152"; f.allow = "encrypted-media; clipboard-write";
      sec.appendChild(f);
      /* Bilah bawah pemutar: perluas ke daftar lagu populer (tinggi 352 = tampilan daftar lagu Spotify), catatan putar penuh, dan tautan buka di aplikasi. */
      var bar = document.createElement("div"); bar.className = "sp-bar";
      var more = document.createElement("button"); more.type = "button"; more.className = "sp-more"; more.setAttribute("aria-expanded", "false");
      var tOpen = en ? "Show popular songs" : "Tampilkan lagu populer", tShut = en ? "Show less" : "Ciutkan";
      more.textContent = tOpen;
      more.addEventListener("click", function () {
        var ex = sec.classList.toggle("sp-ex");
        f.height = ex ? "352" : "152"; more.setAttribute("aria-expanded", ex ? "true" : "false"); more.textContent = ex ? tShut : tOpen;
      });
      var app = document.createElement("a"); app.className = "sp-app"; app.href = a.href; app.target = "_blank"; app.rel = "noopener";
      app.textContent = en ? "Open in Spotify" : "Buka di Spotify";
      var note = document.createElement("p"); note.className = "sp-note";
      note.textContent = en ? "Log in to Spotify in this browser to play full songs. Without logging in, you hear 30-second previews."
                            : "Masuk ke Spotify di browser ini untuk memutar lagu penuh. Tanpa masuk, yang terdengar cuplikan 30 detik.";
      bar.appendChild(more); bar.appendChild(app); sec.appendChild(bar); sec.appendChild(note);
      hero.insertAdjacentElement("afterend", sec);
      /* Kartu "Penampilan berikutnya": tautan lompat ke pemutar, agar penonton bisa mendengarkan dulu sebelum membeli tiket. */
      var nxb = document.querySelector("#nx:not([hidden]) .nx-b");
      if (nxb && !nxb.querySelector(".nx-sp")) {
        var ls = document.createElement("a"); ls.className = "nx-sp"; ls.href = "#sp";
        ls.textContent = en ? "Listen before you go" : "Dengarkan dulu sebelum nonton";
        ls.addEventListener("click", function (ev) {
          ev.preventDefault();
          var rm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
          sec.scrollIntoView({ behavior: rm ? "auto" : "smooth", block: "center" });
        });
        nxb.appendChild(ls);
      }
    }
    /* Cek dulu lewat oEmbed resmi Spotify: bila ID artis tidak ada (404/400) pemutar tidak ditampilkan, daripada pengunjung melihat "Page not found".
       Gagal jaringan / diblokir -> tetap tampil seperti biasa (hanya penolakan tegas dari Spotify yang menyembunyikan). */
    if (!window.fetch) { pasang(); return; }
    spBusy = true;
    fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent("https://open.spotify.com/artist/" + mt[1])).then(function (r) {
      spBusy = false; if (r.status === 404 || r.status === 400) return; pasang();
      if (r.ok) r.json().then(function (j) {
        var av = $("av"), img = new Image(); if (!av || !j.thumbnail_url) return;
        img.alt = "Spotify"; img.onload = function () {
          if (av.querySelector("img")) return;
          var l = document.createElement("a"); l.href = a.href; l.target = "_blank"; l.rel = "noopener"; l.style.cssText = "display:block;width:100%;height:100%";
          l.appendChild(img); av.textContent = ""; av.appendChild(l); av.classList.add("has"); av.removeAttribute("aria-hidden");
        }; img.src = j.thumbnail_url;
      }, function () {});
    }, function () { spBusy = false; pasang(); });
  }
  /* Ikon link: satu per platform (x.com = twitter.com, dst); sisanya disembunyikan di balik tombol "+n". */
  function pkey(a) {
    var h = (a.hostname || "").replace(/^www\./, "").replace(/^(m|music|open)\./, "");
    return /^(x|twitter)\.com$/.test(h) ? "x" : /^(youtube\.com|youtu\.be)$/.test(h) ? "youtube" : /^(instagram\.com|instagr\.am)$/.test(h) ? "instagram" : /^(spotify\.com|spotify\.link)$/.test(h) ? "spotify" : /^(apple\.com|itunes\.apple\.com)$/.test(h) ? "applemusic" : h;
  }
  function tidy() {
    if (hl.dataset.t) return; hl.dataset.t = "1";
    var seen = {}, extra = [];
    [].slice.call(hl.children).forEach(function (a) { var k = pkey(a); if (seen[k]) extra.push(a); else seen[k] = 1; });
    if (!extra.length) return;
    extra.forEach(function (a) { a.hidden = true; });
    var b = document.createElement("button"); b.type = "button"; b.className = "lg gen mo"; b.textContent = "+" + extra.length; b.title = d.lMore || "";
    b.addEventListener("click", function () { extra.forEach(function (a) { a.hidden = false; }); b.remove(); });
    hl.appendChild(b);
  }
  function onLinks() { if (!hl.children.length) return false; spotify(); tidy(); return true; }
  if (hl && !onLinks() && window.MutationObserver) { var mo = new MutationObserver(function () { if (onLinks()) mo.disconnect(); }); mo.observe(hl, { childList: true }); }

  /* Tambah ke kalender (.ics) */
  var cal = $("cal");
  if (cal && window.Blob && window.URL) {
    cal.hidden = false;
    cal.addEventListener("click", function () {
      var c = cal.dataset, txt = ics({ uid: c.id + "@artis.gowithdme.com", t: c.t, s: c.s, e: c.e, w: c.w, u: c.u, now: new Date().toISOString().replace(/[-:]|\.\d{3}/g, "") });
      var url = URL.createObjectURL(new Blob([txt], { type: "text/calendar;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = c.id + ".ics"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    });
  }

  /* Menu lompat: tautan Profil muncul saat profil terisi; bagian yang sedang dilihat ditandai. */
  var pr = $("prof"), jp = $("j-p"), js = $("j-s");
  function syncJ() { if (jp && pr) jp.hidden = pr.hidden; if (js && nx0 && nx0.hidden) js.setAttribute("href", "#sec-up"); }
  syncJ(); if (pr && window.MutationObserver) new MutationObserver(syncJ).observe(pr, { attributes: true, attributeFilter: ["hidden"] });
  var jl = [].slice.call(m.querySelectorAll(".jump a"));
  if (jl.length && window.IntersectionObserver) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (!en.isIntersecting) return; jl.forEach(function (a) { a.removeAttribute("aria-current"); if (a.getAttribute("href") === "#" + en.target.id) a.setAttribute("aria-current", "true"); }); });
    }, { rootMargin: "-25% 0px -65% 0px" });
    jl.forEach(function (a) { var t = $(a.getAttribute("href").slice(1)); if (t) io.observe(t); });
  }

  var pill = $("pill");
  if (r.cur.length) {
    if (pill) { pill.className = "pill st-" + r.cur[0].st; pill.textContent = label(r.cur[0].st, r.cur[0].it.s, today, L); }
  } else if (pill) { pill.className = "pill st-none"; pill.textContent = d.lNone; }
  /* Tombol Bagikan: Web Share bila ada (HP), kalau tidak salin tautan. Tersembunyi bila tidak didukung. */
  var sh = $("share");
  if (sh && (navigator.share || (navigator.clipboard && navigator.clipboard.writeText))) {
    sh.hidden = false;
    sh.addEventListener("click", function () {
      var url = location.href.split("#")[0];
      if (navigator.share) { navigator.share({ title: document.title, url: url }).catch(function () {}); return; }
      navigator.clipboard.writeText(url).then(function () {
        var tx = sh.lastChild, old = tx.textContent; tx.textContent = sh.dataset.copied;
        setTimeout(function () { tx.textContent = old; }, 1800);
      }).catch(function () {});
    });
  }
})();
