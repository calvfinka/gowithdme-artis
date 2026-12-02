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
  var core = { status: status, daysUntil: daysUntil, label: label, split: split };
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
  show("sec-up", r.cur.length > 0);
  show("sec-pa", r.past.length > 0);
  show("noup", r.cur.length === 0);
  var n1 = $("n-up"), n2 = $("n-pa"), n3 = $("st-up");
  if (n1) n1.textContent = r.cur.length;
  if (n2) n2.textContent = r.past.length;
  if (n3) n3.textContent = r.cur.length;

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
  function spotify() {
    if (!hl || !hero || $("sp")) return;
    var a = hl.querySelector('a[href*="open.spotify.com"]'), mt = a && /open\.spotify\.com\/(?:intl-[a-z]+\/)?artist\/([A-Za-z0-9]+)/.exec(a.href);
    if (!mt) return;
    var dark = document.documentElement.getAttribute("data-theme") === "dark", en = /^en/i.test(document.documentElement.lang);
    var sec = document.createElement("section"); sec.id = "sp"; sec.className = "sp";
    var f = document.createElement("iframe");
    f.src = "https://open.spotify.com/embed/artist/" + mt[1] + "?utm_source=generator" + (dark ? "&theme=0" : "");
    f.title = en ? "Listen on Spotify" : "Dengarkan di Spotify"; f.loading = "lazy"; f.height = "152"; f.allow = "encrypted-media; clipboard-write";
    sec.appendChild(f); hero.insertAdjacentElement("afterend", sec);
  }
  if (hl) { spotify(); if (!$("sp") && window.MutationObserver) { var mo = new MutationObserver(function () { spotify(); if ($("sp")) mo.disconnect(); }); mo.observe(hl, { childList: true }); } }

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
