// Builds assets/routes/<theme>.json from OpenStreetMap.
// Run in a browser console (any page): it fetches from the public Overpass API and prints JSON to save.
// Data © OpenStreetMap contributors, ODbL 1.0 — the output is a derived database, also under the ODbL.
//
// For each route it takes the named road inside a thin corridor, traces the road's centre line,
// projects every building onto it and records, per side of the road (left/right of travel):
//   [start m, frontage m, floors (0 = unknown), kind, setback m]
// plus places of worship as landmarks and whether a railway runs alongside.

const ROUTES = {
  galle:  { road: 'Galle Road',   from: [6.9118, 79.8494], to: [6.8885, 79.8556], halfWidth: 0.0007, travel: 'south' },
  marine: { road: 'Marine Drive', from: [6.9105, 79.8468], to: [6.8840, 79.8532], halfWidth: 0.0009, travel: 'south' },
  pettah: { road: 'Main Street',  from: [6.9380, 79.8470], to: [6.9420, 79.8630], halfWidth: 0.0006, travel: 'east' },
};

function corridor(a, b, w) {
  const dx = b[1] - a[1], dy = b[0] - a[0], L = Math.hypot(dx, dy), nx = -dy / L * w, ny = dx / L * w;
  return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]
    .map(p => p[0].toFixed(5) + ' ' + p[1].toFixed(5)).join(' ');
}

async function fetchRoute(r) {
  const poly = corridor(r.from, r.to, r.halfWidth);
  const q = `[out:json][timeout:50];
(way["highway"]["name"="${r.road}"](poly:"${poly}");
 way["building"](poly:"${poly}");
 nwr["amenity"="place_of_worship"](poly:"${poly}");
 way["railway"="rail"](poly:"${poly}"););
out tags geom;`;
  for (const server of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
    const res = await fetch(server, { method: 'POST', body: 'data=' + encodeURIComponent(q) });
    const txt = await res.text();
    if (res.ok && txt.trim().startsWith('{')) return JSON.parse(txt);
  }
  throw new Error('Overpass busy; try again later');
}

function makeProfile(j, travel) {
  const els = j.elements;
  const all = els.filter(e => e.type === 'way' && e.tags?.highway && e.geometry).flatMap(r => r.geometry);
  const lat0 = all.reduce((a, p) => a + p.lat, 0) / all.length, lon0 = all.reduce((a, p) => a + p.lon, 0) / all.length;
  const k = Math.cos(lat0 * Math.PI / 180);
  const P = (lat, lon) => [(lon - lon0) * 111320 * k, (lat - lat0) * 110540];           // metres east, north
  const pts = all.map(p => P(p.lat, p.lon));
  let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of pts) { sxx += x * x; syy += y * y; sxy += x * y; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);                                     // road's main direction
  let u = [Math.cos(ang), Math.sin(ang)];
  if ((travel === 'south' && u[1] > 0) || (travel === 'east' && u[0] < 0)) u = [-u[0], -u[1]];
  const n = [-u[1], u[0]];                                                               // left of travel
  const T = p => p[0] * u[0] + p[1] * u[1], N = p => p[0] * n[0] + p[1] * n[1];
  const ts = pts.map(T), tmin = Math.min(...ts), tmax = Math.max(...ts);
  const BIN = 10, nb = Math.ceil((tmax - tmin) / BIN) + 1, sum = new Array(nb).fill(0), cnt = new Array(nb).fill(0);
  for (const p of pts) { const b = Math.floor((T(p) - tmin) / BIN); sum[b] += N(p); cnt[b]++; }
  const off = []; let last = 0;
  for (let i = 0; i < nb; i++) { if (cnt[i]) last = sum[i] / cnt[i]; off.push(last); }
  const sm = off.map((_, i) => { let a = 0, c = 0; for (let d = -3; d <= 3; d++) if (off[i + d] !== undefined) { a += off[i + d]; c++; } return a / c; });
  const centre = t => sm[Math.max(0, Math.min(nb - 1, Math.floor((t - tmin) / BIN)))];
  const kindOf = tg => {
    if (tg.amenity === 'place_of_worship' || ['temple', 'mosque', 'church'].includes(tg.building)) {
      if (tg.religion === 'muslim' || tg.building === 'mosque') return 'mosque';
      if (tg.religion === 'hindu') return 'kovil';
      if (tg.religion === 'buddhist') return 'buddhist';
      return 'church';
    }
    const b = tg.building;
    if (b === 'office' || b === 'hotel' || b === 'bank') return 'modern';
    if (b === 'apartments' || (b === 'residential' && +tg['building:levels'] >= 5)) return 'tower';
    if (b === 'house' || b === 'detached' || b === 'residential') return 'house';
    if (b === 'construction' || tg.construction) return 'construction';
    if (tg.historic) return 'colonial';
    return 'shop';
  };
  const items = { left: [], right: [] }, landmarks = [];
  for (const e of els) {
    const tg = e.tags || {};
    if (e.type === 'node' && tg.amenity === 'place_of_worship') {
      const p = P(e.lat, e.lon), t = T(p), w = N(p) - centre(t);
      if (t >= tmin && t <= tmax) landmarks.push({ s: Math.round(t - tmin), side: w > 0 ? -1 : 1, kind: kindOf(tg), name: tg.name || '' });
      continue;
    }
    if (!(tg.building || tg.amenity === 'place_of_worship') || !e.geometry || tg.highway) continue;
    const vs = e.geometry.map(g => P(g.lat, g.lon));
    const vt = vs.map(T), vw = vs.map((p, i) => N(p) - centre(vt[i]));
    const meanW = vw.reduce((a, b) => a + b, 0) / vw.length;
    const near = Math.min(...vw.map(Math.abs));
    const t0 = Math.min(...vt), t1 = Math.max(...vt);
    if (near > 32 || t1 < tmin || t0 > tmax || Math.sign(Math.min(...vw)) !== Math.sign(Math.max(...vw))) continue;
    const lv = parseFloat(tg['building:levels']) || (parseFloat(tg.height) ? parseFloat(tg.height) / 3.2 : 0);
    const kind = kindOf(tg);
    items[meanW > 0 ? 'left' : 'right'].push({ s0: t0 - tmin, s1: t1 - tmin, near, levels: Math.round(lv), kind });
    if (['mosque', 'kovil', 'buddhist', 'church'].includes(kind)) landmarks.push({ s: Math.round((t0 + t1) / 2 - tmin), side: meanW > 0 ? -1 : 1, kind, name: tg.name || '' });
  }
  const front = list => {             // where footprints overlap along the road, the one nearest the road wins
    list.sort((a, b) => a.near - b.near);
    const taken = [];
    for (const b of list) {
      let segs = [[b.s0, b.s1]];
      for (const t of taken) segs = segs.flatMap(([a, c]) => (c <= t.s0 || a >= t.s1) ? [[a, c]] : [[a, t.s0], [t.s1, c]].filter(([x, y]) => y - x > 2));
      for (const [a, c] of segs) if (c - a >= 3) taken.push({ ...b, s0: a, s1: c });
    }
    taken.sort((a, b) => a.s0 - b.s0);
    const line = taken.map(b => b.near).sort((a, b) => a - b)[Math.floor(taken.length * 0.2)] || 8;   // the usual building line
    return taken.map(b => [Math.round(b.s0), Math.round(b.s1 - b.s0), b.levels, b.kind, +Math.max(0, Math.min(6, b.near - line)).toFixed(1)]);
  };
  return { length: Math.round(tmax - tmin), left: front(items.left), right: front(items.right), landmarks, rail: els.some(e => e.tags?.railway === 'rail') };
}

(async () => {
  for (const [theme, r] of Object.entries(ROUTES)) {
    const p = makeProfile(await fetchRoute(r), r.travel);
    console.log(theme, JSON.stringify({
      _source: 'Derived from OpenStreetMap data © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0: https://www.openstreetmap.org/copyright. This derived database is also made available under the ODbL.',
      _road: r.road, _travel: r.travel, _fetched: new Date().toISOString().slice(0, 10), ...p,
    }));
  }
})();
