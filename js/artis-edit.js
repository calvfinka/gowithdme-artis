/* GoWithDME Direktori Artis: profil dari database + usul edit, foto, dan laporan oleh publik (supabase/schema_artis.sql).
   Halaman artis tetap statis dan lengkap tanpa skrip ini. Skrip ini hanya MENAMBAH bagian "Profil".
   Membaca: anon (hanya data yang sudah disetujui admin). Menulis: wajib login, selalu masuk antrean (tidak langsung tayang).
   Inti murni (parseList, toText, errKey) diuji di tests/artis-edit.test.mjs. */
(function () {
  "use strict";
  var CFG = { url: "https://jhqkylnqvhrljpaknjcg.supabase.co", key: "sb_publishable_WEpourxfk4IKga2XyxKucQ_hkmxuJnY" };
  /* 8 nilai platform di database: 6 platform + Linktree + situs lain (website). Apple Music butuh supabase/patch_artis_apple_music.sql. */
  var PLAT = ["instagram", "spotify", "youtube", "tiktok", "x", "applemusic", "linktree", "website"], LISTS = ["links", "members", "alias", "songs", "discography"];
  var JENIS = ["single", "ep", "album", "kolaborasi", "lainnya"];
  /* Ikon link resmi: logo asli dari logo.dev (PNG 128). logo.dev biasanya meminta kunci publik (pk_...); isi di sini bila punya.
     Kosong = tanpa token. Bila logo.dev gagal dimuat, dipakai Simple Icons berwarna, lalu ikon tautan bawaan. */
  var LOGO_TOKEN = "";
  var FIELDS = ["bio_singkat", "genre", "kota_asal", "label", "nama_asli", "nama_panggung", "tahun_aktif_mulai", "tahun_aktif_selesai", "links", "members", "alias", "songs", "discography"];
  var MAXLEN = { nama_panggung: 80, nama_asli: 120, genre: 80, kota_asal: 80, label: 80, bio_singkat: 500 };

  /* ---------- inti murni ---------- */
  function trim(s) { return String(s == null ? "" : s).trim(); }
  function lines(t) { return String(t == null ? "" : t).split(/\r?\n/).map(trim).filter(Boolean); }
  function yr(s) { s = trim(s); return /^\d{4}$/.test(s) ? +s : null; }
  /* Satu baris link -> [_, platform, url, "utama"|undefined] atau null. Platform boleh ditulis, boleh dideteksi dari alamatnya. */
  var SHORT = /(^|\.)(bit\.ly|tinyurl\.com|goo\.gl|t\.co|s\.id|cutt\.ly|rebrand\.ly|is\.gd|ow\.ly|shorturl\.at|tiny\.cc|buff\.ly|lnkd\.in|rb\.gy|t\.ly)$/;
  /* Alamat https -> platform, dikenali HANYA dari alamatnya (label yang diketik pengunjung tidak dipakai). Tidak valid -> null. */
  function detectLink(url) {
    var host = ((/^https:\/\/([^\/?#]+)/i.exec(url) || [])[1] || "").toLowerCase(), d;
    d = /(^|\.)(instagram\.com|instagr\.am)$/.test(host) ? "instagram" : /(^|\.)(spotify\.com|spotify\.link|spoti\.fi)$/.test(host) ? "spotify"
      : /(^|\.)(youtube\.com|youtu\.be)$/.test(host) ? "youtube" : /(^|\.)tiktok\.com$/.test(host) ? "tiktok" : /(^|\.)(x\.com|twitter\.com)$/.test(host) ? "x"
      : /(^|\.)(music\.apple\.com|itunes\.apple\.com)$/.test(host) ? "applemusic"
      : /(^|\.)linktr\.ee$/.test(host) ? "linktree" : /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host) ? "website" : "";
    if (d === "website" && SHORT.test(host)) return null; /* link pendek menyembunyikan tujuan asli */
    if (!d || url.length > 300) return null;
    return d;
  }
  /* Semua alamat http(s):// dalam satu baris (tanda baca di ujung akibat salin-tempel dibuang). */
  var URLRE = /https?:\/\/[^\s<>"'` ​-‍﻿]+/gi;
  function urlsIn(l) { return (String(l).match(URLRE) || []).map(function (u) { return u.replace(/[)\]}>.,;:!?*]+$/, ""); }); }
  /* Teks baris -> daftar objek. Gagal -> {ok:false,line:n}. */
  function parseList(field, text) {
    var ls = lines(text), out = [], i, p, m, st, seen = {}, skipped = [];
    for (i = 0; i < ls.length; i++) {
      if (field === "links") {
        /* Hanya baris yang memuat alamat (http/https) yang dibaca. Judul, ====, label "Instagram:", dan teks lain diabaikan diam-diam.
           Satu baris aneh (atau yang error) hanya dilewati, tidak menggagalkan yang lain. */
        try {
          var found = urlsIn(ls[i]), j;
          if (!found.length) continue;
          var prim = found.length === 1 && /\b(utama|primary)\b/i.test(ls[i].replace(found[0], " "));
          for (j = 0; j < found.length; j++) {
            var pf = /^https:\/\//i.test(found[j]) ? detectLink(found[j]) : null; /* http:// (tanpa s) ditolak */
            var kk = pf && pf + " " + found[j].toLowerCase().replace(/\/+$/, ""), pk = "P " + pf;
            if (!pf || seen[kk] || out.length >= 10) { skipped.push({ line: i + 1, text: ls[i].slice(0, 60) }); continue; }
            seen[kk] = 1; var isP = prim && !seen[pk]; if (isP) seen[pk] = 1;
            out.push({ platform: pf, url: found[j], is_primary: isP });
          }
        } catch (er) { skipped.push({ line: i + 1, text: String(ls[i]).slice(0, 60) }); }
      } else if (field === "members") {
        p = ls[i].split("|").map(trim); st = (p[4] || "aktif").toLowerCase();
        if (!p[0] || ["aktif", "keluar", "hiatus"].indexOf(st) < 0) return { ok: false, line: i + 1 };
        if ((p[2] && yr(p[2]) === null) || (p[3] && yr(p[3]) === null)) return { ok: false, line: i + 1 };
        if (p[2] && p[3] && yr(p[3]) < yr(p[2])) return { ok: false, line: i + 1 };
        out.push({ nama: p[0], peran: p[1] || null, tahun_masuk: p[2] ? yr(p[2]) : null, tahun_keluar: p[3] ? yr(p[3]) : null, status: st });
      } else if (field === "alias") {
        p = ls[i].split("|").map(trim);
        if (!p[0] || seen[p[0].toLowerCase()]) return { ok: false, line: i + 1 };
        seen[p[0].toLowerCase()] = 1;
        out.push({ nama_lain: p[0], keterangan: p[1] || null });
      } else if (field === "discography") {
        p = ls[i].split("|").map(trim); st = (p[1] || "single").toLowerCase();
        if (!p[0] || JENIS.indexOf(st) < 0 || (p[2] && !yrOk(p[2])) || (p[3] || "").length > 200 || out.length >= 30) return { ok: false, line: i + 1 };
        out.push({ judul: p[0], jenis: st, tahun: p[2] ? yr(p[2]) : null, catatan: p[3] || null });
      } else {
        p = ls[i].replace(/^\d+[.)]\s*/, "");
        if (!p) return { ok: false, line: i + 1 };
        out.push({ judul: p });
      }
    }
    if (field === "links" && ls.length && !out.length) return { ok: false, line: skipped.length ? skipped[0].line : 1 }; /* tidak ada satu pun link yang sah */
    if (field === "links" && skipped.length) return { ok: true, arr: out, skipped: skipped };
    return { ok: true, arr: out };
  }
  /* Daftar dari database -> teks baris (kebalikan parseList). */
  function toText(field, rows) {
    rows = (rows || []).slice();
    if (field === "songs") rows.sort(function (a, b) { return a.urutan - b.urutan; });
    return rows.map(function (x) {
      if (field === "links") return x.platform + " " + x.url + (x.is_primary ? " utama" : "");
      if (field === "members") return [x.nama, x.peran || "", x.tahun_masuk || "", x.tahun_keluar || "", x.status || "aktif"].join(" | ");
      if (field === "alias") return x.nama_lain + (x.keterangan ? " | " + x.keterangan : "");
      if (field === "discography") return [x.judul, x.jenis || "single", x.tahun || "", x.catatan || ""].join(" | ");
      return x.judul;
    }).join("\n");
  }
  /* Pesan error database/Auth -> kunci pesan. */
  function errKey(e) {
    var m = (e && e.message) || String(e || ""), c = e && e.code;
    var codes = ["tidak_ada_perubahan", "terlalu_banyak_pengajuan", "terlalu_banyak_antrean", "terlalu_banyak_laporan", "link_tidak_valid", "item_tidak_valid",
      "json_invalid", "terlalu_banyak_item", "tahun_tidak_valid", "bio_terlalu_panjang", "teks_terlalu_panjang", "nama_kosong", "sudah_diproses", "path_bukan_milikmu", "file_not_found", "artist_not_found"];
    for (var i = 0; i < codes.length; i++) if (m.indexOf(codes[i]) > -1) return codes[i];
    if (c === "23505" || /duplicate key/i.test(m)) return "duplikat";
    if (/Invalid login credentials/i.test(m)) return "login_salah";
    if (/Email not confirmed/i.test(m)) return "email_belum";
    if (/already registered|already been registered/i.test(m)) return "sudah_daftar";
    if (/row-level security|42501|permission denied|JWT/i.test(m)) return "izin";
    if (/Failed to fetch|NetworkError|cdn/i.test(m)) return "jaringan";
    if (/mime|not supported|too large|exceeded/i.test(m)) return "file_ditolak";
    return "umum";
  }
  /* Item daftar lama yang tidak ada lagi di daftar baru (untuk peringatan "ini menghapus"). */
  function removedItems(field, oldRows, newArr) {
    function key(x) {
      var k = field === "links" ? x.platform + " " + x.url : field === "members" ? x.nama : field === "alias" ? x.nama_lain : field === "discography" ? x.judul + " " + x.jenis : x.judul;
      return String(k || "").toLowerCase();
    }
    var have = {}; (newArr || []).forEach(function (x) { have[key(x)] = 1; });
    return (oldRows || []).filter(function (x) { return !have[key(x)]; }).map(function (x) { return toText(field, [x]).replace(/ utama$/, ""); });
  }
  /* ---------- form "Lengkapi profil": inti murni (diuji di tests/artis-form.test.mjs) ---------- */
  var TEXTF = ["bio_singkat", "genre", "kota_asal", "tahun_aktif_mulai", "tahun_aktif_selesai", "label", "nama_asli", "nama_panggung"];
  var HANDLE = { instagram: "https://instagram.com/", tiktok: "https://www.tiktok.com/@", x: "https://x.com/", youtube: "https://youtube.com/@" };
  function yrOk(s) { var y = yr(s); return y !== null && y >= 1900 && y <= 2100; }
  /* Isian satu kolom tautan -> {ok, url}. Boleh @nama, alamat tanpa https://, atau alamat penuh. Kosong = ok tanpa tautan.
     Salah -> {ok:false, why:"tidak_valid"|"bukan_platform"}; alamat milik platform lain tidak diterima di kolom ini. */
  function normLink(platform, raw) {
    var s = trim(raw), d;
    if (!s) return { ok: true, url: "" };
    if (/\s/.test(s)) return { ok: false, why: "tidak_valid" };
    if (HANDLE[platform] && (/^@[A-Za-z0-9._]{2,40}$/.test(s) || /^[A-Za-z0-9_]{2,40}$/.test(s))) s = HANDLE[platform] + s.replace(/^@/, "");
    else if (/^http:\/\//i.test(s)) s = "https://" + s.slice(7);
    else if (!/^https:\/\//i.test(s)) s = "https://" + s.replace(/^\/+/, "");
    s = s.replace(/[)\]}>.,;:!?*]+$/, "");
    d = detectLink(s);
    if (!d) return { ok: false, why: "tidak_valid" };
    if (d !== platform) return { ok: false, why: "bukan_platform" };
    return { ok: true, url: s };
  }
  /* Daftar tautan lama + isian kolom per platform -> daftar baru. Hanya tautan PERTAMA tiap platform yang disentuh;
     tautan lain dan penanda utama dibiarkan. Kolom dikosongkan = tautan itu dihapus. */
  function buildLinks(base, inputs) {
    var list = (base || []).map(function (x) { return { platform: x.platform, url: x.url, is_primary: !!x.is_primary }; }), out = [], seen = {};
    Object.keys(inputs || {}).forEach(function (p) {
      var url = inputs[p], i = -1, k;
      for (k = 0; k < list.length; k++) if (list[k].platform === p) { i = k; break; }
      if (i > -1 && list[i].url === url) return;
      if (i > -1 && !url) { list.splice(i, 1); return; }
      if (i > -1) { list[i] = { platform: p, url: url, is_primary: list[i].is_primary }; return; }
      if (url) list.push({ platform: p, url: url, is_primary: false });
    });
    list.forEach(function (x) { var kk = x.platform + " " + x.url.toLowerCase().replace(/\/+$/, ""); if (!seen[kk]) { seen[kk] = 1; out.push(x); } });
    return out;
  }
  /* Baris isian (anggota/nama lain/lagu) -> daftar sah, aturan sama dengan parseList. Baris kosong dilewati. Salah -> {ok:false,row,why}. */
  function rowsToList(field, rows) {
    var out = [], seen = {}, i, r, n, a, b, st;
    rows = rows || [];
    for (i = 0; i < rows.length; i++) {
      r = rows[i] || {};
      if (field === "members") {
        n = trim(r.nama); a = trim(r.masuk); b = trim(r.keluar); st = trim(r.status).toLowerCase() || "aktif";
        if (!n && !trim(r.peran) && !a && !b) continue;
        if (!n || ["aktif", "keluar", "hiatus"].indexOf(st) < 0) return { ok: false, row: i + 1, why: "nama" };
        if ((a && !yrOk(a)) || (b && !yrOk(b)) || (a && b && +b < +a)) return { ok: false, row: i + 1, why: "tahun" };
        out.push({ nama: n, peran: trim(r.peran) || null, tahun_masuk: a ? +a : null, tahun_keluar: b ? +b : null, status: st });
      } else if (field === "alias") {
        n = trim(r.nama_lain); if (!n && !trim(r.keterangan)) continue;
        if (!n || seen[n.toLowerCase()]) return { ok: false, row: i + 1, why: "nama" };
        seen[n.toLowerCase()] = 1; out.push({ nama_lain: n, keterangan: trim(r.keterangan) || null });
      } else if (field === "discography") {
        n = trim(r.judul); a = trim(r.tahun); b = trim(r.catatan); st = trim(r.jenis) || "single";
        if (!n && !a && !b) continue;
        if (!n || JENIS.indexOf(st) < 0 || b.length > 200) return { ok: false, row: i + 1, why: "nama" };
        if (a && !yrOk(a)) return { ok: false, row: i + 1, why: "tahun" };
        out.push({ judul: n, jenis: st, tahun: a ? +a : null, catatan: b || null });
      } else {
        n = trim(r.judul).replace(/^\d+[.)]\s*/, ""); if (!n) continue;
        out.push({ judul: n });
      }
    }
    return { ok: true, arr: out };
  }
  /* Baris dari database -> bentuk yang sama dengan hasil rowsToList (untuk dibandingkan dan diisikan ke form). */
  function normRows(field, rows) {
    rows = (rows || []).slice();
    if (field === "songs") rows.sort(function (a, b) { return (a.urutan || 0) - (b.urutan || 0); });
    return rows.map(function (x) {
      if (field === "members") return { nama: x.nama, peran: x.peran || null, tahun_masuk: x.tahun_masuk || null, tahun_keluar: x.tahun_keluar || null, status: x.status || "aktif" };
      if (field === "alias") return { nama_lain: x.nama_lain, keterangan: x.keterangan || null };
      if (field === "songs") return { judul: x.judul };
      if (field === "discography") return { judul: x.judul, jenis: x.jenis || "single", tahun: x.tahun || null, catatan: x.catatan || null };
      return { platform: x.platform, url: x.url, is_primary: !!x.is_primary };
    });
  }
  /* Tanda tangan isi daftar (huruf besar/kecil dan urutan tautan tidak dianggap perubahan; urutan lagu dianggap). */
  function sig(field, arr) {
    var s = (arr || []).map(function (x) {
      if (field === "links") return x.platform + " " + String(x.url).toLowerCase().replace(/\/+$/, "");
      if (field === "members") return [String(x.nama).toLowerCase(), x.peran || "", x.tahun_masuk || "", x.tahun_keluar || "", x.status || "aktif"].join("|");
      if (field === "alias") return [String(x.nama_lain).toLowerCase(), x.keterangan || ""].join("|");
      if (field === "discography") return [String(x.judul).toLowerCase(), x.jenis || "single", x.tahun || "", x.catatan || ""].join("|");
      return String(x.judul);
    });
    if (field !== "songs") s.sort();
    return s.join("\n");
  }
  /* Isian form + profil sekarang (P) + usulan menunggu milik pengguna (MINE) -> usulan yang perlu dikirim.
     Hanya bagian yang BERUBAH yang dikirim; sama dengan profil sekarang, atau sama dengan usulan yang sudah menunggu, dilewati.
     Hasil: {ok:true, ops:[{field,val}], removed:[{field,text}]} atau {ok:false, field, why, platform?, row?}. */
  function planEdits(P, MINE, s) {
    var ops = [], removed = [], i, f, nv, av, pv, inputs = {}, n, baseL, apprL, built, rr, pend, apprN, sb, bad = null;
    P = P || {}; MINE = MINE || {}; s = s || {};
    for (i = 0; i < TEXTF.length; i++) {
      f = TEXTF[i]; nv = trim(s[f]); av = P[f] == null ? "" : String(P[f]); pv = MINE[f] ? String(MINE[f].nilai_baru == null ? "" : MINE[f].nilai_baru) : null;
      if (f === "nama_panggung" && !nv) return { ok: false, field: f, why: "nama_kosong" };
      if (MAXLEN[f] && nv.length > MAXLEN[f]) return { ok: false, field: f, why: f === "bio_singkat" ? "bio_terlalu_panjang" : "teks_terlalu_panjang" };
      if (f.indexOf("tahun") === 0 && nv && !yrOk(nv)) return { ok: false, field: f, why: "tahun_tidak_valid" };
      if (nv === av || (pv !== null && nv === pv)) continue;
      if (!nv && av) removed.push({ field: f, text: av });
      ops.push({ field: f, val: nv });
    }
    for (i = 0; i < PLAT.length; i++) {
      n = normLink(PLAT[i], (s.links || {})[PLAT[i]]);
      if (!n.ok) return { ok: false, field: "links", why: n.why, platform: PLAT[i] };
      inputs[PLAT[i]] = n.url;
    }
    apprL = normRows("links", P.artist_links);
    try { baseL = MINE.links ? normRows("links", JSON.parse(MINE.links.nilai_baru) || []) : apprL; } catch (er) { baseL = apprL; }
    built = buildLinks(baseL, inputs);
    if (built.length > 10) return { ok: false, field: "links", why: "terlalu_banyak_item" };
    sb = sig("links", built);
    if (sb !== sig("links", apprL) && !(MINE.links && sb === sig("links", baseL))) {
      removedItems("links", P.artist_links, built).forEach(function (t) { removed.push({ field: "links", text: t }); });
      ops.push({ field: "links", val: JSON.stringify(built) });
    }
    ["members", "alias", "songs", "discography"].forEach(function (fl) {
      if (bad) return;
      rr = rowsToList(fl, s[fl]);
      if (!rr.ok) { bad = { ok: false, field: fl, why: "baris", row: rr.row }; return; }
      if (fl === "songs" && rr.arr.length > 5) { bad = { ok: false, field: fl, why: "terlalu_banyak_item" }; return; }
      if (fl === "discography" && rr.arr.length > 30) { bad = { ok: false, field: fl, why: "terlalu_banyak_item" }; return; }
      apprN = normRows(fl, P["artist_" + fl]);
      pend = null; try { pend = MINE[fl] ? normRows(fl, JSON.parse(MINE[fl].nilai_baru) || []) : null; } catch (er) { pend = null; }
      sb = sig(fl, rr.arr);
      if (sb === sig(fl, apprN) || (pend && sb === sig(fl, pend))) return;
      removedItems(fl, P["artist_" + fl], rr.arr).forEach(function (t) { removed.push({ field: fl, text: t }); });
      ops.push({ field: fl, val: JSON.stringify(rr.arr) });
    });
    if (bad) return bad;
    ops.sort(function (a, b) { return FIELDS.indexOf(a.field) - FIELDS.indexOf(b.field); });
    return { ok: true, ops: ops, removed: removed };
  }
  /* Sumber informasi (opsional): alamat https, "" kalau kosong, atau null kalau tidak terbaca. */
  function normSrc(raw) {
    var s = trim(raw); if (!s) return "";
    if (/\s/.test(s)) return null;
    if (/^http:\/\//i.test(s)) s = "https://" + s.slice(7); else if (!/^https:\/\//i.test(s)) s = "https://" + s.replace(/^\/+/, "");
    return /^https:\/\/[^\/?#\s]+\.[a-z]{2,}/i.test(s) && s.length <= 300 ? s : null;
  }
  if (typeof globalThis !== "undefined") globalThis.GWM_Edit = { parseList: parseList, toText: toText, errKey: errKey, removedItems: removedItems,
    normLink: normLink, buildLinks: buildLinks, rowsToList: rowsToList, normRows: normRows, planEdits: planEdits, normSrc: normSrc };

  /* ---------- tampilan (hanya di browser, di halaman artis) ---------- */
  var D = typeof document !== "undefined" ? document : null;
  if (!D) return;
  var M = D.getElementById("m"), SEC = D.getElementById("prof");
  if (!M || !SEC || !M.dataset.slug) return;
  var L = /^en/i.test(D.documentElement.lang) ? "en" : "id", SLUG = M.dataset.slug;
  var T = {
    id: { prof: "Profil", bio: "Biografi", s_genre: "Genre", s_kota: "Asal", s_year: "Aktif", edit: "Lengkapi profil", photo: "Tambah foto", report: "Laporkan", hist: "Riwayat perubahan", hist_none: "Belum ada perubahan.", hist_err: "Riwayat gagal dimuat.",
      empty: "Profil artis ini belum diisi. Bantu lengkapi.", verified: "Terverifikasi", f_genre: "Genre", f_kota_asal: "Kota asal", f_year: "Tahun aktif", f_label: "Label", f_nama_asli: "Nama asli", f_status: "Status",
      st_aktif: "Aktif", st_hiatus: "Hiatus", st_bubar: "Bubar", now: "kini", links: "Link resmi", members: "Anggota", alias: "Nama lain", songs: "Lagu terpopuler", discography: "Diskografi", photos: "Foto", credit: "Kredit",
      l_nama_panggung: "Nama panggung", l_nama_asli: "Nama asli", l_genre: "Genre", l_kota_asal: "Kota asal", l_tahun_aktif_mulai: "Tahun aktif (mulai)", l_tahun_aktif_selesai: "Tahun aktif (selesai)",
      l_bio_singkat: "Bio singkat", l_label: "Label", l_links: "Link resmi", l_members: "Anggota", l_alias: "Nama lain", l_songs: "Lagu terpopuler", l_discography: "Diskografi", dk_single: "Single", dk_ep: "EP", dk_album: "Album", dk_kolaborasi: "Kolaborasi", dk_lainnya: "Lainnya", d_tahun: "Tahun", d_cat: "Catatan (opsional)", l_foto: "Foto", l_slug: "Alamat", l_verified: "Verifikasi", l_status: "Status",
      close: "Tutup", cancel: "Batal", mine: "Usulanmu untuk bagian ini masih menunggu. Ubah isinya lalu kirim untuk menggantinya.", drop: "Batalkan usulan", replace: "Ganti usulan", ok_drop: "Usulanmu sudah dibatalkan.", e_sudah_diproses: "Usulan ini sudah diproses admin. Muat ulang halaman.", send: "Kirim usulan", sending: "Mengirim…", ok_title: "Terkirim", ok_edit: "Usulanmu masuk antrean dan tampil setelah disetujui admin.", ok_photo: "Fotomu masuk antrean dan tampil setelah disetujui admin.",
      form_h: "Lengkapi profil {a}", form_p: "Isi yang kamu tahu saja. Kolom yang kosong dilewati.", ph_bio: "Satu atau dua kalimat: siapa dia, asalnya, dan karya yang paling dikenal", cnt: "{n} dari 500", genre_ph: "Atau ketik sendiri, pisahkan dengan koma", other: "Lainnya", since: "Aktif sejak", until: "Aktif sampai",
      links_h: "Tautan resmi (tempel alamat atau @nama)", src_h: "Sumber informasi (opsional)", src_ph: "Link artikel atau akun resmi", src_bad: "Alamat sumber informasi belum benar. Tempel alamat lengkap, misalnya https://…", more: "Tambah detail lain", add_row: "Tambah baris", del_row: "Hapus baris",
      m_nama: "Nama anggota", m_peran: "Peran", m_masuk: "Tahun masuk", m_keluar: "Tahun keluar", a_nama: "Nama lain", a_ket: "Keterangan (opsional)", s_judul: "Judul lagu", st_keluar: "Keluar", filled: "{n} bagian terisi",
      trust: "Usulan tidak langsung tayang. Admin memeriksanya dulu. Kamu diminta masuk saat mengirim, bukan sebelum mengisi.", adv: "Mode lanjutan: ubah satu bagian", nochange: "Belum ada yang berubah dari profil sekarang.",
      clear_warn: "Usulan ini MENGOSONGKAN atau MENGHAPUS:\n{x}\n\nLanjut kirim?", ok_form: "{n} usulan masuk antrean dan tampil setelah disetujui admin.", partial: "{n} usulan sudah terkirim.", via_form: "Lewat form Lengkapi profil",
      login_keep: "Isianmu disimpan. Masuk dulu, lalu usulanmu langsung terkirim.", restored: "Draf isianmu tadi dipulihkan.", pend_h: "Usulanmu yang masih menunggu",
      link_bad: "Alamat {p} belum terbaca. Tempel alamat lengkap atau @nama.", link_wrong: "Alamat itu bukan milik {p}. Taruh di kolom yang sesuai.", row_bad: "Baris {n} di {x} belum benar. Cek nama dan tahun (4 digit).",
      ok_report: "Laporanmu diterima. Terima kasih.", login: "Masuk", register: "Daftar", login_h: "Masuk untuk melanjutkan", login_p: "Edit, foto, dan laporan butuh akun GoWithDME. Kamu tetap bisa melihat halaman tanpa masuk.",
      email: "Email", pass: "Kata sandi (min. 8 karakter)", nick: "Nama panggilan", google: "Lanjut dengan Google", or: "atau", to_reg: "Belum punya akun? Daftar", to_login: "Sudah punya akun? Masuk",
      confirm: "Cek email-mu untuk konfirmasi, lalu masuk.", edit_h: "Usul perubahan", field: "Bagian yang diubah", new_val: "Isi baru", reason: "Alasan (opsional)", proof: "Link bukti (opsional, https://…)",
      hint_links: "Tempel saja, tidak perlu rapi. Hanya baris yang berisi alamat https:// yang dibaca; judul, ====, label seperti “Instagram:”, dan baris lain diabaikan. Platform dikenali dari alamatnya: Instagram, YouTube, Spotify, TikTok, X, Apple Music, Linktree, atau situs lain. Tambah kata “utama” untuk link utama. Link pendek (bit.ly dll.) ditolak.", hint_members: "Satu baris satu anggota: nama | peran | tahun masuk | tahun keluar | status (aktif/keluar/hiatus).",
      hint_alias: "Satu baris satu nama: nama lain | keterangan (opsional).", hint_songs: "Satu baris satu judul, maksimal 5.", hint_discography: "Satu baris satu rilisan: judul | single/ep/album/kolaborasi/lainnya | tahun | catatan. Maksimal 30.", hint_replace: "Yang kamu kirim menggantikan seluruh daftar saat ini.",
      photo_h: "Tambah foto", file: "Berkas foto (JPG/PNG/WebP, maks 5 MB)", caption: "Keterangan (opsional)", credit_src: "Sumber / kredit fotografer", own: "Saya pemilik foto ini atau punya izin mengunggahnya.",
      report_h: "Laporkan", kind: "Jenis laporan", k_data_salah: "Data salah", k_foto_salah: "Foto salah", k_spam: "Spam", desc: "Penjelasan", report_hint: "Untuk mengubah alamat, status, atau tanda verifikasi artis, kirim laporan di sini.",
      line_err: "Format baris {n} tidak sesuai.", skip_note: "[Otomatis] {n} baris dilewati karena tidak dikenal: {x}", skip_ok: "{n} baris dilewati karena tidak dikenal. Baris yang benar sudah masuk antrean.", pv_h: "Pratinjau: yang akan terbaca", pv_ok: "{n} link terbaca", pv_none: "Belum ada link yang terbaca. Pastikan ada alamat yang diawali https://", pv_skip: "Dilewati (baris {n}): {x}", drop_warn: "Usulan ini MENGHAPUS dari daftar:\n{x}\n\nKalau kamu hanya ingin menambah, batalkan, lalu biarkan baris lama tetap ada dan tambahkan baris baru di bawahnya. Lanjut kirim?", pick_file: "Pilih berkas foto dulu.", file_bad: "Berkas harus JPG, PNG, atau WebP, maksimal 5 MB.", need_own: "Centang pernyataan kepemilikan dulu.",
      e_umum: "Terjadi kesalahan. Coba lagi.", e_jaringan: "Koneksi bermasalah. Coba lagi.", e_izin: "Ditolak. Masuk dulu, lalu coba lagi.", e_login_salah: "Email atau kata sandi salah.", e_email_belum: "Email belum dikonfirmasi.", e_sudah_daftar: "Email sudah terdaftar. Silakan masuk.",
      e_duplikat: "Kamu sudah punya usulan menunggu untuk bagian ini.", e_tidak_ada_perubahan: "Isinya sama dengan yang sekarang.", e_terlalu_banyak_pengajuan: "Terlalu banyak usulan dalam satu jam. Coba lagi nanti.", e_terlalu_banyak_antrean: "Terlalu banyak foto menunggu. Tunggu admin memeriksanya.",
      e_terlalu_banyak_laporan: "Terlalu banyak laporan dalam satu jam. Coba lagi nanti.", e_link_tidak_valid: "Ada link yang tidak valid. Pakai https dan alamat resmi platformnya.", e_item_tidak_valid: "Ada baris yang kosong atau tidak lengkap.", e_json_invalid: "Format isian tidak valid.",
      e_terlalu_banyak_item: "Terlalu banyak baris.", e_tahun_tidak_valid: "Tahun harus 4 digit antara 1900 dan 2100.", e_bio_terlalu_panjang: "Bio maksimal 500 karakter.", e_teks_terlalu_panjang: "Teks terlalu panjang.", e_nama_kosong: "Nama panggung tidak boleh kosong.",
      e_path_bukan_milikmu: "Berkas tidak valid.", e_file_not_found: "Berkas belum terunggah. Coba lagi.", e_artist_not_found: "Artis tidak ditemukan.", e_file_ditolak: "Berkas ditolak. Pakai JPG, PNG, atau WebP maksimal 5 MB." },
    en: { prof: "Profile", bio: "Biography", s_genre: "Genre", s_kota: "From", s_year: "Active", edit: "Complete profile", photo: "Add photo", report: "Report", hist: "Change history", hist_none: "No changes yet.", hist_err: "Could not load history.",
      empty: "This artist's profile is empty. Help complete it.", verified: "Verified", f_genre: "Genre", f_kota_asal: "Hometown", f_year: "Active years", f_label: "Label", f_nama_asli: "Real name", f_status: "Status",
      st_aktif: "Active", st_hiatus: "On hiatus", st_bubar: "Disbanded", now: "present", links: "Official links", members: "Members", alias: "Also known as", songs: "Top songs", discography: "Discography", photos: "Photos", credit: "Credit",
      l_nama_panggung: "Stage name", l_nama_asli: "Real name", l_genre: "Genre", l_kota_asal: "Hometown", l_tahun_aktif_mulai: "Active since", l_tahun_aktif_selesai: "Active until",
      l_bio_singkat: "Short bio", l_label: "Label", l_links: "Official links", l_members: "Members", l_alias: "Also known as", l_songs: "Top songs", l_discography: "Discography", dk_single: "Single", dk_ep: "EP", dk_album: "Album", dk_kolaborasi: "Collaboration", dk_lainnya: "Other", d_tahun: "Year", d_cat: "Note (optional)", l_foto: "Photo", l_slug: "Address", l_verified: "Verification", l_status: "Status",
      close: "Close", cancel: "Cancel", mine: "Your suggestion for this part is still pending. Edit it and send to replace it.", drop: "Withdraw suggestion", replace: "Replace suggestion", ok_drop: "Your suggestion was withdrawn.", e_sudah_diproses: "An admin already processed this suggestion. Reload the page.", send: "Send suggestion", sending: "Sending…", ok_title: "Sent", ok_edit: "Your suggestion is queued and appears once an admin approves it.", ok_photo: "Your photo is queued and appears once an admin approves it.",
      form_h: "Complete {a}'s profile", form_p: "Fill in only what you know. Empty fields are skipped.", ph_bio: "One or two sentences: who they are, where from, best-known work", cnt: "{n} of 500", genre_ph: "Or type your own, separated by commas", other: "Other", since: "Active since", until: "Active until",
      links_h: "Official links (paste the address or @name)", src_h: "Source (optional)", src_ph: "Link to an article or official account", src_bad: "The source address isn't right. Paste the full address, e.g. https://…", more: "Add more details", add_row: "Add a row", del_row: "Remove row",
      m_nama: "Member name", m_peran: "Role", m_masuk: "Year joined", m_keluar: "Year left", a_nama: "Other name", a_ket: "Note (optional)", s_judul: "Song title", st_keluar: "Left", filled: "{n} part(s) filled",
      trust: "Suggestions are not published right away. An admin reviews them first. You're asked to log in when you send, not before filling in.", adv: "Advanced: edit one part", nochange: "Nothing has changed from the current profile yet.",
      clear_warn: "This suggestion CLEARS or REMOVES:\n{x}\n\nSend anyway?", ok_form: "{n} suggestion(s) queued; they appear once an admin approves them.", partial: "{n} suggestion(s) already sent.", via_form: "Via the Complete profile form",
      login_keep: "Your answers are saved. Log in and your suggestion is sent right away.", restored: "Your earlier draft was restored.", pend_h: "Your pending suggestions",
      link_bad: "Couldn't read the {p} address. Paste the full address or @name.", link_wrong: "That address isn't {p}. Use the matching field.", row_bad: "Row {n} in {x} isn't right. Check the name and years (4 digits).",
      ok_report: "Your report was received. Thank you.", login: "Log in", register: "Sign up", login_h: "Log in to continue", login_p: "Editing, photos and reports need a GoWithDME account. You can still browse without logging in.",
      email: "Email", pass: "Password (min. 8 characters)", nick: "Nickname", google: "Continue with Google", or: "or", to_reg: "No account? Sign up", to_login: "Have an account? Log in",
      confirm: "Check your email to confirm, then log in.", edit_h: "Suggest a change", field: "What to change", new_val: "New value", reason: "Reason (optional)", proof: "Proof link (optional, https://…)",
      hint_links: "Just paste it, no need to tidy up. Only lines containing an https:// address are read; headings, ====, labels like “Instagram:” and other lines are ignored. The platform is detected from the address: Instagram, YouTube, Spotify, TikTok, X, Apple Music, Linktree, or any other site. Add “primary” for the main link. Short links (bit.ly etc.) are rejected.", hint_members: "One member per line: name | role | year joined | year left | status (aktif/keluar/hiatus).",
      hint_alias: "One name per line: other name | note (optional).", hint_songs: "One title per line, up to 5.", hint_discography: "One release per line: title | single/ep/album/kolaborasi/lainnya | year | note. Up to 30.", hint_replace: "What you send replaces the whole current list.",
      photo_h: "Add a photo", file: "Photo file (JPG/PNG/WebP, max 5 MB)", caption: "Caption (optional)", credit_src: "Source / photographer credit", own: "I own this photo or have permission to upload it.",
      report_h: "Report", kind: "Report type", k_data_salah: "Wrong data", k_foto_salah: "Wrong photo", k_spam: "Spam", desc: "Details", report_hint: "To change an artist's address, status or verification mark, send a report here.",
      line_err: "Line {n} has the wrong format.", skip_note: "[Auto] {n} line(s) skipped as unrecognised: {x}", skip_ok: "{n} line(s) were skipped as unrecognised. The valid lines are in the queue.", pv_h: "Preview: what will be read", pv_ok: "{n} link(s) recognised", pv_none: "No link recognised yet. Make sure there is an address starting with https://", pv_skip: "Skipped (line {n}): {x}", drop_warn: "This proposal REMOVES from the list:\n{x}\n\nIf you only want to add, cancel, keep the old lines and add new lines below them. Send anyway?", pick_file: "Choose a photo file first.", file_bad: "File must be JPG, PNG or WebP, max 5 MB.", need_own: "Please tick the ownership statement.",
      e_umum: "Something went wrong. Try again.", e_jaringan: "Connection problem. Try again.", e_izin: "Not allowed. Log in first, then try again.", e_login_salah: "Wrong email or password.", e_email_belum: "Email not confirmed yet.", e_sudah_daftar: "Email already registered. Please log in.",
      e_duplikat: "You already have a pending suggestion for this part.", e_tidak_ada_perubahan: "That is the same as the current value.", e_terlalu_banyak_pengajuan: "Too many suggestions in one hour. Try again later.", e_terlalu_banyak_antrean: "Too many photos waiting. Wait for admin review.",
      e_terlalu_banyak_laporan: "Too many reports in one hour. Try again later.", e_link_tidak_valid: "A link is invalid. Use https and the platform's official address.", e_item_tidak_valid: "A line is empty or incomplete.", e_json_invalid: "Invalid input format.",
      e_terlalu_banyak_item: "Too many lines.", e_tahun_tidak_valid: "Year must be 4 digits between 1900 and 2100.", e_bio_terlalu_panjang: "Bio is limited to 500 characters.", e_teks_terlalu_panjang: "Text is too long.", e_nama_kosong: "Stage name cannot be empty.",
      e_path_bukan_milikmu: "Invalid file.", e_file_not_found: "File was not uploaded. Try again.", e_artist_not_found: "Artist not found.", e_file_ditolak: "File rejected. Use JPG, PNG or WebP up to 5 MB." }
  }[L];
  var PL = { instagram: "Instagram", spotify: "Spotify", youtube: "YouTube", tiktok: "TikTok", x: "X", applemusic: "Apple Music", linktree: "Linktree", website: "Website" };
  /* Logo asli per platform: [domain untuk logo.dev, nama Simple Icons, warna merek]. Situs lain (website) memakai logo.dev dari domainnya. */
  var BRAND = { instagram: ["instagram.com", "instagram", "E4405F"], youtube: ["youtube.com", "youtube", "FF0000"], spotify: ["spotify.com", "spotify", "1DB954"],
    tiktok: ["tiktok.com", "tiktok", "000000"], x: ["x.com", "x", "000000"], applemusic: ["music.apple.com", "applemusic", "FA243C"], linktree: ["linktr.ee", "linktree", "43E660"] };
  var GEN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';
  function logoDev(host) { return "https://img.logo.dev/" + host + "?format=png&size=128" + (LOGO_TOKEN ? "&token=" + encodeURIComponent(LOGO_TOKEN) : ""); }
  /* Urutan sumber gambar: logo.dev (logo asli) -> Simple Icons (berwarna) -> ikon tautan bawaan. */
  function logoChain(x) {
    var b = BRAND[x.platform], host;
    if (b) return [logoDev(b[0]), "https://cdn.simpleicons.org/" + b[1] + "/" + b[2]];
    host = ((/^https:\/\/([^\/?#]+)/i.exec(x.url) || [])[1] || "").toLowerCase().replace(/^www\./, "");
    return host ? [logoDev(host)] : [];
  }
  function mkIcon(x) {
    var a = D.createElement("a"), img = new Image(), urls = logoChain(x), k = 0, nm = PL[x.platform] || x.platform;
    var ttl = x.platform === "website" ? nm + " · " + x.url.replace(/^https:\/\/(www\.)?/i, "").split(/[\/?#]/)[0] : nm;
    a.className = "lg" + (x.is_primary ? " pri" : ""); a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer nofollow ugc";
    a.setAttribute("aria-label", ttl); a.title = ttl;
    function generic() { a.classList.add("gen"); a.innerHTML = GEN; }
    if (!urls.length) { generic(); return a; }
    img.alt = ""; img.width = 32; img.height = 32; img.decoding = "async"; img.referrerPolicy = "no-referrer";
    img.onerror = function () { k++; if (k < urls.length) { img.className = "fb"; img.src = urls[k]; } else generic(); };
    img.src = urls[0]; a.appendChild(img);
    return a;
  }
  function e(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var P = null, SB = null, USER = null, PEND = null, BUSY = false, DLG = null, HIST = false, MINE = {}, PEND_FORM = false;
  function why(x) { return T["e_" + errKey(x)] || T.e_umum; }
  function pub(path) { return CFG.url + "/storage/v1/object/public/artist-photos/" + String(path).split("/").map(encodeURIComponent).join("/"); }
  function rest(q) { return fetch(CFG.url + "/rest/v1/" + q, { headers: { apikey: CFG.key, Accept: "application/json" } }).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }); }

  /* ---- header: foto utama dan link resmi. Tanpa foto atau gagal dimuat, inisial tetap tampil. ---- */
  function heroFill(a, ph) {
    var av = D.getElementById("av"), cr = D.getElementById("hcred"), box = D.getElementById("hlinks");
    var main = ph.filter(function (p) { return p.is_main; })[0];
    function paint(src, alt, credit) {
      var img = new Image();
      img.alt = alt || a.nama_panggung; img.referrerPolicy = "no-referrer";
      img.onload = function () {
        av.textContent = ""; av.appendChild(img); av.classList.add("has"); av.removeAttribute("aria-hidden");
        if (cr && credit) { cr.textContent = credit; cr.hidden = false; }
      };
      img.onerror = function () { if (src !== upl && upl) paint(upl, main && main.caption, main && main.sumber ? T.photos + " · " + T.credit + ": " + main.sumber : ""); };
      img.src = src;
    }
    var upl = main ? pub(main.storage_path) : "";
    /* Foto profil mengikuti link Spotify (tabel artist_spotify_photo, diisi otomatis dari artist_links). Tanpa itu: foto unggahan yang sudah disetujui, lalu inisial. */
    if (av) rest("artist_spotify_photo?artist_id=eq." + encodeURIComponent(a.id || P.id) + "&select=image_url&limit=1").then(function (r) {
      var u = r && r[0] && r[0].image_url;
      if (u) paint(u, a.nama_panggung, T.photos + " · " + T.credit + ": Spotify"); else if (upl) paint(upl, main.caption, main.sumber ? T.photos + " · " + T.credit + ": " + main.sumber : "");
    }, function () { if (upl) paint(upl, main.caption, main.sumber ? T.photos + " · " + T.credit + ": " + main.sumber : ""); });
    var ln = (a.artist_links || []).filter(function (x) { return /^https:\/\//i.test(x.url); }).sort(function (x, y) { return (y.is_primary ? 1 : 0) - (x.is_primary ? 1 : 0); });
    if (box && ln.length) {
      box.textContent = "";
      ln.forEach(function (x) { box.appendChild(mkIcon(x)); });
      box.hidden = false;
    }
  }
  /* Info profil di header (di bawah nama): genre, asal, tahun aktif, tanda terverifikasi. */
  function heroInfo(a) {
    var box = D.getElementById("hinfo"); if (!box) return;
    var yrs = a.tahun_aktif_mulai || a.tahun_aktif_selesai ? (a.tahun_aktif_mulai || "?") + "–" + (a.tahun_aktif_selesai || T.now) : "";
    var h = [[T.s_genre, a.genre], [T.s_kota, a.kota_asal], [T.s_year, yrs]].filter(function (x) { return x[1]; })
      .map(function (x) { return '<span class="chip"><small>' + e(x[0]) + "</small> " + e(x[1]) + "</span>"; }).join("");
    if (a.verified) h += '<span class="chip vf">✓ ' + e(T.verified) + "</span>";
    if (h) { box.innerHTML = h; box.hidden = false; }
  }

  /* ---- bagian Profil (data yang sudah disetujui) ---- */
  function renderProf() {
    var a = P, h = "", rows = [], ph = (a.artist_photos || []).slice().sort(function (x, y) { return (y.is_main ? 1 : 0) - (x.is_main ? 1 : 0) || String(x.created_at).localeCompare(y.created_at); });
    function row(k, v) { if (v) rows.push("<div><dt>" + e(k) + "</dt><dd>" + v + "</dd></div>"); }
    /* genre, asal, dan tahun aktif tampil di header (heroInfo); bagian ini memuat sisanya */
    row(T.f_label, e(a.label)); row(T.f_nama_asli, e(a.nama_asli));
    row(T.f_status, a.status && a.status !== "aktif" ? e(T["st_" + a.status] || a.status) : "");
    var has = rows.length || a.bio_singkat || ph.length || (a.artist_links || []).length || (a.artist_members || []).length || (a.artist_alias || []).length || (a.artist_songs || []).length || (a.artist_discography || []).length
      || a.genre || a.kota_asal || a.tahun_aktif_mulai || a.tahun_aktif_selesai;
    heroFill(a, ph); heroInfo(a);
    var LG = D.getElementById("lengkapi"); if (LG) LG.hidden = !!has;
    ph = ph.filter(function (p) { return !p.is_main; });
    h += '<h2>' + e(T.bio) + "</h2>";
    if (ph.length) {
      h += '<div class="pf-ph">' + ph.slice(0, 6).map(function (p) {
        return '<figure><img src="' + e(pub(p.storage_path)) + '" alt="' + e(p.caption || a.nama_panggung) + '" loading="lazy" decoding="async"><figcaption>' + e(p.caption || "") + (p.sumber ? " <small>" + e(T.credit) + ": " + e(p.sumber) + "</small>" : "") + "</figcaption></figure>";
      }).join("") + "</div>";
    }
    if (has) {
      if (a.bio_singkat) h += '<p class="pf-bio">' + e(a.bio_singkat) + "</p>";
      if (rows.length) h += '<dl class="pf-dl">' + rows.join("") + "</dl>";
      if ((a.artist_members || []).length) h += "<h3>" + e(T.members) + '</h3><ul class="pf-ul">' + a.artist_members.map(function (m) {
        return "<li><b>" + e(m.nama) + "</b>" + (m.peran ? " · " + e(m.peran) : "") + ' <small>' + e((m.tahun_masuk || "?") + "–" + (m.tahun_keluar || T.now)) + (m.status && m.status !== "aktif" ? " · " + e(m.status) : "") + "</small></li>"; }).join("") + "</ul>";
      if ((a.artist_alias || []).length) h += "<h3>" + e(T.alias) + '</h3><ul class="pf-ul">' + a.artist_alias.map(function (x) { return "<li>" + e(x.nama_lain) + (x.keterangan ? " <small>" + e(x.keterangan) + "</small>" : "") + "</li>"; }).join("") + "</ul>";
      if ((a.artist_songs || []).length) h += "<h3>" + e(T.songs) + '</h3><ol class="pf-ul">' + a.artist_songs.slice().sort(function (x, y) { return x.urutan - y.urutan; }).map(function (x) { return "<li>" + e(x.judul) + "</li>"; }).join("") + "</ol>";
      if ((a.artist_discography || []).length) h += "<h3>" + e(T.discography) + '</h3><ul class="pf-ul">' + a.artist_discography.slice().sort(function (x, y) { return (y.tahun || 0) - (x.tahun || 0); }).map(function (x) { return "<li><b>" + e(x.judul) + "</b> · " + e(T["dk_" + x.jenis] || x.jenis) + (x.tahun ? " · " + x.tahun : "") + (x.catatan ? "<br><small>" + e(x.catatan) + "</small>" : "") + "</li>"; }).join("") + "</ul>";
    } else h += '<p class="pf-bio meta">' + e(T.empty) + "</p>";
    h += '<div class="pf-act"><button class="bt pri" type="button" data-act="edit">' + e(T.edit) + '</button><button class="bt" type="button" data-act="photo">' + e(T.photo) + '</button><button class="bt" type="button" data-act="report">' + e(T.report) + "</button></div>";
    h += '<details class="more pf-hist" id="pfHist"><summary>' + e(T.hist) + '</summary><div id="pfHistBody"></div></details>';
    SEC.innerHTML = h; SEC.hidden = false;
  }
  function histLine(x) {
    var f = x.field, lbl = T["l_" + f] || f;
    function sh(v) { if (v == null || v === "") return "–"; var s = String(v); if (LISTS.indexOf(f) > -1) { try { s = JSON.parse(s).length + " item"; } catch (er) {} } return s.length > 90 ? s.slice(0, 90) + "…" : s; }
    var dt = ""; try { dt = new Date(x.created_at).toLocaleDateString(L === "en" ? "en-GB" : "id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" }); } catch (er) {}
    return "<li><b>" + e(lbl) + "</b> · " + e(sh(x.nilai_lama)) + " → " + e(sh(x.nilai_baru)) + "<br><small>" + e([dt, x.edited_by_nama, x.alasan].filter(Boolean).join(" · ")) + "</small></li>";
  }
  function loadHist() {
    if (HIST || !P) return; HIST = true; var b = D.getElementById("pfHistBody"); b.textContent = "…";
    rest("artist_history?artist_id=eq." + P.id + "&select=field,nilai_lama,nilai_baru,edited_by_nama,alasan,created_at&order=created_at.desc&limit=20")
      .then(function (r) { b.innerHTML = r.length ? '<ul class="pf-ul">' + r.map(histLine).join("") + "</ul>" : '<p class="meta">' + e(T.hist_none) + "</p>"; })
      .catch(function () { HIST = false; b.textContent = T.hist_err; });
  }

  /* ---- dialog ---- */
  function dlg() {
    if (!DLG) { DLG = D.createElement("dialog"); DLG.className = "gd"; D.body.appendChild(DLG);
      DLG.addEventListener("click", onClick); DLG.addEventListener("submit", onSubmit); DLG.addEventListener("change", onChange); DLG.addEventListener("input", onInput); DLG.addEventListener("input", formInput);
      DLG.addEventListener("error", function (ev) { if (ev.target && ev.target.tagName === "IMG") ev.target.style.visibility = "hidden"; }, true); }
    return DLG;
  }
  function show(html) { var d = dlg(); d.innerHTML = html; if (!d.open) d.showModal(); pvRender(); }
  function close() { if (DLG && DLG.open) DLG.close(); }
  function say(t, bad) { var m = DLG && DLG.querySelector(".gd-msg"); if (m) { m.textContent = t || ""; m.className = "gd-msg" + (bad ? " bad" : ""); } }
  function busy(on, label) { BUSY = on; var b = DLG && DLG.querySelector('button[type="submit"]'); if (b) { b.disabled = on; if (label) b.textContent = on ? T.sending : label; } }
  function head(t) { return '<div class="gd-hd"><h3>' + e(t) + '</h3><button type="button" class="gd-x" data-act="close" aria-label="' + e(T.close) + '">×</button></div>'; }
  function foot(label) { return '<p class="gd-msg" role="status"></p><div class="gd-row"><button class="bt" type="button" data-act="close">' + e(T.cancel) + '</button><button class="bt pri" type="submit">' + e(label) + "</button></div>"; }
  function doneView(msg) { return head(T.ok_title) + "<p>" + e(msg) + '</p><div class="gd-row"><button class="bt pri" type="button" data-act="close">' + e(T.close) + "</button></div>"; }
  function loginView(reg) {
    return head(T.login_h) + '<p class="meta">' + e(T.login_p) + '</p>' + (PEND_FORM ? '<p class="gd-note">' + e(T.login_keep) + '</p>' : '') + '<form data-f="' + (reg ? "register" : "login") + '" novalidate>' +
      (reg ? '<label class="f">' + e(T.nick) + '<input name="nick" maxlength="30" required autocomplete="nickname"></label>' : "") +
      '<label class="f">' + e(T.email) + '<input name="email" type="email" required autocomplete="email"></label>' +
      '<label class="f">' + e(T.pass) + '<input name="pass" type="password" minlength="8" required autocomplete="' + (reg ? "new-password" : "current-password") + '"></label>' +
      foot(reg ? T.register : T.login) + '</form><div class="gd-or">' + e(T.or) + '</div><button class="bt gd-g" type="button" data-act="google">' + e(T.google) + '</button>' +
      '<p class="gd-sw"><button type="button" class="lnk" data-act="' + (reg ? "tologin" : "toreg") + '">' + e(reg ? T.to_login : T.to_reg) + "</button></p>";
  }
  function cur0(field) { return !P ? [] : field === "links" ? P.artist_links : field === "members" ? P.artist_members : field === "alias" ? P.artist_alias : field === "discography" ? P.artist_discography : P.artist_songs; }
  function cur(field) {
    if (!P) return "";
    if (field === "links") return toText(field, P.artist_links); if (field === "members") return toText(field, P.artist_members);
    if (field === "alias") return toText(field, P.artist_alias); if (field === "songs") return toText(field, P.artist_songs);
    if (field === "discography") return toText(field, P.artist_discography);
    return P[field] == null ? "" : String(P[field]);
  }
  function editView(field) {
    field = field || "bio_singkat"; var isL = LISTS.indexOf(field) > -1, my = MINE[field], v = cur(field), inp;
    if (my) { v = my.nilai_baru || ""; if (isL) { try { v = toText(field, JSON.parse(v)); } catch (er) {} } }
    if (field === "bio_singkat") inp = '<textarea name="val" rows="5" maxlength="500">' + e(v) + "</textarea>";
    else if (isL) inp = '<textarea name="val" rows="7" spellcheck="false">' + e(v) + '</textarea><p class="meta">' + e(T["hint_" + field]) + " " + e(T.hint_replace) + "</p>" + (field === "links" ? '<div class="gd-pv" id="gdPv" aria-live="polite"></div>' : "");
    else if (field.indexOf("tahun") === 0) inp = '<input name="val" type="number" min="1900" max="2100" value="' + e(v) + '">';
    else inp = '<input name="val" maxlength="' + MAXLEN[field] + '" value="' + e(v) + '">';
    return head(T.edit_h) + '<form data-f="edit" novalidate>' + (my ? '<p class="gd-note">' + e(T.mine) + "</p>" : "") + '<label class="f">' + e(T.field) + '<select name="field">' + FIELDS.map(function (k) { return '<option value="' + k + '"' + (k === field ? " selected" : "") + ">" + e(T["l_" + k]) + "</option>"; }).join("") + "</select></label>" +
      '<label class="f">' + e(T.new_val) + inp + "</label>" +
      '<label class="f">' + e(T.reason) + '<textarea name="alasan" rows="2" maxlength="500">' + e(my && my.alasan) + '</textarea></label><label class="f">' + e(T.proof) + '<input name="bukti" type="url" maxlength="300" inputmode="url" value="' + e(my && my.bukti_link) + '"></label>' + (my ? '<button type="button" class="lnk" data-act="drop">' + e(T.drop) + "</button>" : "") + foot(my ? T.replace : T.send) + "</form>";
  }
  function photoView() {
    return head(T.photo_h) + '<form data-f="photo" novalidate><label class="f">' + e(T.file) + '<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required></label>' +
      '<label class="f">' + e(T.caption) + '<input name="caption" maxlength="200"></label><label class="f">' + e(T.credit_src) + '<input name="sumber" maxlength="200"></label>' +
      '<label class="gd-chk"><input name="own" type="checkbox"> ' + e(T.own) + "</label>" + foot(T.send) + "</form>";
  }
  function reportView() {
    return head(T.report_h) + '<form data-f="report" novalidate><p class="meta">' + e(T.report_hint) + '</p><label class="f">' + e(T.kind) + '<select name="jenis">' +
      ["data_salah", "foto_salah", "spam"].map(function (k) { return '<option value="' + k + '">' + e(T["k_" + k]) + "</option>"; }).join("") + '</select></label><label class="f">' + e(T.desc) + '<textarea name="ket" rows="4" maxlength="1000" required></textarea></label>' + foot(T.send) + "</form>";
  }

  /* ---- Supabase (dimuat hanya saat dibutuhkan) ---- */
  function loadSb() {
    if (SB) return Promise.resolve(SB);
    return new Promise(function (res, rej) {
      function ok() { SB = window.supabase.createClient(CFG.url, CFG.key); res(SB); }
      if (window.supabase && window.supabase.createClient) return ok();
      var s = D.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
      s.onload = ok; s.onerror = function () { rej(new Error("cdn")); }; D.head.appendChild(s);
    });
  }
  function withUser(next) {
    loadSb().then(function (sb) { return sb.auth.getSession(); }).then(function (r) {
      var s = r.data && r.data.session;
      if (s) { USER = s.user; next(); } else { PEND = next; PEND_FORM = false; show(loginView(false)); }
    }).catch(function (x) { show(head(T.prof) + "<p>" + e(why(x)) + "</p>"); });
  }
  function afterLogin() { var n = PEND; PEND = null; if (n) n(); else close(); }
  function uuid() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

  /* Usulan milik sendiri yang masih menunggu, per bagian. Gagal dimuat -> form biasa. */
  /* ---------- form "Lengkapi profil": satu form, masuk baru diminta saat kirim ---------- */
  var SNAPK = "gwm_edit_" + SLUG, GENRES = ["Pop", "Rock", "Indie", "Dangdut", "Hip hop"], FORM_LINKS = ["instagram", "spotify", "youtube"], MORE_LINKS = ["tiktok", "x", "applemusic", "linktree", "website"];
  var PH = { instagram: "@namaakun", spotify: "open.spotify.com/artist/…", youtube: "youtube.com/@namakanal", tiktok: "@namaakun", x: "@namaakun", applemusic: "music.apple.com/…", linktree: "linktr.ee/namaakun", website: "https://…" };
  function saveSnap(s) { try { localStorage.setItem(SNAPK, JSON.stringify({ t: Date.now(), s: s })); } catch (er) {} }
  function loadSnap() { try { var j = JSON.parse(localStorage.getItem(SNAPK) || "null"); if (j && j.s && Date.now() - j.t < 36e5) return j.s; localStorage.removeItem(SNAPK); } catch (er) {} return null; }
  function clearSnap() { try { localStorage.removeItem(SNAPK); } catch (er) {} }
  function baseVal(f) { var my = MINE[f]; return my ? (my.nilai_baru == null ? "" : String(my.nilai_baru)) : (P && P[f] != null ? String(P[f]) : ""); }
  function baseRows(fl) {
    var my = MINE[fl]; if (my) { try { return normRows(fl, JSON.parse(my.nilai_baru) || []); } catch (er) {} }
    return normRows(fl, P && P["artist_" + fl]);
  }
  function loadMine() {
    MINE = {};
    return SB.from("artist_edits").select("id,field,nilai_baru,alasan,bukti_link").eq("artist_id", P.id).eq("status", "pending").eq("dibuat_oleh", USER.id)
      .then(function (r) { (r.data || []).forEach(function (x) { MINE[x.field] = x; }); });
  }
  function linkRow(p, v) {
    var b = BRAND[p], ic = b ? '<img src="https://cdn.simpleicons.org/' + b[1] + "/" + b[2] + '" alt="" width="20" height="20" loading="lazy" referrerpolicy="no-referrer">' : '<span class="gd-ic" aria-hidden="true"></span>';
    return '<label class="gd-lk">' + ic + "<span>" + e(PL[p]) + '</span><input name="l_' + p + '" maxlength="300" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="' + e(PH[p]) + '" value="' + e(v) + '"></label>';
  }
  function stOpts(sel) { return ["aktif", "keluar", "hiatus"].map(function (k) { return '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">" + e(T["st_" + k]) + "</option>"; }).join(""); }
  function rowHtml(fl, r) {
    r = r || {}; var del = '<button type="button" class="gd-del" data-act="delrow" aria-label="' + e(T.del_row) + '">×</button>', ri = '<div class="gd-ri" data-ri="' + fl + '">';
    if (fl === "members") return ri + '<input class="w2" data-k="nama" maxlength="80" placeholder="' + e(T.m_nama) + '" value="' + e(r.nama) + '"><input data-k="peran" maxlength="60" placeholder="' + e(T.m_peran) + '" value="' + e(r.peran) + '"><select data-k="status" aria-label="Status">' + stOpts(r.status || "aktif") + '</select><input data-k="masuk" inputmode="numeric" maxlength="4" placeholder="' + e(T.m_masuk) + '" value="' + e(r.tahun_masuk != null ? r.tahun_masuk : r.masuk) + '"><input data-k="keluar" inputmode="numeric" maxlength="4" placeholder="' + e(T.m_keluar) + '" value="' + e(r.tahun_keluar != null ? r.tahun_keluar : r.keluar) + '">' + del + "</div>";
    if (fl === "alias") return ri + '<input data-k="nama_lain" maxlength="80" placeholder="' + e(T.a_nama) + '" value="' + e(r.nama_lain) + '"><input data-k="keterangan" maxlength="80" placeholder="' + e(T.a_ket) + '" value="' + e(r.keterangan) + '">' + del + "</div>";
    if (fl === "discography") return ri + '<input class="w2" data-k="judul" maxlength="120" placeholder="' + e(T.s_judul) + '" value="' + e(r.judul) + '"><select data-k="jenis" aria-label="' + e(T.l_discography) + '">' + JENIS.map(function (k) { return '<option value="' + k + '"' + (k === (r.jenis || "single") ? " selected" : "") + ">" + e(T["dk_" + k]) + "</option>"; }).join("") + '</select><input data-k="tahun" inputmode="numeric" maxlength="4" placeholder="' + e(T.d_tahun) + '" value="' + e(r.tahun) + '"><input class="w2" data-k="catatan" maxlength="200" placeholder="' + e(T.d_cat) + '" value="' + e(r.catatan) + '">' + del + "</div>";
    return ri + '<input class="w2" data-k="judul" maxlength="120" placeholder="' + e(T.s_judul) + '" value="' + e(r.judul) + '">' + del + "</div>";
  }
  function listBox(fl, title, rows) {
    var rs = rows && rows.length ? rows : [{}];
    return '<fieldset class="gd-set"><legend>' + e(title) + '</legend><div class="gd-rows" data-rows="' + fl + '">' + rs.map(function (r) { return rowHtml(fl, r); }).join("") + '</div><button type="button" class="lnk" data-act="addrow" data-list="' + fl + '">+ ' + e(T.add_row) + "</button></fieldset>";
  }
  function formView(S) {
    var a = P || {}, restored = !!(S && S._r);
    function tv(k) { return S ? (S[k] == null ? "" : String(S[k])) : baseVal(k); }
    function lv(p) { if (S) return (S.links && S.links[p]) || ""; var l = baseRows("links").filter(function (x) { return x.platform === p; })[0]; return l ? l.url : ""; }
    function rv(fl) { return S ? (S[fl] || []) : baseRows(fl); }
    var mine = Object.keys(MINE).filter(function (k) { return FIELDS.indexOf(k) > -1; }), pb = mine.length && MINE[mine[0]].bukti_link || "";
    var more = !!(tv("nama_asli") || tv("label") || tv("tahun_aktif_selesai") || MORE_LINKS.some(function (p) { return lv(p); }) || rv("members").length || rv("alias").length || rv("songs").length || rv("discography").length);
    var pend = mine.length ? '<div class="gd-note">' + e(T.pend_h) + ": " + mine.map(function (k) { return e(T["l_" + k]) + ' <button type="button" class="lnk" data-act="dropf" data-field="' + k + '">' + e(T.drop) + "</button>"; }).join(" · ") + "</div>" : "";
    return head(T.form_h.replace("{a}", a.nama_panggung || "")) + '<form data-f="complete" novalidate><p class="meta">' + e(T.form_p) + "</p>" + (restored ? '<p class="gd-note">' + e(T.restored) + "</p>" : "") + pend +
      '<label class="f">' + e(T.l_bio_singkat) + '<textarea name="bio_singkat" rows="3" maxlength="500" placeholder="' + e(T.ph_bio) + '">' + e(tv("bio_singkat")) + '</textarea></label><p class="gd-cnt" id="gdCnt"></p>' +
      '<div class="f">' + e(T.l_genre) + '<div class="gd-chips">' + GENRES.map(function (g) { return '<button type="button" class="gd-chip" data-act="chip" data-g="' + e(g) + '">' + e(g) + "</button>"; }).join("") + '<button type="button" class="gd-chip" data-act="chip" data-g="">' + e(T.other) + '</button></div><input name="genre" maxlength="80" placeholder="' + e(T.genre_ph) + '" value="' + e(tv("genre")) + '"></div>' +
      '<div class="gd-two"><label class="f">' + e(T.l_kota_asal) + '<input name="kota_asal" maxlength="80" value="' + e(tv("kota_asal")) + '"></label><label class="f">' + e(T.since) + '<input name="tahun_aktif_mulai" inputmode="numeric" maxlength="4" placeholder="2018" value="' + e(tv("tahun_aktif_mulai")) + '"></label></div>' +
      '<div class="f">' + e(T.links_h) + "</div>" + FORM_LINKS.map(function (p) { return linkRow(p, lv(p)); }).join("") +
      '<label class="f">' + e(T.src_h) + '<input name="bukti" maxlength="300" inputmode="url" autocapitalize="off" placeholder="' + e(T.src_ph) + '" value="' + e(S ? S.bukti : pb) + '"></label>' +
      '<details class="gd-more"' + (more ? " open" : "") + "><summary>" + e(T.more) + "</summary>" +
      '<div class="gd-two"><label class="f">' + e(T.l_nama_asli) + '<input name="nama_asli" maxlength="120" value="' + e(tv("nama_asli")) + '"></label><label class="f">' + e(T.l_label) + '<input name="label" maxlength="80" value="' + e(tv("label")) + '"></label></div>' +
      '<div class="gd-two"><label class="f">' + e(T.l_nama_panggung) + '<input name="nama_panggung" maxlength="80" value="' + e(tv("nama_panggung")) + '"></label><label class="f">' + e(T.until) + '<input name="tahun_aktif_selesai" inputmode="numeric" maxlength="4" value="' + e(tv("tahun_aktif_selesai")) + '"></label></div>' +
      MORE_LINKS.map(function (p) { return linkRow(p, lv(p)); }).join("") +
      listBox("members", T.l_members, rv("members")) + listBox("alias", T.l_alias, rv("alias")) + listBox("songs", T.l_songs, rv("songs")) + listBox("discography", T.l_discography, rv("discography")) + "</details>" +
      '<p class="gd-sum" id="gdSum"></p><p class="gd-trust">' + e(T.trust) + "</p>" + foot(T.send) + '</form><p class="gd-sw"><button type="button" class="lnk" data-act="adv">' + e(T.adv) + "</button></p>";
  }
  function showForm(S) { show(formView(S)); var f = DLG.querySelector('form[data-f="complete"]'); if (f) formInput({ target: f.elements.genre }); }
  function rcell(r, k) { var i = r.querySelector('[data-k="' + k + '"]'); return i ? i.value : ""; }
  function readForm(f) {
    var el = f.elements, s = { links: {}, members: [], alias: [], songs: [], discography: [] };
    TEXTF.forEach(function (k) { s[k] = el[k] ? el[k].value : ""; });
    PLAT.forEach(function (p) { s.links[p] = el["l_" + p] ? el["l_" + p].value : ""; });
    s.bukti = el.bukti ? el.bukti.value : "";
    [].forEach.call(f.querySelectorAll("[data-ri]"), function (r) {
      var t = r.getAttribute("data-ri");
      if (t === "members") s.members.push({ nama: rcell(r, "nama"), peran: rcell(r, "peran"), masuk: rcell(r, "masuk"), keluar: rcell(r, "keluar"), status: rcell(r, "status") });
      else if (t === "alias") s.alias.push({ nama_lain: rcell(r, "nama_lain"), keterangan: rcell(r, "keterangan") });
      else if (t === "discography") s.discography.push({ judul: rcell(r, "judul"), jenis: rcell(r, "jenis"), tahun: rcell(r, "tahun"), catatan: rcell(r, "catatan") });
      else s.songs.push({ judul: rcell(r, "judul") });
    });
    return s;
  }
  /* Penghitung bio, jumlah bagian terisi, dan sorotan pilihan genre; dipanggil tiap ketikan di form. */
  function formInput(ev) {
    var t = ev && ev.target, f = t && t.form; if (!f || !f.dataset || f.dataset.f !== "complete") return;
    var s = readForm(f), n = 0, c = DLG.querySelector("#gdCnt"), m = DLG.querySelector("#gdSum"), tk = trim(s.genre).toLowerCase().split(",").map(trim);
    TEXTF.forEach(function (k) { if (k !== "nama_panggung" && trim(s[k])) n++; });
    PLAT.forEach(function (p) { if (trim(s.links[p])) n++; });
    ["members", "alias", "songs", "discography"].forEach(function (fl) { var rr = rowsToList(fl, s[fl]); if (!rr.ok || rr.arr.length) n++; });
    if (c) c.textContent = T.cnt.replace("{n}", s.bio_singkat.length);
    if (m) m.textContent = T.filled.replace("{n}", n);
    [].forEach.call(f.querySelectorAll(".gd-chip[data-g]"), function (b) { var g = b.getAttribute("data-g").toLowerCase(); b.classList.toggle("on", !!g && tk.indexOf(g) > -1); });
  }
  function planMsg(p) {
    if (p.field === "links" && p.why === "tidak_valid") return T.link_bad.replace("{p}", PL[p.platform]);
    if (p.field === "links" && p.why === "bukan_platform") return T.link_wrong.replace("{p}", PL[p.platform]);
    if (p.why === "baris") return T.row_bad.replace("{n}", p.row).replace("{x}", T["l_" + p.field]);
    return T["e_" + p.why] || T.e_umum;
  }
  function openForm(snapIn) {
    var sn = snapIn || loadSnap(); if (sn && !snapIn) sn._r = 1;
    var go = function () { showForm(sn); };
    loadSb().then(function (sb) { return sb.auth.getSession(); }).then(function (r) {
      var s = r.data && r.data.session; USER = s ? s.user : null; MINE = {};
      if (USER) loadMine().then(go, go); else go();
    }).catch(function (x) { show(head(T.prof) + "<p>" + e(why(x)) + "</p>"); });
  }
  function submitComplete(f) {
    var s = readForm(f), src = normSrc(s.bukti), pl;
    if (src === null) return say(T.src_bad, true);
    s.bukti = src; pl = planEdits(P, USER ? MINE : {}, s);
    if (!pl.ok) return say(planMsg(pl), true);
    if (!pl.ops.length) return say(T.nochange, true);
    if (!USER) { saveSnap(s); PEND = function () { sendComplete(s); }; PEND_FORM = true; return show(loginView(false)); }
    sendComplete(s);
  }
  /* Kirim tiap bagian yang berubah sebagai usulannya sendiri (sama seperti mode lanjutan), jadi database dan panel admin tidak berubah. */
  function sendComplete(s) {
    PEND_FORM = false; show(head(T.prof) + "<p>" + e(T.sending) + "</p>");
    loadMine().then(function () {
      var pl = planEdits(P, MINE, s), n = 0, i = 0, bk = trim(s.bukti) || null;
      if (!pl.ok) { showForm(s); return say(planMsg(pl), true); }
      if (!pl.ops.length) { clearSnap(); showForm(s); return say(T.nochange, true); }
      if (pl.removed.length && !(typeof confirm === "function" && confirm(T.clear_warn.replace("{x}", pl.removed.map(function (z) { return T["l_" + z.field] + ": " + z.text; }).join("\n"))))) return showForm(s);
      (function next() {
        if (i >= pl.ops.length) { clearSnap(); return show(doneView(T.ok_form.replace("{n}", n))); }
        var op = pl.ops[i++], old = MINE[op.field];
        (old ? SB.rpc("artist_replace_edit", { p_id: old.id, p_nilai: op.val, p_alasan: T.via_form, p_bukti: bk })
          : SB.from("artist_edits").insert({ artist_id: P.id, field: op.field, nilai_baru: op.val, alasan: T.via_form, bukti_link: bk }))
          .then(function (r) { if (r.error) throw r.error; n++; next(); })
          .catch(function (x) { showForm(s); say((n ? T.partial.replace("{n}", n) + " " : "") + why(x), true); });
      })();
    }, function (x) { showForm(s); say(why(x), true); });
  }
  function openEdit() {
    var done = function () { show(editView()); };
    MINE = {};
    SB.from("artist_edits").select("id,field,nilai_baru,alasan,bukti_link").eq("artist_id", P.id).eq("status", "pending").eq("dibuat_oleh", USER.id)
      .then(function (r) { (r.data || []).forEach(function (x) { MINE[x.field] = x; }); done(); }, done);
  }

  function onClick(ev) {
    var b = ev.target.closest("[data-act]"); if (!b || BUSY) return; var a = b.dataset.act;
    if (a === "close") return close();
    if (a === "adv") return withUser(openEdit);
    if (a === "chip") {
      var inp = b.form.elements.genre, g = b.dataset.g; if (!g) return inp.focus();
      var tk = inp.value.split(",").map(trim).filter(Boolean), ix = -1; tk.forEach(function (x, i) { if (x.toLowerCase() === g.toLowerCase()) ix = i; });
      if (ix > -1) tk.splice(ix, 1); else tk.push(g);
      if (tk.join(", ").length <= MAXLEN.genre) inp.value = tk.join(", ");
      return formInput({ target: inp });
    }
    if (a === "addrow") {
      var wrap = b.form.querySelector('[data-rows="' + b.dataset.list + '"]'), tmp = D.createElement("div");
      if (b.dataset.list === "songs" && wrap.querySelectorAll("[data-ri]").length >= 5) return;
      if (b.dataset.list === "discography" && wrap.querySelectorAll("[data-ri]").length >= 30) return;
      tmp.innerHTML = rowHtml(b.dataset.list, {}); wrap.appendChild(tmp.firstChild); return;
    }
    if (a === "delrow") {
      var fm = b.form, row = b.closest("[data-ri]"), wr = row.parentNode, tmp2 = D.createElement("div");
      wr.removeChild(row); if (!wr.querySelector("[data-ri]")) { tmp2.innerHTML = rowHtml(wr.getAttribute("data-rows"), {}); wr.appendChild(tmp2.firstChild); }
      return formInput({ target: fm.elements.genre });
    }
    if (a === "dropf") {
      var fld = b.dataset.field, my2 = MINE[fld], keep = readForm(b.form); if (!my2) return;
      busy(true); return SB.rpc("artist_cancel_edit", { p_id: my2.id }).then(function (r) { if (r.error) throw r.error; busy(false); delete MINE[fld]; showForm(keep); say(T.ok_drop); }).catch(function (x) { busy(false); say(why(x), true); });
    }
    if (a === "drop") {
      var my = MINE[b.form.elements.field.value]; if (!my) return;
      busy(true); return SB.rpc("artist_cancel_edit", { p_id: my.id }).then(function (r) { if (r.error) throw r.error; busy(false); show(doneView(T.ok_drop)); }).catch(function (x) { busy(false); say(why(x), true); });
    }
    if (a === "toreg") return show(loginView(true)); if (a === "tologin") return show(loginView(false));
    if (a === "google") { loadSb().then(function (sb) { return sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } }); }).then(function (r) { if (r && r.error) throw r.error; }).catch(function (x) { say(why(x), true); }); }
  }
  /* Ganti bagian yang diubah tanpa menghapus alasan dan link bukti yang sudah diketik. */
  function onChange(ev) {
    var t = ev.target; if (t.name !== "field" || t.form.dataset.f !== "edit") return;
    var al = t.form.elements.alasan.value, bk = t.form.elements.bukti.value, keep = !t.form.querySelector(".gd-note");
    show(editView(t.value));
    var el = DLG.querySelector("form").elements; if (keep && !MINE[t.value]) { el.alasan.value = al; el.bukti.value = bk; } el.field.focus();
  }
  /* Pratinjau link: memakai parseList yang sama dengan saat kirim, jadi yang terlihat di sini = yang akan terbaca. */
  function pvRender() {
    var box = DLG && DLG.querySelector("#gdPv"), f = box && box.closest("form"), txt, r, h;
    if (!box || !f || f.elements.field.value !== "links") return;
    txt = f.elements.val.value; if (!trim(txt)) { box.innerHTML = ""; return; }
    r = parseList("links", txt);
    if (!r.ok) { box.innerHTML = '<p class="pv-n">' + e(T.pv_none) + "</p>"; return; }
    h = '<p class="pv-h">' + e(T.pv_ok.replace("{n}", r.arr.length)) + "</p><ul>" + r.arr.map(function (x) {
      var host = ((/^https:\/\/([^\/?#]+)/i.exec(x.url) || [])[1] || "").replace(/^www\./i, "");
      return "<li><b>" + e(PL[x.platform] || x.platform) + (x.is_primary ? " ★" : "") + "</b> " + e(host) + "</li>";
    }).join("") + "</ul>";
    if (r.skipped && r.skipped.length) h += '<p class="pv-w">' + r.skipped.slice(0, 5).map(function (z) { return e(T.pv_skip.replace("{n}", z.line).replace("{x}", z.text)); }).join("<br>") + "</p>";
    box.innerHTML = h;
  }
  function onInput(ev) { if (ev && ev.target && ev.target.name === "val") pvRender(); }
  function onSubmit(ev) {
    ev.preventDefault(); if (BUSY) return; var f = ev.target, k = f.dataset.f, el = f.elements;
    if (k === "login" || k === "register") {
      var em = trim(el.email.value), pw = el.pass.value; if (!em || pw.length < 8 || (k === "register" && !trim(el.nick.value))) return say(T.e_umum, true);
      busy(true); var p = k === "login" ? SB.auth.signInWithPassword({ email: em, password: pw }) : SB.auth.signUp({ email: em, password: pw, options: { data: { nickname: trim(el.nick.value) }, emailRedirectTo: location.origin + location.pathname } });
      return p.then(function (r) { if (r.error) throw r.error; if (!r.data.session) { busy(false); return say(T.confirm); } USER = r.data.user; busy(false); afterLogin(); })
        .catch(function (x) { busy(false); say(why(x), true); });
    }
    if (k === "complete") return submitComplete(f);
    if (!P || !USER) return;
    if (k === "edit") {
      var field = el.field.value, val, skipN = 0, skipX = "";
      if (LISTS.indexOf(field) > -1) { var r = parseList(field, el.val.value); if (!r.ok) return say(T.line_err.replace("{n}", r.line), true); skipN = (r.skipped || []).length; skipX = (r.skipped || []).slice(0, 3).map(function (z) { return z.line + ": " + z.text; }).join("; "); var gone = removedItems(field, cur0(field), r.arr); if (gone.length && !(typeof confirm === "function" && confirm(T.drop_warn.replace("{x}", gone.join("\n"))))) return; val = JSON.stringify(r.arr); } else val = trim(el.val.value);
      var al = trim(el.alasan.value) || null; if (skipN) al = (T.skip_note.replace("{n}", skipN).replace("{x}", skipX) + (al ? " | " + al : "")).slice(0, 500); var  bk = trim(el.bukti.value) || null, old = MINE[field];
      busy(true); return (old ? SB.rpc("artist_replace_edit", { p_id: old.id, p_nilai: val, p_alasan: al, p_bukti: bk })
        : SB.from("artist_edits").insert({ artist_id: P.id, field: field, nilai_baru: val, alasan: al, bukti_link: bk }))
        .then(function (r) { if (r.error) throw r.error; busy(false); show(doneView(T.ok_edit + (skipN ? " " + T.skip_ok.replace("{n}", skipN) : ""))); }).catch(function (x) { busy(false); say(why(x), true); });
    }
    if (k === "report") {
      var kt = trim(el.ket.value); if (kt.length < 3) return say(T.e_umum, true);
      busy(true); return SB.from("artist_reports").insert({ artist_id: P.id, jenis: el.jenis.value, keterangan: kt })
        .then(function (r) { if (r.error) throw r.error; busy(false); show(doneView(T.ok_report)); }).catch(function (x) { busy(false); say(why(x), true); });
    }
    if (k === "photo") {
      var file = el.file.files && el.file.files[0];
      if (!file) return say(T.pick_file, true);
      if (["image/jpeg", "image/png", "image/webp"].indexOf(file.type) < 0 || !file.size || file.size > 5242880) return say(T.file_bad, true);
      if (!el.own.checked) return say(T.need_own, true);
      var ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg", path = USER.id + "/" + uuid() + "." + ext;
      busy(true); return SB.storage.from("artist-photos-queue").upload(path, file, { contentType: file.type, upsert: false }).then(function (r) { if (r.error) throw r.error;
        return SB.from("artist_photo_queue").insert({ artist_id: P.id, storage_path_private: path, caption: trim(el.caption.value) || null, sumber: trim(el.sumber.value) || null }).then(function (q) {
          if (q.error) { SB.storage.from("artist-photos-queue").remove([path]).then(function () {}, function () {}); throw q.error; } }); })
        .then(function () { busy(false); show(doneView(T.ok_photo)); }).catch(function (x) { busy(false); say(why(x), true); });
    }
  }
  SEC.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act;
    if (a === "edit") openForm();
    else if (a === "photo") withUser(function () { show(photoView()); });
    else if (a === "report") withUser(function () { show(reportView()); });
  });
  SEC.addEventListener("toggle", function (ev) { if (ev.target.id === "pfHist" && ev.target.open) loadHist(); }, true);

  /* ---- mulai ---- */
  var BACK = /[?&#](code|access_token)=/.test(location.href);
  var SEL = "id,slug,nama_panggung,nama_asli,genre,kota_asal,tahun_aktif_mulai,tahun_aktif_selesai,bio_singkat,label,verified,status," +
    "artist_links(platform,url,is_primary),artist_members(nama,peran,tahun_masuk,tahun_keluar,status),artist_alias(nama_lain,keterangan),artist_songs(urutan,judul),artist_discography(judul,jenis,tahun,catatan),artist_photos(storage_path,caption,sumber,is_main,created_at)";
  rest("artists?slug=eq." + encodeURIComponent(SLUG) + "&select=" + encodeURIComponent(SEL)).then(function (r) { if (r && r[0]) { P = r[0]; renderProf(); if (BACK && loadSnap()) openForm(); } }).catch(function () {});
  if (/[?&#](code|access_token)=/.test(location.href)) loadSb().then(function (sb) { return sb.auth.getSession(); }).then(function () { try { history.replaceState(null, "", location.pathname); } catch (er) {} }, function () {});
})();
