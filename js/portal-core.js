(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.IB_PortalCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  function haversineKm(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) return Infinity;
    var lat1 = Number(a[0]);
    var lon1 = Number(a[1]);
    var lat2 = Number(b[0]);
    var lon2 = Number(b[1]);
    if (!Number.isFinite(lat1) || !Number.isFinite(lon1) || !Number.isFinite(lat2) || !Number.isFinite(lon2)) {
      return Infinity;
    }
    var R = 6371;
    var dLat = toRad(lat2 - lat1);
    var dLon = toRad(lon2 - lon1);
    var sinLat = Math.sin(dLat / 2);
    var sinLon = Math.sin(dLon / 2);
    var h = sinLat * sinLat + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLon * sinLon;
    return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  // Nama kota dari data event kadang berbeda penulisan ("Pangkal Pinang" vs "Pangkalpinang", "Kab. X", "Kota X").
  // Dicocokkan persis dulu, lalu dengan nama yang dinormalisasi (huruf kecil, tanpa awalan Kota/Kab., spasi, dan tanda baca).
  function normCity(s) {
    var t = String(s || '').toLowerCase();
    if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return t.replace(/^(kabupaten|kab\.?|kota administrasi|kota)\s+/, '').replace(/[^a-z0-9]/g, '');
  }
  var normIdx = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function normIndex(regions) {
    var idx = normIdx && normIdx.get(regions);
    if (idx) return idx;
    idx = {};
    Object.keys(regions).forEach(function (p) {
      regions[p].forEach(function (c) {
        var k = normCity(c);
        if (k && !idx[k]) idx[k] = p;
      });
    });
    if (normIdx) normIdx.set(regions, idx);
    return idx;
  }

  function resolveProvince(city, regions) {
    if (!city || city === 'semua' || !regions) return '';
    var keys = Object.keys(regions);
    for (var i = 0; i < keys.length; i++) {
      if (regions[keys[i]].indexOf(city) > -1) return keys[i];
    }
    var k = normCity(city);
    return (k && normIndex(regions)[k]) || '';
  }

  function resolveMacroRegion(province, macroRegions) {
    if (!province || !macroRegions) return '';
    var keys = Object.keys(macroRegions);
    for (var i = 0; i < keys.length; i++) {
      if (macroRegions[keys[i]].indexOf(province) > -1) return keys[i];
    }
    return '';
  }

  function getNearbyCities(city, geo, maxKm) {
    if (!city || city === 'semua' || !geo || !geo[city]) return [];
    var radius = Number(maxKm) > 0 ? Number(maxKm) : 60;
    var origin = geo[city];
    var out = [];
    var names = Object.keys(geo);
    for (var i = 0; i < names.length; i++) {
      var target = names[i];
      if (target === city) continue;
      var dist = haversineKm(origin, geo[target]);
      if (dist <= radius) {
        out.push({ city: target, distanceKm: Math.round(dist) });
      }
    }
    out.sort(function (a, b) {
      return a.distanceKm - b.distanceKm || a.city.localeCompare(b.city);
    });
    return out;
  }

  // Kota sekitar + jumlah event aktif per kota; kota yang punya event naik ke atas, lalu yang lebih dekat.
  function rankNearbyByEvents(nearby, events) {
    var cnt = {};
    (Array.isArray(events) ? events : []).forEach(function (ev) {
      if (ev && ev.city) cnt[ev.city] = (cnt[ev.city] || 0) + 1;
    });
    return (Array.isArray(nearby) ? nearby : []).map(function (n) {
      return { city: n.city, distanceKm: n.distanceKm, events: cnt[n.city] || 0 };
    }).sort(function (a, b) {
      return b.events - a.events || a.distanceKm - b.distanceKm || a.city.localeCompare(b.city);
    });
  }

  // Artis dengan event terbanyak. artistsFn(ev) -> [{k,label}] (di situs: IB_Facets.artists, sudah membuang "line-up menyusul").
  // Satu event dihitung sekali per artis. Hanya artis dengan >= min event yang ikut, supaya daftar tidak berisi nama sekali tampil.
  function topArtistsByEvents(events, artistsFn, opts) {
    var o = opts || {};
    var min = o.min > 0 ? o.min : 2, limit = o.limit > 0 ? o.limit : 5;
    var map = {};
    if (typeof artistsFn !== 'function') return [];
    (Array.isArray(events) ? events : []).forEach(function (ev) {
      if (!ev) return;
      var seen = {};
      (artistsFn(ev) || []).forEach(function (a) {
        if (!a || !a.k || seen[a.k]) return;
        seen[a.k] = true;
        var m = map[a.k] || (map[a.k] = { key: a.k, label: a.label, events: 0, cityMap: {} });
        m.events++;
        if (ev.city) m.cityMap[ev.city] = true;
      });
    });
    return Object.keys(map).map(function (k) {
      var m = map[k];
      return { key: m.key, label: m.label, events: m.events, cities: Object.keys(m.cityMap).length };
    }).filter(function (m) { return m.events >= min; }).sort(function (a, b) {
      return b.events - a.events || b.cities - a.cities || a.label.localeCompare(b.label);
    }).slice(0, limit);
  }

  function filterEventsByLocation(events, opts, regions, geo, macroRegions) {
    var list = Array.isArray(events) ? events : [];
    var o = opts || {};
    var city = o.city && o.city !== 'semua' ? o.city : '';
    var prov = o.prov || '';
    var macro = o.macro || '';
    var radiusKm = Number(o.radiusKm) || 0;

    if (city) {
      var allowed = {};
      allowed[city] = true;
      if (radiusKm > 0 && geo && geo[city]) {
        var near = getNearbyCities(city, geo, radiusKm);
        for (var i = 0; i < near.length; i++) {
          allowed[near[i].city] = true;
        }
      }
      return list.filter(function (ev) {
        return !!(ev && ev.city && allowed[ev.city]);
      });
    }

    if (prov && regions && regions[prov]) {
      var provCities = regions[prov];
      return list.filter(function (ev) {
        return !!(ev && ev.city && provCities.indexOf(ev.city) > -1);
      });
    }

    if (macro && macroRegions && macroRegions[macro] && regions) {
      var macroProvs = macroRegions[macro];
      var macroCityMap = {};
      for (var p = 0; p < macroProvs.length; p++) {
        var cs = regions[macroProvs[p]] || [];
        for (var j = 0; j < cs.length; j++) {
          macroCityMap[cs[j]] = true;
        }
      }
      return list.filter(function (ev) {
        return !!(ev && ev.city && macroCityMap[ev.city]);
      });
    }

    return list.slice();
  }

  function summarizeRegionDensity(events, regions, macroRegions) {
    var byCity = {};
    var byProv = {};
    var byMacro = {};
    var list = Array.isArray(events) ? events : [];
    for (var i = 0; i < list.length; i++) {
      var ev = list[i];
      if (!ev || !ev.city) continue;
      byCity[ev.city] = (byCity[ev.city] || 0) + 1;
      var p = resolveProvince(ev.city, regions);
      if (p) {
        byProv[p] = (byProv[p] || 0) + 1;
        var m = resolveMacroRegion(p, macroRegions);
        if (m) byMacro[m] = (byMacro[m] || 0) + 1;
      }
    }
    return { byCity: byCity, byProv: byProv, byMacro: byMacro };
  }

  // Denyut wilayah: SEMUA wilayah besar (bukan hanya 6 teratas), dengan jumlah, porsi (%), dan penanda wilayah pengunjung.
  // mapped = event yang kotanya dikenali; unmapped = event berkota yang belum terpetakan (ditampilkan, tidak dibuang diam-diam).
  function buildRegionPulse(events, regions, macroRegions, userMacro) {
    var dens = summarizeRegionDensity(events, regions, macroRegions);
    var names = Object.keys(macroRegions || {});
    var mapped = 0, total = 0;
    var list = Array.isArray(events) ? events : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].city) total++;
    names.forEach(function (m) { mapped += dens.byMacro[m] || 0; });
    var rows = names.map(function (m, idx) {
      var n = dens.byMacro[m] || 0;
      return {
        macro: m, count: n, order: idx,
        pct: mapped ? Math.round(n / mapped * 100) : 0,
        mine: !!userMacro && m === userMacro
      };
    }).sort(function (a, b) { return b.count - a.count || a.order - b.order; });
    return { rows: rows, mapped: mapped, total: total, unmapped: total - mapped };
  }

  return {
    haversineKm: haversineKm,
    resolveProvince: resolveProvince,
    resolveMacroRegion: resolveMacroRegion,
    getNearbyCities: getNearbyCities,
    rankNearbyByEvents: rankNearbyByEvents,
    topArtistsByEvents: topArtistsByEvents,
    filterEventsByLocation: filterEventsByLocation,
    summarizeRegionDensity: summarizeRegionDensity,
    buildRegionPulse: buildRegionPulse,
    normCity: normCity
  };
});
