// Rechenlogik und Speicher, ohne Oberfläche.

// Reihenfolge der Werte in jedem Lebensmittel: [Schlüssel, Name, Einheit, Nachkommastellen]
export const N = [
  ['kcal', 'Kalorien', 'kcal', 0], ['p', 'Eiweiß', 'g', 0], ['c', 'Kohlenhydrate', 'g', 0], ['f', 'Fett', 'g', 0],
  ['sat', 'Gesättigte Fettsäuren', 'g', 1], ['sug', 'Zucker', 'g', 1], ['fib', 'Ballaststoffe', 'g', 1], ['salt', 'Salz', 'g', 1],
  ['mg', 'Magnesium', 'mg', 0], ['zn', 'Zink', 'mg', 1], ['fe', 'Eisen', 'mg', 1], ['ca', 'Calcium', 'mg', 0], ['k', 'Kalium', 'mg', 0],
  ['d', 'Vitamin D', 'µg', 1], ['b12', 'Vitamin B12', 'µg', 1], ['b6', 'Vitamin B6', 'mg', 1], ['fol', 'Folat', 'µg', 0],
  ['vc', 'Vitamin C', 'mg', 0], ['a', 'Vitamin A', 'µg', 0], ['e', 'Vitamin E', 'mg', 1],
];
export const I = Object.fromEntries(N.map((n, i) => [n[0], i]));

// Tagesbedarf [Männer, Frauen], Obergrenze. Bedarf: D-A-CH-Referenzwerte 25 bis 51 Jahre (Stand 2024),
// Obergrenzen: EFSA 2024. null, wo es keine gibt oder sie nur für Präparate gilt.
const MICRO = {
  mg: [350, 300, null], zn: [14, 8, 25], fe: [11, 16, 40], ca: [1000, 1000, 2500], k: [4000, 4000, null], d: [20, 20, 100],
  b12: [4, 4, null], b6: [1.6, 1.4, 12], fol: [300, 300, null], vc: [110, 95, null], a: [850, 700, null], e: [14, 12, 300],
};

// [Name, Überschuss oder Defizit in kcal für Männer, für Frauen]. Bei meist kleinerem Körper entspricht das
// einem ähnlichen Tempo: etwa 0,25 bis 0,5 % Zunahme (Iraki 2019) oder 0,5 bis 1 % Abnahme je Woche (Helms 2014).
export const PHASES = { bulk: ['Masse', 300, 200], hold: ['Halten', 0, 0], cut: ['Diät', -500, -400] };
export const phaseDelta = p => PHASES[p.phase][p.sex === 'w' ? 2 : 1];
export const ACTIVITY = [
  [1.3, 'Kaum Bewegung'], [1.45, 'Sitzender Job, 1–3× Training'], [1.6, 'Sitzender Job, 4–6× Training'],
  [1.75, 'Körperlicher Job oder täglich Training'], [1.95, 'Schwere Arbeit plus Training'],
];

const r10 = x => Math.round(x / 10) * 10;

/** Bereiche je Phase und Geschlecht aus Studien. Eiweiß in g je kg Körpergewicht: Morton 2018, Iraki 2019; Frauen:
 *  Malowany 2019 (Bedarf im Schnitt 1,49 g), Sims 2023 (bis 2,2 g). Diät: Helms 2014, 2,3 bis 3,1 g je kg fettfreie Masse,
 *  umgerechnet mit etwa 12 bis 22 % Körperfett bei Männern und 23 bis 27 % bei Frauen. Fett als Anteil der Kalorien:
 *  Iraki 2019, Diät: Helms 2014, Untergrenze 20 %, weil fettarme Kost bei Männern Testosteron senkt (Whittaker 2021). */
const RANGES = {
  bulk: { m: [1.6, 2.2], w: [1.5, 2.2], f: [.2, .35] },
  hold: { m: [1.6, 2.2], w: [1.5, 2.2], f: [.2, .35] },
  cut: { m: [1.8, 2.7], w: [1.7, 2.4], f: [.2, .3] },
};
export const ranges = p => ({ p: RANGES[p.phase][p.sex === 'w' ? 'w' : 'm'], f: RANGES[p.phase].f });
/** Salz-Obergrenze in g: mittlere Stufe der DASH-Sodium-Studie (100 mmol Natrium je 2.100 kcal), wächst mit den Kalorien.
 *  Nie unter 5,8 g (2.300 mg Natrium, National Academies 2019) und vorsichtshalber nie über 10 g. */
export const saltMax = kcal => Math.min(10, Math.max(5.8, Math.round(kcal / 2100 * 58) / 10));

/** Tagesziele und Zielbereiche aus Profil und aktuellem Gewicht. */
export function targets(p, kg) {
  const bmr = 10 * kg + 6.25 * p.height - 5 * p.age + (p.sex === 'w' ? -161 : 5); // Mifflin-St.-Jeor
  const calc = r10(bmr * p.activity);
  const tdee = p.tdee || calc;
  const kcal = Math.max(1200, tdee + (p.delta ?? phaseDelta(p)));
  const prot = Math.round(p.proteinKg * kg), fat = Math.round(p.fatKg * kg);
  const carb = Math.max(0, Math.round((kcal - prot * 4 - fat * 9) / 4));
  const goal = Array(N.length).fill(null), zone = Array(N.length).fill(null);
  const set = (k, g, lo, hi) => { goal[I[k]] = g; zone[I[k]] = [lo, hi]; };
  const { p: pr, f: fr } = ranges(p);
  set('kcal', kcal, kcal * .95, kcal * 1.05);
  set('p', prot, Math.min(prot, pr[0] * kg), Math.max(prot, pr[1] * kg));
  set('f', fat, Math.min(fat, kcal * fr[0] / 9), Math.max(fat, kcal * fr[1] / 9));
  set('c', carb, carb * .85, carb * 1.15);
  set('fib', 30, 25, null); // Reynolds 2019: größter Nutzen ab 25 bis 29 g
  set('sat', null, 0, kcal * .1 / 9);
  set('salt', null, 0, saltMax(kcal));
  for (const k in MICRO) set(k, MICRO[k][p.sex === 'w' ? 1 : 0], MICRO[k][p.sex === 'w' ? 1 : 0], MICRO[k][2]);
  return { bmr: Math.round(bmr), calc, tdee, kcal, goal, zone };
}

export const factor = e => (e.unit === 'g' || e.unit === 'ml' ? e.amt / 100 : e.amt);

/** Kollagen je 100 g: 21. Wert eines Lebensmittels. Ohne Angabe bei Kollagenpulver am Namen erkannt, sonst null. */
const powder = f => /[ck]ollagen/i.test(f.name) && f.v[1] >= 50;
export const collagen = f => f.v[N.length] ?? (powder(f) ? (f.v[1] >= 85 ? 100 : f.v[1]) : null);
/** Werte, wie sie im Tagebuch zählen: Eiweiß aus Kollagen (etwa 90 % davon) fällt weg, die Kalorien bleiben. */
export function counted(f) {
  const c = collagen(f); if (!(c > 0) || f.v[1] == null) return f.v;
  const v = f.v.slice(); v[1] = powder(f) ? 0 : Math.max(0, v[1] - c * .9); return v;
}

/** Summe von Einträgen; miss zählt je Nährstoff die Einträge ohne Angabe. */
export function sum(entries) {
  const v = Array(N.length).fill(0), miss = Array(N.length).fill(0);
  let col = 0;
  for (const e of entries) {
    const f = factor(e), ev = counted(e); col += (collagen(e) || 0) * f;
    for (let i = 0; i < N.length; i++) ev[i] == null ? miss[i]++ : v[i] += ev[i] * f;
  }
  return { v, miss, col, n: entries.length };
}

export function zoneState(x, z) {
  if (!z) return '';
  return x < z[0] ? 'low' : z[1] != null && x > z[1] ? 'high' : 'ok';
}

/** Passen Kalorien und Makros zusammen? Nur grob, Alkohol und Süßungsmittel weichen ab. */
export function implausible(v) {
  if (v[0] == null || v[1] == null || v[2] == null || v[3] == null) return false;
  const c = v[1] * 4 + v[2] * 4 + v[3] * 9 + (v[I.fib] || 0) * 2;
  return Math.abs(c - v[0]) > Math.max(30, v[0] * .25);
}

/** Steigung in kg pro Tag (lineare Regression) über [[Tag, kg], …]. */
export function slope(pts) {
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  const d = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  return d ? pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / d : 0;
}
export const KCAL_PER_KG = 7700;

// Datum als JJJJ-MM-TT in Ortszeit
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const dayNo = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };

/** "1.234,5" oder "12.5" als Zahl; leer oder ungültig = null. */
export function num(s) {
  s = String(s ?? '').trim().replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^[-+]?\d*\.?\d+$|^[-+]?\d+\.$/.test(s)) return null;
  return parseFloat(s);
}
export const fmt = (x, d = 0) => (x == null ? '–' : (Math.abs(x) < 10 ** -d / 2 ? 0 : x).toLocaleString('de-DE', { maximumFractionDigits: d }));
export const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
export const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Prüfziffer von EAN-8, UPC-A und EAN-13. */
export function validEan(s) {
  if (!/^(\d{8}|\d{12,13})$/.test(s)) return false;
  const d = [...s].map(Number), c = d.pop();
  return (10 - d.reverse().reduce((t, x, i) => t + x * (i % 2 ? 1 : 3), 0) % 10) % 10 === c;
}

/** Fertige Nährwerte als Text: STADION1;Name;Marke;Einheit;Portion=Menge;20 Werte je 100 g in der Reihenfolge von N, dann freiwillig Kollagen. Leer = keine Angabe. */
export function parseCode(s) {
  const p = String(s).trim().replace(/^`+|`+$/g, '').split(';').map(x => x.trim());
  if (p[0] !== 'STADION1' || p.length < 5 + N.length || p.length > 6 + N.length || !p[1] || !['g', 'ml', 'Stück'].includes(p[3])) return null;
  const v = p.slice(5).map(x => x === '' ? null : Number(x)), [pn, pa] = p[4].split('=');
  if (v[0] == null || v.some(x => x != null && !(x >= 0))) return null;
  return { name: p[1].slice(0, 120), brand: p[2].slice(0, 60), unit: p[3], v, por: pn && +pa > 0 ? [[pn, +pa]] : [] };
}

// ---- Produktsuche bei Open Food Facts ----
const OFF = [
  ['energy-kcal', 1], ['proteins', 1], ['carbohydrates', 1], ['fat', 1], ['saturated-fat', 1], ['sugars', 1], ['fiber', 1], ['salt', 1],
  ['magnesium', 1e3], ['zinc', 1e3], ['iron', 1e3], ['calcium', 1e3], ['potassium', 1e3], ['vitamin-d', 1e6], ['vitamin-b12', 1e6],
  ['vitamin-b6', 1e3], ['vitamin-b9', 1e6], ['vitamin-c', 1e3], ['vitamin-a', 1e6], ['vitamin-e', 1e3],
];
export function fromOFF(ean, p) {
  const n = p.nutriments || {}, val = k => { const x = Number(n[k + '_100g']); return n[k + '_100g'] === '' || n[k + '_100g'] == null || !isFinite(x) || x < 0 ? null : x; };
  const v = OFF.map(([k, f], i) => { const x = val(k); return x == null || (x === 0 && i >= 8) ? null : +(x * f).toFixed(3); }); // 0 bei Mikros heißt dort fast immer: nicht angegeben
  if (v[0] == null && val('energy') != null) v[0] = Math.round(val('energy') / 4.184);
  const q = String(p.quantity || ''), unit = /\d\s*(ml|cl|l)\b/i.test(q) && !/\d\s*k?g\b/i.test(q) ? 'ml' : 'g';
  const por = [], s = Number(p.serving_quantity), g = Number(p.product_quantity);
  if (s > 0 && s < 2000) por.push(['Portion', s]);
  if (g > 0 && g <= 2000 && g !== s) por.push(['Packung', g]);
  return {
    id: 'b' + ean, ean, src: 'off', unit, v, por,
    name: String(p.product_name_de || p.product_name || '').trim().slice(0, 120), brand: String(p.brands || '').split(',')[0].trim().slice(0, 60),
  };
}
/** Liefert das Produkt, null wenn unbekannt; wirft bei fehlender Verbindung. */
export async function lookup(ean) {
  const f = 'code,product_name,product_name_de,brands,quantity,product_quantity,serving_quantity,nutriments';
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${ean}.json?fields=${f}`, { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return j.product ? fromOFF(ean, j.product) : null;
}

// ---- IndexedDB ----
const STORES = ['kv', 'foods', 'days'];
let dbp;
const open = () => dbp ??= new Promise((ok, no) => {
  const q = indexedDB.open('stadion', 1);
  q.onupgradeneeded = () => { q.result.createObjectStore('kv'); q.result.createObjectStore('foods', { keyPath: 'id' }); q.result.createObjectStore('days', { keyPath: 'date' }); };
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
});
async function tx(stores, mode, fn) {
  const t = (await open()).transaction(stores, mode);
  return new Promise((ok, no) => {
    let r; const q = fn(t); if (q) q.onsuccess = () => { r = q.result; };
    t.oncomplete = () => ok(r); t.onerror = t.onabort = () => no(t.error);
  });
}
export const db = {
  get: (s, k) => tx(s, 'readonly', t => t.objectStore(s).get(k)),
  all: (s, from, to) => tx(s, 'readonly', t => t.objectStore(s).getAll(from ? IDBKeyRange.bound(from, to) : null)),
  put: (s, v, k) => tx(s, 'readwrite', t => k ? t.objectStore(s).put(v, k) : t.objectStore(s).put(v)),
  del: (s, k) => tx(s, 'readwrite', t => t.objectStore(s).delete(k)),
  async dump() {
    const kv = {}; for (const k of ['profile', 'weights', 'stats', 'templates']) kv[k] = await db.get('kv', k);
    return { app: 'stadion', version: 1, created: new Date().toISOString(), kv, foods: await db.all('foods'), days: await db.all('days') };
  },
  restore: b => tx(STORES, 'readwrite', t => {
    STORES.forEach(s => t.objectStore(s).clear());
    for (const k in b.kv) if (b.kv[k] !== undefined) t.objectStore('kv').put(b.kv[k], k);
    b.foods.forEach(f => t.objectStore('foods').put(f)); b.days.forEach(d => t.objectStore('days').put(d));
  }),
  clear: () => tx(STORES, 'readwrite', t => { STORES.forEach(s => t.objectStore(s).clear()); }),
};
