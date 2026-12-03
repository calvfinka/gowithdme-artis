import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = globalThis;
await import('../js/portal-core.js');
await import('../js/monetize-core.js');
await import('../js/regions.js');

const portalCore = globalThis.IB_PortalCore;
const monetizeCore = globalThis.IB_MonetizeCore;
const IB_MACRO = globalThis.IB_MACRO;
const IB_REGIONS = globalThis.IB_REGIONS;
const IB_GEO = globalThis.IB_GEO;

const SAMPLE_REGIONS = {
  'DKI Jakarta': ['Jakarta'],
  'Jawa Barat': ['Bandung', 'Cimahi', 'Garut', 'Bogor', 'Cirebon'],
  'Papua': ['Jayapura']
};

const SAMPLE_MACROS = {
  'Jabodetabek & Banten': ['DKI Jakarta'],
  'Jawa Barat': ['Jawa Barat'],
  'Maluku & Papua': ['Papua']
};

const SAMPLE_GEO = {
  Jakarta: [-6.2088, 106.8456],
  Bandung: [-6.9175, 107.6191],
  Cimahi: [-6.8722, 107.5425],
  Garut: [-7.2279, 107.9087],
  Bogor: [-6.595, 106.8166],
  Cirebon: [-6.732, 108.5523],
  Jayapura: [-2.5916, 140.669]
};

test('haversineKm measures Bandung-Cimahi within ~12km and Bandung-Jayapura >3000km', () => {
  const dCimahi = portalCore.haversineKm(SAMPLE_GEO.Bandung, SAMPLE_GEO.Cimahi);
  const dJayapura = portalCore.haversineKm(SAMPLE_GEO.Bandung, SAMPLE_GEO.Jayapura);
  assert.ok(dCimahi > 5 && dCimahi < 20, `expected ~10km, got ${dCimahi}`);
  assert.ok(dJayapura > 3500, `expected >3500km, got ${dJayapura}`);
});

test('getNearbyCities finds Cimahi and Garut within 60km of Bandung, excluding Cirebon & Jayapura', () => {
  const near = portalCore.getNearbyCities('Bandung', SAMPLE_GEO, 60);
  const names = near.map((x) => x.city);
  assert.ok(names.includes('Cimahi'));
  assert.ok(names.includes('Garut'));
  assert.ok(!names.includes('Cirebon'));
  assert.ok(!names.includes('Jayapura'));
});

test('filterEventsByLocation supports city + radiusKm, province, and macro region', () => {
  const events = [
    { id: 1, city: 'Bandung' },
    { id: 2, city: 'Cimahi' },
    { id: 3, city: 'Cirebon' },
    { id: 4, city: 'Jayapura' }
  ];

  const exact = portalCore.filterEventsByLocation(events, { city: 'Bandung', radiusKm: 0 }, SAMPLE_REGIONS, SAMPLE_GEO, SAMPLE_MACROS);
  assert.deepEqual(exact.map((e) => e.id), [1]);

  const withNearby = portalCore.filterEventsByLocation(events, { city: 'Bandung', radiusKm: 40 }, SAMPLE_REGIONS, SAMPLE_GEO, SAMPLE_MACROS);
  assert.deepEqual(withNearby.map((e) => e.id), [1, 2]);

  const byProv = portalCore.filterEventsByLocation(events, { prov: 'Jawa Barat' }, SAMPLE_REGIONS, SAMPLE_GEO, SAMPLE_MACROS);
  assert.deepEqual(byProv.map((e) => e.id), [1, 2, 3]);

  const byMacro = portalCore.filterEventsByLocation(events, { macro: 'Maluku & Papua' }, SAMPLE_REGIONS, SAMPLE_GEO, SAMPLE_MACROS);
  assert.deepEqual(byMacro.map((e) => e.id), [4]);
});

test('buildPartnerTicketUrl appends tracking params cleanly without breaking existing query params', () => {
  const url = monetizeCore.buildPartnerTicketUrl('https://tiket.example.com/konser?promo=early', 'ev-42', {
    utmSource: 'gowithdme',
    partnerRef: 'gwm_id'
  });
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('promo'), 'early');
  assert.equal(parsed.searchParams.get('utm_source'), 'gowithdme');
  assert.equal(parsed.searchParams.get('gwm_ev'), 'ev-42');
  assert.equal(parsed.searchParams.get('ref'), 'gwm_id');
  assert.equal(monetizeCore.buildPartnerTicketUrl('javascript:alert(1)', 'ev-1'), '');
});

test('rankPortalEvents promotes national and city sponsored events before organic events', () => {
  const ranked = monetizeCore.rankPortalEvents(
    [
      { id: 1, slug: 'organic-a' },
      { id: 2, slug: 'city-sponsor' },
      { id: 3, slug: 'national-sponsor' }
    ],
    { 'city-sponsor': 'city_spotlight', 'national-sponsor': 'national_portal' }
  );
  assert.deepEqual(ranked.map((e) => e.slug), ['national-sponsor', 'city-sponsor', 'organic-a']);
  assert.equal(ranked[0]._sponsored, true);
  assert.equal(ranked[2]._sponsored, false);
});

test('estimatePromoCampaign applies volume discounts and city tier multipliers', () => {
  const singleWeek = monetizeCore.estimatePromoCampaign({ tierId: 'city_spotlight', weeks: 1, city: 'Jakarta' });
  const fourWeeks = monetizeCore.estimatePromoCampaign({ tierId: 'city_spotlight', weeks: 4, city: 'Jakarta' });
  assert.equal(singleWeek.totalCostIdr, 149000);
  assert.equal(fourWeeks.discountPct, 15);
  assert.equal(fourWeeks.totalCostIdr, Math.round(149000 * 4 * 0.85));
  assert.ok(singleWeek.estClicks > 0 && singleWeek.estImpressions > singleWeek.estClicks);
});

test('formatRupiah memakai titik ribuan tanpa bergantung locale', () => {
  assert.equal(monetizeCore.formatRupiah(0), 'Rp0');
  assert.equal(monetizeCore.formatRupiah(999), 'Rp999');
  assert.equal(monetizeCore.formatRupiah(149000), 'Rp149.000');
  assert.equal(monetizeCore.formatRupiah(1234567.6), 'Rp1.234.568');
  assert.equal(monetizeCore.formatRupiah('abc'), 'Rp0');
  assert.equal(monetizeCore.formatRupiah(-5000), '-Rp5.000');
});

test('normalizeIdWhatsapp menormalkan nomor seluler Indonesia dan menolak yang lain', () => {
  const n = monetizeCore.normalizeIdWhatsapp;
  assert.equal(n('081234567890'), '6281234567890');
  assert.equal(n('0812-3456-7890'), '6281234567890');
  assert.equal(n('+62 812 3456 7890'), '6281234567890');
  assert.equal(n('6281234567890'), '6281234567890');
  assert.equal(n('81234567890'), '6281234567890');
  assert.equal(n(''), '');
  assert.equal(n(null), '');
  assert.equal(n('12345'), '');
  assert.equal(n('0212345678'), '');        // telepon rumah
  assert.equal(n('08123'), '');             // terlalu pendek
  assert.equal(n('08123456789012345'), ''); // terlalu panjang
});

test('validatePromoLead menunjuk kolom yang salah', () => {
  const v = monetizeCore.validatePromoLead;
  assert.deepEqual(v({ org: '', title: 'x y', wa: '081234567890' }), { ok: false, field: 'org' });
  assert.deepEqual(v({ org: 'EO', title: ' ', wa: '081234567890' }), { ok: false, field: 'title' });
  assert.deepEqual(v({ org: 'EO', title: 'Konser', wa: '123' }), { ok: false, field: 'wa' });
  assert.deepEqual(v({ org: 'EO', title: 'Konser', wa: '0812 3456 7890' }), { ok: true, field: '', wa: '6281234567890' });
  assert.equal(v(null).ok, false);
});

test('buildSponsorLeadArgs cocok dengan parameter RPC submit_sponsor_lead', () => {
  const est = monetizeCore.estimatePromoCampaign({ tierId: 'city_spotlight', weeks: 2, city: 'Bandung' });
  const a = monetizeCore.buildSponsorLeadArgs({ org: ' Acme ', title: 'Konser', wa: '081234567890', note: 'https://x.id', tierId: 'city_spotlight', city: 'Bandung' }, est);
  assert.deepEqual(Object.keys(a).sort(), ['p_budget', 'p_city', 'p_email', 'p_package', 'p_title', 'p_total', 'p_name', 'p_wa', 'p_weeks'].sort());
  assert.equal(a.p_name, 'Acme');
  assert.equal(a.p_wa, '6281234567890');
  assert.equal(a.p_weeks, 2);
  assert.equal(a.p_total, est.totalCostIdr);
  assert.equal(a.p_package, 'city_spotlight');
});

test('buildPromoOrderCode: format tetap, dan kode tidak bentrok walau dibuat di milidetik yang sama', () => {
  const same = Date.now();
  const codes = new Set();
  for (let i = 0; i < 500; i++) codes.add(monetizeCore.buildPromoOrderCode('Bandung', 'city_spotlight', same));
  assert.ok(codes.size >= 499, `terlalu banyak bentrok: ${codes.size}/500 unik`);
  for (const c of codes) assert.match(c, /^GWM-BAN-CTY-[A-Z2-9]{4}\d{4}$/);
  assert.equal(monetizeCore.buildPromoOrderCode('', 'free', 1234, 'ab'), 'GWM-IDN-FRE-AB1234');
  assert.match(monetizeCore.buildPromoOrderCode('Tangerang Selatan', 'national_portal', 99999, 'QQ'), /^GWM-TAN-NAT-QQ9999$/);
});

test('calculateTripSplitWithFee computes fair rounded split including optional host service fee', () => {
  const res = monetizeCore.calculateTripSplitWithFee(1000000, 4, 10, 5);
  assert.equal(res.bufferedTotal, 1100000);
  assert.equal(res.hostFeeTotal, 55000);
  assert.equal(res.grandTotal, 1155000);
  assert.equal(res.perPerson, 289000);
});

test('regions.js covers all 38 Indonesian provinces in IB_MACRO and 120+ cities with valid IB_GEO coordinates', () => {
  const provinces = Object.keys(IB_REGIONS);
  assert.equal(provinces.length, 38, `expected 38 provinces, got ${provinces.length}`);

  const macroProvs = Object.values(IB_MACRO).flat();
  assert.equal(macroProvs.length, 38, 'every province must belong to exactly one macro region');
  for (const prov of provinces) {
    assert.ok(macroProvs.includes(prov), `province ${prov} missing from IB_MACRO`);
  }

  let totalCities = 0;
  for (const prov of provinces) {
    for (const city of IB_REGIONS[prov]) {
      totalCities++;
      const coord = IB_GEO[city];
      assert.ok(Array.isArray(coord) && coord.length === 2, `missing IB_GEO for ${city}`);
      assert.ok(coord[0] >= -11.5 && coord[0] <= 6.5, `invalid latitude for ${city}: ${coord[0]}`);
      assert.ok(coord[1] >= 94.5 && coord[1] <= 141.5, `invalid longitude for ${city}: ${coord[1]}`);
    }
  }
  assert.ok(totalCities >= 120, `expected >= 120 cities, got ${totalCities}`);
});


test('estimatePromoCampaign memberi rentang, biaya per hari, dan CPM', () => {
  const e = monetizeCore.estimatePromoCampaign({ tierId: 'city_spotlight', weeks: 2, city: 'Bandung' });
  assert.ok(e.impressionsLow < e.estImpressions && e.estImpressions < e.impressionsHigh);
  assert.ok(e.clicksLow < e.estClicks && e.estClicks < e.clicksHigh);
  assert.equal(e.costPerDayIdr, Math.round(e.totalCostIdr / 14));
  assert.ok(e.cpmIdr > 0);
  const free = monetizeCore.estimatePromoCampaign({ tierId: 'free', weeks: 1, city: 'Bandung' });
  assert.equal(free.cpmIdr, 0);
  assert.equal(free.estCpcIdr, 0);
});

test('recommendPromoTier: anggaran kecil tetap gratis, lokal vs nasional, batas 12 minggu', () => {
  const r = monetizeCore.recommendPromoTier;
  assert.deepEqual(r(0, 'local'), { tierId: 'free', weeks: 1 });
  assert.deepEqual(r(100000, 'national'), { tierId: 'free', weeks: 1 });
  assert.deepEqual(r(500000, 'local'), { tierId: 'city_spotlight', weeks: 3 });
  assert.deepEqual(r(500000, 'national'), { tierId: 'national_portal', weeks: 1 });
  assert.equal(r(999999999, 'local').weeks, 12);
  assert.equal(r('abc', 'local').tierId, 'free');
});

test('buildHousePitch memakai harga paket kota dan menandai kota', () => {
  const p = monetizeCore.buildHousePitch('Bandung');
  assert.equal(p.city, 'Bandung');
  assert.equal(p.priceFromIdr, 149000);
  assert.ok(p.impressionsHigh > p.impressionsLow && p.impressionsLow > 0);
  assert.equal(monetizeCore.buildHousePitch('semua').city, '');
});

test('buildPromoMessage: catatan opsional dan penanda belum tercatat', () => {
  const base = { code: 'GWM-X', org: ' Acme ', title: 'Konser', tierId: 'city_spotlight', weeks: 2, city: 'Bandung', totalCostIdr: 274160, wa: '62812345678' };
  const a = monetizeCore.buildPromoMessage({ ...base, synced: true });
  assert.ok(a.includes('Order Promosi GWM-X\n') && !a.includes('belum tercatat') && !a.includes('Catatan'));
  assert.ok(a.includes('Brand/EO: Acme') && a.includes('Rp274.160'));
  const b = monetizeCore.buildPromoMessage({ ...base, synced: false, note: 'https://x.id' });
  assert.ok(b.includes('(belum tercatat di server)') && b.endsWith('Catatan: https://x.id'));
});

test('rankNearbyByEvents: kota ber-event naik ke atas, seri diurutkan jarak lalu nama', () => {
  const rank = portalCore.rankNearbyByEvents;
  const near = [{ city: 'Cimahi', distanceKm: 10 }, { city: 'Lembang', distanceKm: 12 }, { city: 'Garut', distanceKm: 47 }, { city: 'Subang', distanceKm: 41 }];
  const evs = [{ city: 'Garut' }, { city: 'Garut' }, { city: 'Subang' }, { city: 'Lembang' }, null, {}];
  const r = rank(near, evs);
  assert.deepEqual(r.map(x => x.city), ['Garut', 'Lembang', 'Subang', 'Cimahi']);
  assert.equal(r[0].events, 2);
  assert.equal(r[3].events, 0);
  assert.deepEqual(rank(null, null), []);
});

test('topArtistsByEvents: batas minimal, urutan event lalu kota, satu event sekali per artis', () => {
  const split = ev => String(ev.lineup || '').split(',').map(x => x.trim()).filter(Boolean).map(x => ({ k: x.toLowerCase(), label: x }));
  const evs = [
    { lineup: 'Perunggu, Hindia', city: 'Jakarta' },
    { lineup: 'Perunggu', city: 'Bandung' },
    { lineup: 'Perunggu, Perunggu', city: 'Bandung' },
    { lineup: 'Hindia, Dongker', city: 'Malang' },
    { lineup: 'Dongker', city: 'Malang' },
    { lineup: 'Solo Aja', city: 'Solo' },
    null
  ];
  const r = portalCore.topArtistsByEvents(evs, split, { min: 2, limit: 5 });
  assert.deepEqual(r.map(x => x.label), ['Perunggu', 'Hindia', 'Dongker']);
  assert.equal(r[0].events, 3);
  assert.equal(r[0].cities, 2);
  assert.equal(r[1].cities, 2);
  assert.equal(r[2].cities, 1);
  assert.equal(portalCore.topArtistsByEvents(evs, split, { min: 2, limit: 1 }).length, 1);
  assert.deepEqual(portalCore.topArtistsByEvents(evs, null), []);
  assert.deepEqual(portalCore.topArtistsByEvents(null, split), []);
});

test('resolveProvince: penulisan berbeda tetap dikenali, kabupaten yang sebelumnya hilang kini terpetakan', () => {
  const rp = c => portalCore.resolveProvince(c, IB_REGIONS);
  assert.equal(rp('Pangkal Pinang'), 'Kepulauan Bangka Belitung');
  assert.equal(rp('Kota Bandung'), 'Jawa Barat');
  assert.equal(rp('Kab. Garut'), 'Jawa Barat');
  assert.equal(rp('Lombok Barat'), 'Nusa Tenggara Barat');
  assert.equal(rp('Sumbawa Barat'), 'Nusa Tenggara Barat');
  assert.equal(rp('Toba'), 'Sumatera Utara');
  assert.equal(rp('Indragiri Hulu'), 'Riau');
  assert.equal(rp('Bangka Barat'), 'Kepulauan Bangka Belitung');
  assert.equal(rp('Lampung Selatan'), 'Lampung');
  assert.equal(rp('Atlantis'), '');
  assert.equal(rp('semua'), '');
});

test('buildRegionPulse: semua wilayah besar tampil, porsi dari event terpetakan, penanda wilayah pengunjung, event tak terpetakan dihitung', () => {
  const evs = [
    ...Array(4).fill({ city: 'Bandung' }), ...Array(2).fill({ city: 'Jakarta' }),
    { city: 'Makassar' }, { city: 'Kota Antah Berantah' }, { city: '' }, null
  ];
  const r = portalCore.buildRegionPulse(evs, IB_REGIONS, IB_MACRO, 'Jawa Barat');
  assert.equal(r.rows.length, Object.keys(IB_MACRO).length);
  assert.equal(r.mapped, 7);
  assert.equal(r.total, 8);
  assert.equal(r.unmapped, 1);
  assert.equal(r.rows[0].macro, 'Jawa Barat');
  assert.equal(r.rows[0].count, 4);
  assert.equal(r.rows[0].pct, 57);
  assert.equal(r.rows[0].mine, true);
  assert.equal(r.rows.filter(x => x.mine).length, 1);
  assert.equal(r.rows.find(x => x.macro === 'Sulawesi').count, 1);
  assert.equal(r.rows.find(x => x.macro === 'Kalimantan').count, 0);
  assert.equal(r.rows.reduce((a, x) => a + x.count, 0), r.mapped);
  const same = portalCore.buildRegionPulse([], IB_REGIONS, IB_MACRO, '');
  assert.deepEqual(same.rows.map(x => x.macro), Object.keys(IB_MACRO));
  assert.equal(same.mapped, 0);
  assert.equal(same.rows[0].pct, 0);
});

test('data wilayah: setiap provinsi di IB_REGIONS masuk tepat satu wilayah besar', () => {
  const inMacro = {};
  Object.values(IB_MACRO).forEach(ps => ps.forEach(p => { inMacro[p] = (inMacro[p] || 0) + 1; }));
  Object.keys(IB_REGIONS).forEach(p => assert.equal(inMacro[p], 1, p));
});
