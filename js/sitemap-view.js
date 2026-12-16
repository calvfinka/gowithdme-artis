/* Tampilan sitemap.xml untuk manusia (pengganti XSLT, yang sudah dimatikan Chrome).
   Dipanggil dari sitemap.xml oleh tools/build.py. Crawler tetap membaca XML aslinya. */
(function () {
  "use strict";
  var H = "http://www.w3.org/1999/xhtml", IMG = "http://www.google.com/schemas/sitemap-image/1.1";
  var self = document.currentScript, base = self ? self.src.replace(/js\/sitemap-view\.js.*$/, "") : "/";

  function el(tag, attrs, kids) {
    var n = document.createElementNS(H, tag), k;
    for (k in attrs || {}) n.setAttribute(k, attrs[k]);
    [].concat(kids == null ? [] : kids).forEach(function (c) { n.appendChild(typeof c === "object" ? c : document.createTextNode(String(c))); });
    return n;
  }
  function judul(s) { return s.split("-").map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(" "); }
  function hue(s) { for (var i = 0, t = 0; i < s.length; i++) t += s.charCodeAt(i); return t % 360; }

  var CSS = ":root{color-scheme:light dark;--bg:#fff;--card:#f5f7f6;--ink:#15201c;--mute:#5d6b65;--line:#dfe6e3;--brand:#0e5a46;--on:#fff;--acc:#e4501a}" +
    "@media(prefers-color-scheme:dark){:root{--bg:#101614;--card:#19211e;--ink:#eef3f1;--mute:#9aaaa3;--line:#2a3531;--brand:#3fbf95;--on:#08130f}}" +
    "*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 'Plus Jakarta Sans',system-ui,sans-serif}" +
    "main{max-width:1040px;margin:0 auto;padding:20px 16px 56px}a{color:inherit;text-decoration:none}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--acc);outline-offset:2px}" +
    ".brand{font-weight:800}.brand b{color:var(--acc)}h1{font-size:clamp(28px,7vw,44px);line-height:1.1;letter-spacing:-.03em;margin:18px 0 6px}.sub{margin:0;color:var(--mute)}" +
    ".pages{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.pages a{border:1px solid var(--line);border-radius:999px;padding:8px 14px;font-weight:600;font-size:13px}" +
    ".tools{position:sticky;top:0;z-index:2;background:var(--bg);padding:10px 0;border-bottom:1px solid var(--line)}" +
    ".row{display:flex;gap:8px}input{flex:1;min-width:0;font:inherit;padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:inherit}" +
    "button{font:600 13px inherit;font-family:inherit;border:1px solid var(--line);background:var(--card);color:inherit;border-radius:12px;padding:0 14px;cursor:pointer}button[aria-pressed=true]{background:var(--brand);border-color:var(--brand);color:var(--on)}" +
    ".az{display:flex;gap:4px;overflow-x:auto;margin-top:8px;scrollbar-width:none}.az a{flex:none;width:30px;height:30px;display:grid;place-items:center;border-radius:8px;background:var(--card);font-weight:700;font-size:13px}" +
    "h2{font-size:22px;color:var(--brand);margin:26px 0 12px;scroll-margin-top:110px}" +
    "ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:18px 10px}" +
    ".ph{position:relative;display:grid;place-items:center;aspect-ratio:1;border-radius:16px;overflow:hidden;color:#fff;font-weight:800;font-size:28px;background:linear-gradient(145deg,hsl(var(--h) 48% 36%),hsl(var(--h) 50% 22%))}" +
    ".ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.nm{display:block;margin:8px 0 4px;font-weight:700;line-height:1.3;overflow-wrap:anywhere}" +
    ".lg{display:flex;gap:6px}.lg a{font-size:12px;font-weight:700;border:1px solid var(--line);border-radius:8px;padding:3px 10px;color:var(--brand)}" +
    "[hidden]{display:none!important}.note{color:var(--mute);font-size:12px;margin-top:32px}";

  function run() {
    var urls = [].slice.call(document.getElementsByTagName("url")), artis = {}, pages = [], total = urls.length;
    urls.forEach(function (u) {
      var loc = u.getElementsByTagName("loc")[0]; if (!loc) return;
      var href = loc.textContent, m = /\/(id|en)\/([^\/]*)$/.exec(href); if (!m) return;
      var l = m[1], s = m[2];
      if (!s || s === "paling-sering-manggung" || s === "most-on-stage") {
        pages.push({ href: href, t: (!s ? (l === "id" ? "Semua artis" : "All artists") : (l === "id" ? "Paling sering manggung" : "Most on stage")) }); return;
      }
      var a = artis[s] || (artis[s] = { slug: s, name: judul(s), links: {}, photo: "" });
      a.links[l] = href;
      var im = u.getElementsByTagNameNS(IMG, "loc")[0]; if (im) a.photo = im.textContent;
    });

    fetch(base + "data/artists.json").then(function (r) { return r.json(); }).catch(function () { return {}; }).then(function (prof) {
      var list = Object.keys(artis).map(function (s) { var a = artis[s]; if (prof[s] && prof[s].name) a.name = prof[s].name; return a; });
      list.sort(function (x, y) { return x.name.localeCompare(y.name, "id"); });
      render(list, pages, total);
    });
  }

  function render(list, pages, total) {
    var groups = {}, secs = [], cards = [], az = el("nav", { "class": "az", "aria-label": "Lompat ke huruf" });
    list.forEach(function (a) {
      var c = a.name.normalize("NFKD").replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase();
      c = /[A-Z]/.test(c) ? c : "#";
      (groups[c] = groups[c] || []).push(a);
    });
    Object.keys(groups).sort().forEach(function (c) {
      var id = "h-" + (c === "#" ? "0" : c), ul = el("ul");
      groups[c].forEach(function (a) {
        var main = a.links.id || a.links.en;
        var ini = a.name.split(/\s+/).map(function (w) { return w.charAt(0); }).join("").slice(0, 2).toUpperCase();
        var ph = el("a", { "class": "ph", href: main, style: "--h:" + hue(a.slug), tabindex: "-1", "aria-hidden": "true" }, ini);
        if (a.photo) {
          var img = el("img", { alt: "", loading: "lazy", decoding: "async", src: a.photo });
          img.onerror = function () { this.remove(); };
          ph.appendChild(img);
        }
        var lg = el("span", { "class": "lg" }, Object.keys(a.links).map(function (l) { return el("a", { href: a.links[l], hreflang: l, "aria-label": a.name + " (" + l + ")" }, l.toUpperCase()); }));
        var li = el("li", {}, [ph, el("a", { "class": "nm", href: main }, a.name), lg]);
        cards.push({ li: li, q: a.name.toLowerCase(), photo: !!a.photo });
        ul.appendChild(li);
      });
      az.appendChild(el("a", { href: "#" + id }, c));
      secs.push(el("section", {}, [el("h2", { id: id }, c), ul]));
    });

    var q = el("input", { type: "search", placeholder: "Cari artis…", "aria-label": "Cari artis" });
    var only = el("button", { type: "button", "aria-pressed": "false" }, "Berfoto");
    var info = el("p", { "class": "sub", "aria-live": "polite" });
    function filter() {
      var s = q.value.trim().toLowerCase(), p = only.getAttribute("aria-pressed") === "true", n = 0;
      cards.forEach(function (c) { var ok = c.q.indexOf(s) >= 0 && (!p || c.photo); c.li.hidden = !ok; if (ok) n++; });
      secs.forEach(function (x) { x.hidden = !x.querySelector("li:not([hidden])"); });
      info.textContent = n ? n + " dari " + list.length + " artis · " + total + " URL di sitemap" : "Tidak ada artis yang cocok.";
    }
    q.addEventListener("input", filter);
    only.addEventListener("click", function () { only.setAttribute("aria-pressed", String(only.getAttribute("aria-pressed") !== "true")); filter(); });
    az.addEventListener("click", function (ev) {
      var a = ev.target.closest("a"); if (!a) return;
      ev.preventDefault(); var t = document.getElementById(a.getAttribute("href").slice(1)); if (t) t.scrollIntoView();
    });

    var head = el("head", {}, [
      el("meta", { charset: "utf-8" }), el("meta", { name: "viewport", content: "width=device-width, initial-scale=1" }),
      el("title", {}, "Peta Situs Artis | GoWithDME"),
      el("link", { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" }),
      el("style", {}, CSS)
    ]);
    var body = el("body", {}, el("main", {}, [
      el("a", { "class": "brand", href: base }, ["GoWith", el("b", {}, "DME")]),
      el("h1", {}, "Peta situs artis"), info,
      el("nav", { "class": "pages" }, pages.map(function (p) { return el("a", { href: p.href }, p.t + " · " + (/\/en\//.test(p.href) ? "EN" : "ID")); })),
      el("div", { "class": "tools" }, [el("div", { "class": "row" }, [q, only]), az])
    ].concat(secs, el("p", { "class": "note" }, "Foto artis: Spotify atau unggahan yang sudah disetujui."))));
    document.replaceChild(el("html", { lang: "id" }, [head, body]), document.documentElement);
    filter();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
