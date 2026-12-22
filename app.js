import BASE from './foods.js';
import * as C from './core.js';
import { start as startCam, decodePhoto } from './scan.js';
const { N, I, db, fmt, num } = C;

// ---------- Zustand ----------
const S = { tab: 'tag', date: C.today(), day: null, prof: null, weights: {}, foods: new Map(), stats: {}, tpl: [], range: 1, span: 90 };
const $ = (q, r = document) => r.querySelector(q);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const portions = p => p ? p.split(',').map(x => { const [a, b] = x.split(':'); return [a, +b]; }) : [];
const base = new Map(BASE.map(([id, name, unit, v, por, alias]) => [id, { id, name, unit, v, alias, src: id[0] === 'u' ? 'usda' : 'typ', por: portions(por) }]));
// Bundeslebensmittelschlüssel: 6.800 Lebensmittel und Gerichte, erst nach dem Start geladen
const bls = new Map(); let blsP;
const loadBls = () => blsP ??= fetch('data/bls-4.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(j => {
  const por = j.por.map(portions); for (const [id, name, v, p, ml] of j.foods) bls.set(id, { id, name, unit: ml ? 'ml' : 'g', v, por: por[p], src: 'bls' });
}).catch(e => { blsP = null; throw e; });
const COL = { kcal: 'var(--kcal)', p: 'var(--p)', c: 'var(--c)', f: 'var(--f)' };
const ICON = {
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.500"/>', scan: '<path d="M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4M7 9v6M10.500 9v6M14 9v6M17 9v6"/>',
  up: '<path d="M6 15l6-6 6 6"/>', del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
};
const ic = (n, act, label, cls = '', data = '') => `<button type="button" class="ic ${cls}" data-act="${act}" ${data} aria-label="${esc(label)}"><svg viewBox="0 0 24 24">${ICON[n]}</svg></button>`;

const kgAt = (d = C.today()) => { const k = Object.keys(S.weights).filter(x => x <= d).sort().pop() ?? Object.keys(S.weights).sort()[0]; return k ? S.weights[k] : null; };
const goals = () => C.targets(S.prof, kgAt(S.date) || 75);
const saveProf = () => db.put('kv', S.prof, 'profile');
const loadDay = async d => (await db.get('days', d)) || { date: d, entries: [] };
const saveDay = () => db.put('days', S.day);
const food = id => S.foods.get(id) || base.get(id) || bls.get(id);
const mealName = id => S.prof.meals.find(m => m.id === id)?.name ?? 'Weitere';

let toastT;
function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Rückgängig</button>' : ''}`;
  if (undo) $('button', t).onclick = () => { t.innerHTML = ''; undo(); };
  clearTimeout(toastT); toastT = setTimeout(() => { t.innerHTML = ''; }, undo ? 6000 : 2800);
}
const fail = e => { console.error(e); toast('Speichern hat nicht geklappt. Bitte noch einmal versuchen.'); };

/** Blatt von unten. on = { aktion: (button, blatt) => … } */
function sheet(title, html, on = {}, cls = '') {
  const d = document.createElement('dialog'); d.className = cls; d.setAttribute('aria-label', title);
  d.innerHTML = `<div class="dh"><h2>${esc(title)}</h2>${ic('x', 'close', 'Schließen')}</div><div class="db stack">${html}</div>`;
  d.addEventListener('click', e => {
    if (e.target === d) return d.close();
    const b = e.target.closest('[data-act]'); if (!b) return;
    e.stopPropagation();
    if (b.dataset.act === 'close') d.close(); else Promise.resolve(on[b.dataset.act]?.(b, d)).catch(fail);
  });
  d.addEventListener('close', () => { on.closed?.(); d.remove(); });
  document.body.append(d); d.showModal(); return d;
}
const confirmSheet = (title, text, label, yes) => sheet(title, `<p>${esc(text)}</p><button class="btn danger" style="width:100%" data-act="yes">${esc(label)}</button>`, { yes: async (_, d) => { await yes(); d.close(); } });

// ---------- Ansichten ----------
function dateLabel(d) {
  const t = C.today(), x = C.toDate(d), long = x.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  return d === t ? ['Heute', long] : d === C.addDays(t, -1) ? ['Gestern', long] : d === C.addDays(t, 1) ? ['Morgen', long] : [x.toLocaleDateString('de-DE', { weekday: 'long' }), x.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })];
}
const dateBar = () => { const [a, b] = dateLabel(S.date); return `<div class="row date">${ic('left', 'day', 'Tag zurück', '', 'data-n="-1"')}<label><h1>${a}</h1><span class="mut sm">${b}</span><input type="date" id="pick" value="${S.date}" aria-label="Datum wählen"></label>${ic('right', 'day', 'Tag vor', '', 'data-n="1"')}</div>`; };

/** Vier Laufbahnen: außen Kalorien, dann Eiweiß, Kohlenhydrate, Fett. Start an der Ziellinie, gegen den Uhrzeigersinn. */
function oval(v, g) {
  const W = 360, H = 262, path = i => {
    const o = 9 + i * 16, r = (H - 2 * o) / 2, x1 = o + r, x2 = W - o - r;
    return `M${x2} ${H - o}A${r} ${r} 0 0 0 ${x2} ${o}H${x1}A${r} ${r} 0 0 0 ${x1} ${H - o}Z`;
  };
  const left = g[0] - v[0], over = left < 0;
  return `<div class="oval"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${fmt(v[0])} von ${fmt(g[0])} Kalorien gegessen">
  ${['kcal', 'p', 'c', 'f'].map((k, i) => { const q = g[I[k]] ? Math.min(1, v[I[k]] / g[I[k]]) * 100 : 0;
    return `<path class="lane" d="${path(i)}"/><path class="run" pathLength="100" style="stroke:${COL[k]}" stroke-dasharray="${q > .6 ? q.toFixed(1) : 0} 200" ${q > .6 ? '' : 'visibility="hidden"'} d="${path(i)}"/>`; }).join('')}
  ${[0, 1, 2, 3, 4].map(i => `<path class="mark" d="${path(i - .5)}"/>`).join('')}
  <path d="M${W - 9 - (H - 18) / 2} ${H - 1}v-64" stroke="#fff" stroke-width="2.500"/>
  <text x="180" y="98" class="cap">${over ? 'über dem Ziel' : 'noch übrig'}</text><text x="180" y="156" class="big">${fmt(Math.abs(left))}</text>
  <text x="180" y="181" class="cap">${fmt(v[0])} von ${fmt(g[0])} kcal</text></svg></div>`;
}

const itemRow = e => `<button type="button" class="it" data-act="entry" data-id="${esc(e.id)}"><span>${esc(e.name)}<small>${amtText(e)}${e.brand ? ' · ' + esc(e.brand) : ''}</small></span><span class="n">${fmt((e.v[0] ?? 0) * C.factor(e))}<small>kcal</small></span></button>`;
const amtText = e => { const p = (e.por || []).find(p => p[1] === e.amt); return `${fmt(e.amt, 1)} ${esc(e.unit)}${p ? ` (1 ${esc(p[0])})` : ''}`; };

const views = {
  tag() {
    const t = goals(), s = C.sum(S.day.entries), known = new Set(S.prof.meals.map(m => m.id));
    const meals = [...S.prof.meals]; if (S.day.entries.some(e => !known.has(e.meal))) meals.push({ id: '', name: 'Weitere' });
    return `${installHint()}${dateBar()}${oval(s.v, t.goal)}
    <div class="macros">${['p', 'c', 'f'].map(k => { const l = t.goal[I[k]] - s.v[I[k]]; return `<button type="button" data-act="tab" data-id="werte" style="--k:${COL[k]}"><span class="sm">${k === 'c' ? 'Kohlenhydr.' : N[I[k]][1]}</span><br><span class="n">${fmt(s.v[I[k]])}<small> / ${fmt(t.goal[I[k]])} g</small></span><br><small class="mut">${l >= 0 ? `noch ${fmt(l)} g` : `${fmt(-l)} g drüber`}</small></button>`; }).join('')}</div>${s.col > 0 ? `<p class="took"><span>Kollagen genommen</span><b class="n">${fmt(s.col, 1)} g</b></p>` : ''}
    ${meals.map(m => { const es = S.day.entries.filter(e => m.id ? e.meal === m.id : !known.has(e.meal));
      return `<section class="meal"><div class="row"><h2>${esc(m.name)}</h2>${es.length ? `<span class="n">${fmt(C.sum(es).v[0])} kcal</span>` : ''}${m.id ? ic('more', 'mealmenu', m.name + ': weitere Aktionen', '', `data-id="${esc(m.id)}"`) + ic('plus', 'add', 'Zu ' + m.name + ' hinzufügen', 'add', `data-id="${esc(m.id)}"`) : ''}</div>${es.map(itemRow).join('') || '<p class="empty">Noch nichts eingetragen.</p>'}</section>`; }).join('')}`;
  },

  werte() {
    const t = goals(), D = S.range > 1 ? S.week : [S.day], days = D.filter(d => d.entries.length), n = days.length || 1;
    const s = C.sum(days.flatMap(d => d.entries)), v = s.v.map(x => x / n), en = [v[1] * 4, v[2] * 4, v[3] * 9], tot = en[0] + en[1] + en[2];
    const line = k => {
      const i = I[k], z = t.zone[i], g = t.goal[i], st = s.n ? C.zoneState(v[i], z) : '', u = N[i][2], dp = N[i][3];
      const max = Math.max(z ? (z[1] ? z[1] * (z[0] ? 1.25 : 1.6) : z[0] * 1.7) : 1, v[i] * 1.08) || 1;
      // Obergrenzen, die weit über dem Bedarf liegen, würden die Skala stauchen
      const far = z?.[0] && z[1] > z[0] * 2 && v[i] < z[1] * .8, m = far ? Math.max(z[0] * 1.9, v[i] * 1.08) : max;
      const text = !z ? 'ohne Zielwert' : !z[0] ? `höchstens ${fmt(z[1], dp)} ${u}` : k in { kcal: 1, p: 1, c: 1, f: 1 } ? `${fmt(z[0], dp)} bis ${fmt(z[1], dp)} ${u}` : `mindestens ${fmt(z[0], dp)} ${u}`;
      const word = { low: z?.[0] ? `noch ${fmt(z[0] - v[i], dp)} ${u}` : '', ok: 'im Bereich', high: `${fmt(v[i] - (z?.[1] ?? 0), dp)} ${u} darüber` }[st] || '';
      const miss = s.miss[i];
      return `<div class="bar ${st || 'none'}"><div class="row"><b>${N[i][1]}</b><span class="n">${fmt(v[i], dp)} <small>${u}</small></span></div>
      <i>${z ? `<u style="left:${z[0] / m * 100}%;width:${(Math.min(z[1] ?? m, m) - z[0]) / m * 100}%"></u>` : ''}<s style="width:${Math.min(100, v[i] / m * 100)}%"></s></i>
      <div class="row sm"><span class="mut sp">${text}${miss ? ` · ${miss} ohne Angabe` : ''}</span><span class="st">${word}</span></div></div>`;
    };
    const missing = s.n && Object.keys(I).slice(8).some(k => s.miss[I[k]] > 0);
    return `${dateBar()}<div class="stack" style="margin-top:12px"><div class="seg">${[[1, 'Dieser Tag'], [7, '7-Tage-Schnitt']].map(([r, l]) => `<button type="button" data-act="range" data-n="${r}" aria-pressed="${S.range === r}">${l}</button>`).join('')}</div>
    ${S.range > 1 ? `<p class="mut sm">Schnitt aus ${days.length} ${days.length === 1 ? 'Tag' : 'Tagen'} mit Einträgen bis zum gewählten Datum.</p>` : ''}
    ${s.n ? `<div><div class="split">${['p', 'c', 'f'].map((k, i) => { const q = tot ? en[i] / tot * 100 : 0; return q > 0 ? `<span style="--k:${COL[k]};width:${q}%">${q > 9 ? Math.round(q) + ' %' : ''}</span>` : ''; }).join('')}</div>
      <div class="legend" style="margin-top:6px">${['p', 'c', 'f'].map(k => { const g = t.goal, e = g[1] * 4 + g[2] * 4 + g[3] * 9; return `<span>${N[I[k]][1]} Ziel ${Math.round(g[I[k]] * (k === 'f' ? 9 : 4) / e * 100)} %</span>`; }).join('')}</div></div>`
      : '<p class="note">Sobald du etwas einträgst, siehst du hier, was noch fehlt und was schon passt.</p>'}
    <div><h2>Makros für ${{ bulk: 'den Muskelaufbau', hold: 'das Halten', cut: 'die Diät' }[S.prof.phase]}</h2>${['kcal', 'p', 'c', 'f', 'fib', 'sug', 'sat', 'salt'].map(line).join('')}${s.col > 0 ? `<div class="bar none"><div class="row"><b>Kollagen</b><span class="n">${fmt(s.col / n, 1)} <small>g</small></span></div><p class="mut sm">${S.range > 1 ? `genommen an ${days.filter(d => C.sum(d.entries).col > 0).length} von ${days.length} Tagen` : 'zählt nur bei den Kalorien, nicht beim Eiweiß'}</p></div>` : ''}</div>
    <div><h2>Mikros</h2>${missing ? '<p class="note" style="margin-top:8px">Auf vielen Packungen stehen keine Vitamine und Mineralstoffe. Bei Werten mit „ohne Angabe“ hast du vermutlich mehr gegessen als angezeigt.</p>' : ''}${N.slice(8).map(x => line(x[0])).join('')}</div>
    <p class="mut sm">Der grüne Bereich ist das Ziel. Für ${S.prof.sex === 'w' ? 'Frauen' : 'Männer'} in der Phase „${C.PHASES[S.prof.phase][0]}“ gilt: Eiweiß ${C.ranges(S.prof).p.map(x => fmt(x, 1)).join(' bis ')} g je kg Körpergewicht, Fett ${C.ranges(S.prof).f.map(x => Math.round(x * 100)).join(' bis ')} % und gesättigte Fettsäuren höchstens 10 % der Kalorien. Die Salzgrenze wächst mit deinem Kalorienziel. Die Studien dazu stehen im Profil unter „Quellen und Datenschutz“. Mikros: D-A-CH-Referenzwerte für ${S.prof.sex === 'w' ? 'Frauen' : 'Männer'} von 25 bis 51 Jahren (Stand 2024), Obergrenzen der EFSA. Das ersetzt keine ärztliche Beratung.</p></div>`;
  },

  gewicht() {
    const t = C.today(), W = Object.entries(S.weights).sort(), last = W.at(-1), P = S.prof.plan;
    const wk = W.filter(([d]) => C.dayNo(t) - C.dayNo(d) < 28), sl = wk.length > 1 && C.dayNo(wk.at(-1)[0]) - C.dayNo(wk[0][0]) >= 7 ? C.slope(wk.map(([d, k]) => [C.dayNo(d), k])) * 7 : null;
    const avg7 = W.filter(([d]) => C.dayNo(t) - C.dayNo(d) < 7).map(x => x[1]);
    return `<div class="stack"><h1>Gewicht</h1>
    <div class="row" style="align-items:end"><div class="sp"><span class="n kg">${last ? fmt(last[1], 1) : '–'}</span> <span class="mut">kg</span>
    <p class="mut sm">${last ? (last[0] === t ? 'heute gewogen' : 'zuletzt am ' + C.toDate(last[0]).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })) : ''}${avg7.length > 1 ? ` · Wochenschnitt ${fmt(avg7.reduce((a, b) => a + b) / avg7.length, 1)} kg` : ''}</p></div>
    <button class="btn" data-act="weigh">Wiegen</button></div>
    <div class="seg">${[[30, '30 Tage'], [90, '3 Monate'], [365, '1 Jahr']].map(([n, l]) => `<button type="button" data-act="span" data-n="${n}" aria-pressed="${S.span === n}">${l}</button>`).join('')}</div>
    ${chart(W, P)}
    ${sl != null ? `<p>Trend der letzten vier Wochen: <b>${sl > 0 ? '+' : ''}${fmt(sl, 2)} kg pro Woche</b></p>` : '<p class="mut sm">Ab einer Woche mit mehreren Messungen siehst du hier deinen Trend. Am besten morgens nüchtern wiegen.</p>'}
    ${usage()}
    <h2 style="margin-top:26px">Zeitplan</h2>${planText(P)}<button class="btn" style="width:100%" data-act="plan">${P ? 'Zeitplan ändern' : 'Zeitplan anlegen'}</button>
    ${W.length ? `<details><summary>Alle Messungen</summary>${W.slice().reverse().map(([d, k]) => `<div class="row" style="border-bottom:1px solid var(--line)"><span class="sp">${C.toDate(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span><span class="n" style="font-size:20px">${fmt(k, 1)} kg</span>${ic('del', 'delkg', 'Messung löschen', '', `data-id="${d}"`)}</div>`).join('')}</details>` : ''}</div>`;
  },

  profil() {
    const t = goals(), bk = localStorage.getItem('backup');
    return `<div class="stack"><h1>Profil</h1>
    <div class="note"><p>Dein Tagesziel</p><p class="n" style="font-size:44px">${fmt(t.kcal)} <span style="font-size:22px">kcal</span></p>
    <p class="mut sm">Verbrauch ${fmt(t.tdee)} kcal${S.prof.tdee ? ' (von dir gesetzt)' : ''} ${t.kcal >= t.tdee ? 'plus' : 'minus'} ${fmt(Math.abs(t.kcal - t.tdee))} kcal für ${C.PHASES[S.prof.phase][0]}</p>
    <p style="margin-top:6px">${fmt(t.goal[1])} g Eiweiß, ${fmt(t.goal[2])} g Kohlenhydrate, ${fmt(t.goal[3])} g Fett</p></div>
    <button class="btn main" data-act="body">Körperdaten und Ziele ändern</button>
    <button class="btn" style="width:100%" data-act="meals">Mahlzeiten benennen und sortieren</button>
    <h2 style="margin-top:26px">Datensicherung</h2><p>Deine Daten liegen nur auf diesem iPhone. Löschst du die App vom Home-Bildschirm, sind sie weg. Sichere sie ab und zu als Datei.</p>
    <p class="mut sm">${bk ? 'Letzte Sicherung: ' + new Date(bk).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Noch keine Sicherung.'}</p>
    <div class="g2"><button class="btn" data-act="export">Sichern</button><label class="btn" tabindex="0">Einspielen<input type="file" id="import" accept=".json,application/json" hidden></label></div>
    <details><summary>Quellen und Datenschutz</summary><div class="stack sm mut"><p>Beim Scannen wird nur die Nummer des Barcodes an Open Food Facts geschickt. Sonst verlässt nichts dein Gerät.</p>
    <p>Produktdaten: <a class="link" href="https://world.openfoodfacts.org" rel="noreferrer">Open Food Facts</a>, Lizenz ODbL. Freiwillige pflegen sie, deshalb können Werte falsch sein. Vergleiche neue Produkte einmal mit der Packung.</p>
    <p>Lebensmittel und Gerichte: Max Rubner-Institut (2025), <a class="link" href="https://www.blsdb.de" rel="noreferrer">Bundeslebensmittelschlüssel</a> 4.0, DOI 10.25826/Data20251217-134202-0, Lizenz CC BY 4.0. Auszug, gerundet, Portionsgrößen ergänzt.</p>
    <p>Einfache Grundlebensmittel: USDA National Nutrient Database, Release 28. Kohlenhydrate sind wie in der EU ohne Ballaststoffe angegeben. Skyr, Quark, Proteinpulver und einige Fertiggerichte: typische Packungswerte.</p>
    <p>Bereiche je Phase und Geschlecht: Eiweiß nach Morton 2018 und Iraki 2019, für Frauen nach Malowany 2019 und Sims 2023, in der Diät nach Helms 2014. Fett nach Iraki 2019 und Helms 2014, Untergrenze nach Whittaker 2021. Ballaststoffe nach Reynolds 2019. Salz: mittlere Stufe der DASH-Sodium-Studie (Sacks 2001), umgerechnet auf dein Kalorienziel, mindestens 5,8 g und höchstens 10 g. Gesättigte Fettsäuren: WHO 2023.</p><p>Grundumsatz: Formel von Mifflin und St. Jeor. Referenzwerte: DGE/ÖGE 2024, EFSA 2024.</p><p>Barcode-Leser: zxing-wasm (MIT). Schrift: Barlow (OFL).</p></div></details>
    <button class="btn danger" style="width:100%;margin-top:30px" data-act="wipe">Alle Daten löschen</button></div>`;
  },
};

function installHint() {
  const ios = /iPhone|iPad/.test(navigator.userAgent), app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  return ios && !app ? '<p class="note warn" style="margin-bottom:12px"><b>Leg die App erst auf den Home-Bildschirm:</b> in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“. Was du hier im Browser einträgst, wandert nicht mit.</p>' : '';
}

function chart(W, P) {
  const t = C.dayNo(C.today()), from = t - S.span, pts = W.map(([d, k]) => [C.dayNo(d), k]).filter(p => p[0] >= from);
  if (!pts.length) return '<p class="empty">Noch keine Messung in diesem Zeitraum.</p>';
  const w = Math.min(524, innerWidth - 36), h = 210, L = 38, R = 8, B = 24, T = 8;
  const pl = P ? [[C.dayNo(P.start), P.from], [C.dayNo(P.end), P.kg]] : null, far = pl ? Math.min(pl[1][0], t + S.span * .6) : t, end = pl && pl[0][0] < far ? Math.max(t, far) : t;
  const at = d => pl[0][1] + (pl[1][1] - pl[0][1]) * (d - pl[0][0]) / (pl[1][0] - pl[0][0]);
  const seg = pl && [Math.max(pl[0][0], from), Math.min(pl[1][0], end)], show = seg && seg[1] > seg[0];
  const ys = pts.map(p => p[1]).concat(show ? seg.map(at) : []); let lo = Math.min(...ys), hi = Math.max(...ys); const m = Math.max(.6, (hi - lo) * .12); lo -= m; hi += m;
  const x = d => L + (d - from) / (end - from || 1) * (w - L - R), y = k => T + (hi - k) / (hi - lo) * (h - T - B);
  const step = [.5, 1, 2, 5, 10].find(s => (hi - lo) / s <= 5) || 20, ticks = []; for (let k = Math.ceil(lo / step) * step; k <= hi; k += step) ticks.push(k);
  const mean = pts.map(([d]) => { const q = pts.filter(p => p[0] <= d && p[0] > d - 7); return [d, q.reduce((s, p) => s + p[1], 0) / q.length]; });
  const lab = d => new Date(d * 864e5).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `<div><svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Gewichtsverlauf">${ticks.map(k => `<path d="M${L} ${y(k)}H${w - R}" stroke="#ffffff1f"/><text x="${L - 7}" y="${y(k) + 4}" text-anchor="end">${fmt(k, 1)}</text>`).join('')}
  ${show ? `<path d="M${x(seg[0])} ${y(at(seg[0]))}L${x(seg[1])} ${y(at(seg[1]))}" stroke="var(--ok)" stroke-width="2" stroke-dasharray="6 5" fill="none"/>` : ''}
  <path d="M${mean.map(p => x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('L')}" stroke="var(--hot)" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
  ${pts.map(p => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${pts.length > 60 ? 1.8 : 3}" fill="var(--ink)"/>`).join('')}
  <text x="${L}" y="${h - 4}">${lab(from)}</text><text x="${w - R}" y="${h - 4}" text-anchor="end">${end > t ? lab(end) : 'heute'}</text></svg>
  <p class="mut sm">Punkte: Messungen. Linie: 7-Tage-Schnitt.${show ? ' Gestrichelt: dein Zeitplan.' : ''}</p></div>`;
}

/** Tatsächlicher Verbrauch aus Einträgen und Gewichtsverlauf der letzten 28 Tage. */
function usage() {
  const t = C.today(), n0 = C.dayNo(t), D = (S.month || []).filter(d => d.date < t && C.sum(d.entries).v[0] > 800), W = Object.entries(S.weights).map(([d, k]) => [C.dayNo(d), k]).filter(p => n0 - p[0] <= 28);
  if (D.length < 14 || W.length < 4 || Math.max(...W.map(p => p[0])) - Math.min(...W.map(p => p[0])) < 14) return '';
  const eat = D.reduce((s, d) => s + C.sum(d.entries).v[0], 0) / D.length, real = Math.round((eat - C.slope(W) * C.KCAL_PER_KG) / 10) * 10, now = goals().tdee;
  if (real < 1200 || real > 7000) return '';
  return `<div class="note stack"><p>Aus deinen Einträgen und deinem Gewicht ergibt sich ein Verbrauch von etwa <b>${fmt(real)} kcal</b> am Tag. Gerechnet wird mit ${fmt(now)} kcal.</p>${Math.abs(real - now) >= 80 ? `<button class="btn" data-act="usereal" data-n="${real}">${fmt(real)} kcal übernehmen</button>` : ''}</div>`;
}
function planText(P) {
  if (!P) return '<p>Leg fest, bis wann du welches Gewicht erreichen willst. Du siehst dann, welches Kaloriendefizit oder welcher Überschuss dafür nötig ist.</p>';
  const r = planCalc(P), t = C.today(), d = s => C.toDate(s).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  const soll = t >= P.start && t <= P.end ? P.from + (P.kg - P.from) * (C.dayNo(t) - C.dayNo(P.start)) / r.days : null, now = kgAt();
  return `<p>Von <b>${fmt(P.from, 1)} kg</b> am ${d(P.start)} auf <b>${fmt(P.kg, 1)} kg</b> am ${d(P.end)}. Das sind ${fmt(Math.abs(r.week), 2)} kg pro Woche.</p>
  ${soll != null ? `<p class="note">Heute vorgesehen: <b>${fmt(soll, 1)} kg</b>. Du liegst ${Math.abs(now - soll) < .3 ? 'genau im Plan' : fmt(Math.abs(now - soll), 1) + ' kg ' + (now > soll ? 'darüber' : 'darunter')}.</p>` : t < P.start ? `<p class="mut sm">Start in ${C.dayNo(P.start) - C.dayNo(t)} Tagen.</p>` : '<p class="mut sm">Der Zeitraum ist abgelaufen.</p>'}
  ${goals().kcal - goals().tdee !== r.delta && t <= P.end ? `<button class="btn" style="width:100%" data-act="useplan">${t < P.start ? 'Schon jetzt' : 'Mit'} ${r.delta > 0 ? '+' : r.delta < 0 ? '−' : ''}${fmt(Math.abs(r.delta))} kcal pro Tag rechnen</button>` : ''}${r.warn ? `<p class="note warn">${r.warn}</p>` : ''}`;
}
function planCalc(P) {
  const days = C.dayNo(P.end) - C.dayNo(P.start), week = (P.kg - P.from) / days * 7, pct = week / P.from * 100;
  return { days, week, delta: Math.round(week / 7 * C.KCAL_PER_KG / 10) * 10,
    warn: pct < -1 ? 'Mehr als 1 % des Körpergewichts pro Woche ist sehr schnell. Dabei verlierst du leicht Muskeln. Plane besser mehr Zeit ein.' : pct > .5 ? 'Bei mehr als 0,5 % pro Woche nimmst du voraussichtlich viel Fett mit zu. Plane besser mehr Zeit ein.' : '' };
}

async function render(keep) {
  const m = $('#main');
  if (!S.prof) { $('#nav').hidden = true; m.innerHTML = `<div class="hello stack">${installHint()}<h1>Willkommen im Stadion</h1><p>Vier Bahnen, ein Ziel: Kalorien, Eiweiß, Kohlenhydrate und Fett. Aus deinen Körperdaten berechne ich deinen Tagesbedarf. Du kannst später alles ändern.</p><form id="bodyform" class="stack">${bodyFields()}<button class="btn main">Los geht’s</button></form></div>`; bindBody($('#bodyform')); return; }
  if (S.tab === 'werte' && S.range > 1) S.week = await db.all('days', C.addDays(S.date, -6), S.date);
  if (S.tab === 'gewicht') S.month = await db.all('days', C.addDays(C.today(), -28), C.today());
  $('#nav').hidden = false; m.innerHTML = views[S.tab]();
  document.querySelectorAll('#nav [data-id]').forEach(b => b.dataset.id === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (!keep) scrollTo(0, 0);
}
async function goDay(d) { S.date = d; S.day = await loadDay(d); await render(true); }

// ---------- Körperdaten ----------
const fld = (id, label, val, unit, hint, extra = '') => `<label class="fld"><span>${label}</span><span class="unit"><input id="${id}" inputmode="decimal" autocomplete="off" value="${esc(val == null ? '' : String(val).replace('.', ','))}" ${extra}><em>${unit}</em></span>${hint ? `<small>${hint}</small>` : ''}</label>`;
const chips = (id, opts, val) => `<div class="chips" id="${id}" role="group">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === val}">${esc(l)}</button>`).join('')}</div>`;
const chipVal = (r, id) => $(`#${id} [aria-pressed=true]`, r)?.dataset.v;
document.addEventListener('click', e => { const b = e.target.closest('.chips [data-v]'); if (!b) return; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); b.parentNode.dispatchEvent(new Event('input', { bubbles: true })); }, true);

function bodyFields() {
  const p = S.prof || { sex: 'm', activity: 1.6, phase: 'hold', proteinKg: 2, fatKg: .9 };
  return `<div class="fld"><span>Geschlecht für die Berechnung</span>${chips('sex', [['m', 'Männlich'], ['w', 'Weiblich']], p.sex)}</div>
  <div class="g2">${fld('age', 'Alter', p.age, 'Jahre')}${fld('height', 'Größe', p.height, 'cm')}</div>${fld('kg', 'Aktuelles Gewicht', kgAt(), 'kg')}
  <label class="fld"><span>Alltag und Training</span><select id="activity">${C.ACTIVITY.map(([v, l]) => `<option value="${v}" ${v === p.activity ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <div class="fld"><span>Phase</span>${chips('phase', Object.entries(C.PHASES).map(([k, v]) => [k, v[0]]), p.phase)}</div>
  <details ${S.prof ? 'open' : ''}><summary>Berechnung anpassen</summary><div class="stack">
  ${fld('tdee', 'Verbrauch pro Tag', p.tdee, 'kcal', '<span id="calc"></span>', 'placeholder="berechnet"')}
  ${fld('delta', 'Überschuss (+) oder Defizit (−)', p.delta, 'kcal', 'Leer lassen für den Standard der Phase.').replace('inputmode="decimal"', 'inputmode="text"')}
  <div class="g2">${fld('proteinKg', 'Eiweiß je kg', p.proteinKg, 'g')}${fld('fatKg', 'Fett je kg', p.fatKg, 'g')}</div></div></details>
  <p class="note" id="res" aria-live="polite"></p>`;
}
function readBody(r) {
  const g = id => num($('#' + id, r).value), p = { ...(S.prof || {}), sex: chipVal(r, 'sex'), phase: chipVal(r, 'phase'), activity: +$('#activity', r).value, age: g('age'), height: g('height'), proteinKg: g('proteinKg'), fatKg: g('fatKg') };
  const t = g('tdee'), d = g('delta'), kg = g('kg'); if (t) p.tdee = t; else delete p.tdee; if (d != null) p.delta = d; else delete p.delta;
  const err = !(p.age >= 14 && p.age <= 100) ? 'Trag dein Alter ein (14 bis 100 Jahre).' : !(p.height >= 120 && p.height <= 230) ? 'Trag deine Größe in cm ein.' : !(kg >= 35 && kg <= 300) ? 'Trag dein Gewicht in kg ein.' : t && (t < 1000 || t > 8000) ? 'Der Verbrauch muss zwischen 1.000 und 8.000 kcal liegen.' : d != null && Math.abs(d) > 1500 ? 'Überschuss oder Defizit: höchstens 1.500 kcal.' : $('#delta', r).value.trim() && d == null ? 'Überschuss oder Defizit bitte als Zahl, zum Beispiel −300.' : !(p.proteinKg >= .5 && p.proteinKg <= 4) ? 'Eiweiß je kg: 0,5 bis 4 g.' : !(p.fatKg >= .3 && p.fatKg <= 3) ? 'Fett je kg: 0,3 bis 3 g.' : '';
  return { p, kg, err };
}
function bindBody(form, done) {
  const dv = $('#delta', form); let ph = chipVal(form, 'phase');
  const upd = () => {
    const now = chipVal(form, 'phase'); if (now !== ph) { ph = now; dv.value = ''; } // eigener Wert galt für die alte Phase
    const std = C.phaseDelta({ phase: now, sex: chipVal(form, 'sex') }); dv.placeholder = (std > 0 ? '+' : '') + std;
    const { p, kg, err } = readBody(form); $('#res', form).hidden = !!err; if (err) return;
    const t = C.targets(p, kg); $('#calc', form).textContent = `Berechnet: ${fmt(t.calc)} kcal. Trag einen eigenen Wert ein, wenn das nicht passt.`;
    $('#res', form).innerHTML = `Tagesziel: <b>${fmt(t.kcal)} kcal</b> mit ${fmt(t.goal[1])} g Eiweiß, ${fmt(t.goal[2])} g Kohlenhydraten und ${fmt(t.goal[3])} g Fett`;
  };
  dv.addEventListener('input', () => { dv.value = dv.value.replace('−', '-'); });
  form.addEventListener('input', upd); upd();
  form.addEventListener('submit', async e => {
    e.preventDefault(); const { p, kg, err } = readBody(form); $('.err', form)?.remove();
    if (err) { $('.btn.main', form).insertAdjacentHTML('beforebegin', `<p class="err" role="alert">${err}</p>`); return; }
    const first = !S.prof;
    try {
      p.meals ??= ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'].map((name, i) => ({ id: 'm' + (i + 1), name }));
      if (kg !== kgAt()) { S.weights[C.today()] = kg; await db.put('kv', S.weights, 'weights'); }
      S.prof = p; await saveProf();
      if (first) { S.tpl = [shake()]; await db.put('kv', S.tpl, 'templates'); navigator.storage?.persist?.(); }
      done?.(); await render();
    } catch (x) { fail(x); }
  });
}
const snap = (f, amt) => ({ food: f.id, name: f.name, brand: f.brand || '', unit: f.unit, v: f.v, por: f.por || [], amt });
const shake = () => ({ id: C.uid('v'), name: 'Skyr-Shake (Beispiel)', items: [['t01', 500], ['t04', 30], ['u09206', 200]].map(([id, a]) => snap(base.get(id), a)) });

// ---------- Lebensmittel auswählen und eintragen ----------
async function addEntries(list, meal) {
  const day = S.day; // Einträge gehören zum Tag, der beim Tippen offen war
  for (const e of list) {
    day.entries.push({ ...e, id: C.uid('e'), meal });
    if (e.food) S.stats[e.food] = { n: (S.stats[e.food]?.n || 0) + 1, t: Date.now(), amt: e.amt };
  }
  await db.put('days', day); await db.put('kv', S.stats, 'stats'); await render(true);
}
// Alltagswörter, die in der Datenbank anders heißen
const SYN = { nudel: 'teigwaren', nudeln: 'teigwaren', pasta: 'teigwaren', spaghetti: 'teigwaren', semmel: 'brotchen', weckle: 'brotchen', bulette: 'frikadelle', fleischkuchle: 'frikadelle', fleischpflanzerl: 'frikadelle', huhn: 'hahnchen', chicken: 'hahnchen', truthahn: 'pute', mohre: 'karotte', mohren: 'karotte', porree: 'lauch', hack: 'hackfleisch', ruhrei: 'ruhreier', yoghurt: 'joghurt', jogurt: 'joghurt', huttenkase: 'korniger frischkase', knodel: 'kloß', kloss: 'knodel', pfannkuchen: 'eierkuchen', leberkas: 'leberkase', fritten: 'pommes', kebab: 'doner', schoko: 'schokolade', eiweisspulver: 'whey', nutella: 'nuss nougat creme', gummibarchen: 'fruchtgummi', blaukraut: 'rotkohl', nudelsuppe: 'bruhe mit eierteigwaren' };
const RARE = ['konserve', 'angereichert', 'tiefgefroren', 'pulver', ' schaf ', 'kaninchen', ' pferd ', ' ziege', ' reh', 'hirsch', 'wildschwein', ' gans'];
const texts = new WeakMap(), text = f => texts.get(f) ?? (texts.set(f, makeText(f)), texts.get(f)); // vorbereiteter Suchtext
const makeText = f => (n => ' ' + n + ' ' + n.replace(/ /g, '') + ' ' + C.norm((f.brand || '') + ' ' + (f.alias || '')) + ' ' + (f.ean || ''))(C.norm(f.name).replace(/[,.](?!\d)|[^a-z0-9%,.]+/g, ' ').replace(/ +/g, ' ').trim());
const forms = w => [w, SYN[w] && C.norm(SYN[w]), w.length > 5 && w.replace(/(en|n|e|s)$/, '')].filter(Boolean);
function search(q) {
  const w = C.norm(q).split(/[^a-z0-9%,.]+/).filter(Boolean).map(forms), hid = new Set([...S.foods.values()].map(f => f.rep).filter(Boolean)), out = [];
  if (!w.length) return out;
  for (const src of [S.foods, base, bls]) for (const f of src.values()) {
    if (hid.has(f.id)) continue;
    const t = text(f), hit = w.map(fs => fs.findIndex(x => t.includes(x)));
    if (hit.includes(-1)) continue;
    let p = Math.min(6, S.stats[f.id]?.n || 0) * 2 + (src === S.foods ? 5 : src === base ? 4 : 0) - Math.min(6, f.name.length / 14);
    w.forEach((fs, i) => { const x = fs[hit[i]]; p += (hit[i] ? 0 : 1) + (t.startsWith(' ' + x + ' ') ? 5 : t.startsWith(' ' + x) ? 3 : t.includes(' ' + x) ? 2 : t.includes(x + ' ') ? 1.5 : 0); });
    for (const x of RARE) if (t.includes(x) && !C.norm(q).includes(x)) p -= 2;
    out.push([p, f]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name, 'de')).slice(0, 80).map(x => x[1]);
}
const foodRow = f => { const a = S.stats[f.id]?.amt, e = { ...f, amt: a || (f.unit === 'g' || f.unit === 'ml' ? 100 : 1) }; return `<button type="button" class="it" data-act="pick" data-id="${esc(f.id)}"><span>${esc(f.name)}<small>${amtText(e)}${f.brand ? ' · ' + esc(f.brand) : ''}</small></span><span class="n">${fmt((f.v[0] ?? 0) * C.factor(e))}<small>kcal</small></span></button>`; };

function openPicker(meal, tab = 'recent') {
  const d = sheet(mealName(meal), `<div class="row"><input id="q" type="search" placeholder="Lebensmittel suchen" aria-label="Lebensmittel suchen" autocomplete="off" autocorrect="off" enterkeyhint="search">${ic('scan', 'scan', 'Barcode scannen', 'add')}</div>
  <div class="seg" id="tabs">${[['recent', 'Zuletzt'], ['own', 'Meine'], ['tpl', 'Vorlagen']].map(([k, l]) => `<button type="button" data-act="ptab" data-id="${k}">${l}</button>`).join('')}</div><div id="list"></div>
  <div class="g2"><button class="btn" data-act="new">Neues Lebensmittel</button><button class="btn" data-act="quick">Nur Kalorien</button></div>`, {
    ptab: b => { tab = b.dataset.id; draw(); },
    pick: b => openAmount({ food: food(b.dataset.id), meal, done: () => d.close() }),
    tpl: b => openTemplate(b.dataset.id, meal, () => d.close(), draw),
    scan: () => openScan(meal, () => d.close()),
    new: () => openForm({ name: $('#q', d).value.trim() }, f => openAmount({ food: f, meal, done: () => d.close() })),
    quick: () => openQuick(meal, () => d.close()),
  }, 'full');
  const draw = () => {
    const q = $('#q', d).value.trim(); $('#tabs', d).hidden = !!q; $('#tabs', d).style.display = q ? 'none' : '';
    d.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === tab));
    let h;
    if (q) h = search(q).map(foodRow).join('') || '<p class="empty">Nichts gefunden. Scanne den Barcode oder leg es als neues Lebensmittel an.</p>';
    else if (tab === 'recent') h = Object.entries(S.stats).sort((a, b) => b[1].t - a[1].t).map(([id]) => food(id)).filter(Boolean).slice(0, 40).map(foodRow).join('') || '<p class="empty">Hier erscheint, was du zuletzt gegessen hast. Such oben nach einem Lebensmittel oder scanne eine Packung.</p>';
    else if (tab === 'own') h = [...S.foods.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(foodRow).join('') || '<p class="empty">Hier landen gescannte Produkte und Lebensmittel, die du selbst anlegst.</p>';
    else h = S.tpl.map(t => `<button type="button" class="it" data-act="tpl" data-id="${esc(t.id)}"><span>${esc(t.name)}<small>${t.items.length} ${t.items.length === 1 ? 'Zutat' : 'Zutaten'}</small></span><span class="n">${fmt(C.sum(t.items).v[0])}<small>kcal</small></span></button>`).join('') + '<p class="empty">Neue Vorlage: Trag die Zutaten in eine Mahlzeit ein, tippe dort auf die drei Punkte und dann auf „Als Vorlage speichern“.</p>';
    $('#list', d).innerHTML = h;
  };
  $('#q', d).addEventListener('input', draw); draw();
  if (!bls.size) loadBls().then(() => d.open && draw(), () => { $('#list', d).insertAdjacentHTML('beforebegin', '<p class="note warn">Die große Lebensmittelliste konnte nicht geladen werden. Mit Internetverbindung klappt es beim nächsten Öffnen.</p>'); });
}

const four = v => `<div class="top">${['kcal', 'p', 'c', 'f'].map(k => `<div style="--k:${COL[k]}"><span class="n">${fmt(v[I[k]])}</span><small class="mut">${k === 'kcal' ? 'kcal' : k === 'c' ? 'Kohlenhydr.' : N[I[k]][1]}</small></div>`).join('')}</div>`;
const table = v => N.slice(4).map((x, i) => `<div class="kv"><span>${x[1]}</span><span>${v[i + 4] == null ? '<span class="mut">keine Angabe</span>' : `${fmt(v[i + 4], x[3] || (v[i + 4] < 10 ? 1 : 0))} ${x[2]}`}</span></div>`).join('');

/** Menge wählen: für ein neues Lebensmittel (food, meal) oder einen vorhandenen Eintrag (entry). */
function openAmount({ food: f, entry, meal, done, fresh }) {
  let cur = f || { ...entry, id: entry.food }; const quick = entry && !entry.food;
  const isG = () => cur.unit === 'g' || cur.unit === 'ml', first = entry?.amt ?? S.stats[cur.id]?.amt ?? (cur.por?.[0]?.[1] || (isG() ? 100 : 1));
  const d = sheet(cur.name || 'Ohne Namen', '<div id="body" class="stack"></div>', {
    chip: b => { const i = $('#amt', d); i.value = b.dataset.n.replace('.', ','); upd(); },
    ok: async () => {
      const a = num($('#amt', d).value); if (!(a > 0)) return $('#amt', d).focus();
      const m = chipVal(d, 'meal');
      if (entry) { Object.assign(entry, snap(cur, a), { food: entry.food, meal: m }); if (entry.food) S.stats[entry.food] = { ...S.stats[entry.food], n: S.stats[entry.food]?.n || 1, t: S.stats[entry.food]?.t || Date.now(), amt: a }; await saveDay(); await db.put('kv', S.stats, 'stats'); await render(true); }
      else { if (cur.src === 'off' && !S.foods.has(cur.id)) { S.foods.set(cur.id, cur); await db.put('foods', cur); } await addEntries([snap(cur, a)], m); toast(`${cur.name} bei ${mealName(m)} eingetragen`); }
      d.close(); done?.();
    },
    del: async () => { const day = S.day, i = day.entries.indexOf(entry); day.entries.splice(i, 1); await db.put('days', day); await render(true); d.close(); toast('Eintrag gelöscht', async () => { day.entries.splice(i, 0, entry); await db.put('days', day); await render(true); }); },
    edit: () => openForm(cur, n => { cur = n; if (entry) entry.food = n.id; $('.dh h2', d).textContent = n.name; draw($('#amt', d).value); }),
  });
  const upd = () => { const a = num($('#amt', d).value) || 0, k = isG() ? a / 100 : a, v = C.counted(cur).map(x => x == null ? null : x * k); $('#four', d).innerHTML = four(v); const co = C.collagen(cur); $('#more', d).innerHTML = table(v) + (co > 0 ? `<div class="kv"><span>Kollagen <small class="mut">(zählt nicht als Eiweiß)</small></span><span>${fmt(co * k, 1)} g</span></div>` : ''); $('.btn.main', d).disabled = !(a > 0); };
  const draw = val => {
    const por = [...(isG() ? [['', 100]] : [['', 1], ['', 2]]), ...(cur.por || []), ...(cur.por?.[0] ? [['2 × ' + cur.por[0][0], cur.por[0][1] * 2]] : [])];
    const src = { off: 'Werte von Open Food Facts', usda: 'Grundlebensmittel (USDA)', bls: 'Bundeslebensmittelschlüssel', typ: 'Typische Packungswerte, je Marke etwas anders' }[cur.src] || '';
    $('#body', d).innerHTML = `<p class="mut sm">${[cur.brand && esc(cur.brand), src].filter(Boolean).join(' · ')}</p>
    ${cur.v[0] == null ? '<p class="note warn">Für dieses Produkt fehlen die Kalorien. Ergänze sie unter „Nährwerte ändern“.</p>' : fresh && C.implausible(cur.v) ? '<p class="note warn">Kalorien und Makros passen nicht zusammen. Vergleiche die Werte mit der Packung.</p>' : ''}
    <div id="four"></div>${fld('amt', 'Menge', val ?? first, esc(cur.unit), '', 'enterkeyhint="done"')}
    ${quick ? '' : `<div class="chips">${por.map(([l, n]) => `<button type="button" data-act="chip" data-n="${n}">${l ? (/^\d/.test(l) ? esc(l) : '1 ' + esc(l)) + ` (${fmt(n, 1)} ${esc(cur.unit)})` : `${n} ${esc(cur.unit)}`}</button>`).join('')}</div>`}
    <div class="fld"><span>Mahlzeit</span>${chips('meal', S.prof.meals.map(m => [m.id, m.name]), entry?.meal ?? meal)}</div>
    <button class="btn main" data-act="ok">${entry ? 'Speichern' : 'Eintragen'}</button>
    <details><summary>Alle Nährwerte</summary><div id="more"></div></details>
    <div class="row">${quick ? '' : '<button class="link" data-act="edit">Nährwerte ändern</button>'}<span class="sp"></span>${entry ? '<button class="link" style="color:#ff9b85" data-act="del">Eintrag löschen</button>' : ''}</div>`;
    const i = $('#amt', d); i.addEventListener('input', upd); i.addEventListener('focus', () => i.select()); i.addEventListener('keydown', e => { if (e.key === 'Enter') $('.btn.main', d).click(); }); upd();
  };
  draw();
}

function openQuick(meal, done) {
  const d = sheet('Nur Kalorien', `<label class="fld"><span>Bezeichnung</span><input id="nm" autocomplete="off" placeholder="z. B. Essen beim Italiener"></label>${fld('k', 'Kalorien', '', 'kcal')}<div class="g2">${fld('qp', 'Eiweiß', '', 'g')}${fld('qc', 'Kohlenhydrate', '', 'g')}</div>${fld('qf', 'Fett', '', 'g')}<button class="btn main" data-act="ok">Eintragen</button>`, {
    ok: async () => { const g = i => num($('#' + i, d).value), k = g('k'); if (!(k >= 0)) return $('#k', d).focus();
      await addEntries([{ name: $('#nm', d).value.trim() || 'Schnelleintrag', brand: '', unit: 'Portion', por: [], amt: 1, v: [k, g('qp'), g('qc'), g('qf'), ...Array(N.length - 4).fill(null)] }], meal); d.close(); done(); },
  });
}

function openTemplate(id, meal, done, changed) {
  const t = S.tpl.find(x => x.id === id);
  const d = sheet(t.name, `<div id="four">${four(C.sum(t.items).v)}</div><div>${t.items.map(e => `<div class="kv"><span>${esc(e.name)}</span><span>${amtText(e)}</span></div>`).join('')}</div>${fld('k', 'Wie viele Portionen?', 1, '×')}
  <button class="btn main" data-act="ok">Eintragen</button><button class="link" style="color:#ff9b85" data-act="del">Vorlage löschen</button>`, {
    ok: async () => { const k = num($('#k', d).value); if (!(k > 0)) return $('#k', d).focus(); await addEntries(t.items.map(e => ({ ...e, amt: +(e.amt * k).toFixed(1) })), meal); toast(`${t.name} eingetragen`); d.close(); done(); },
    del: async () => { S.tpl = S.tpl.filter(x => x !== t); await db.put('kv', S.tpl, 'templates'); d.close(); changed(); },
  });
  $('#k', d).addEventListener('input', () => { const k = num($('#k', d).value) || 0; $('#four', d).innerHTML = four(C.sum(t.items).v.map(x => x * k)); });
}

/** Lebensmittel anlegen oder ändern. Grundlebensmittel werden dabei als eigene Kopie gespeichert. */
function openForm(f, done) {
  const v = f.v || [], unit = f.unit || 'g', inp = ([k, l, u], i) => fld('v_' + k, l, v[i], u);
  const per = u => u === 'g' || u === 'ml' ? `Nährwerte je 100 ${u}` : 'Nährwerte je Stück';
  const d = sheet(f.id ? 'Nährwerte ändern' : 'Neues Lebensmittel', `${f.note ? `<p class="note">${esc(f.note)}</p>` : ''}${f.id || f.ean ? '' : `<details ${f.pasted ? 'hidden' : ''}><summary>Fertige Werte einfügen</summary><label class="fld"><span>Code von Claude</span><input id="ps" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="STADION1;…"><small>Halte das Feld gedrückt und tippe auf „Einsetzen“.</small></label></details>`}<label class="fld"><span>Name</span><input id="nm" autocomplete="off" value="${esc(f.name)}"></label><label class="fld"><span>Marke (freiwillig)</span><input id="br" autocomplete="off" value="${esc(f.brand)}"></label>
  <div class="fld"><span>Einheit</span>${chips('un', [['g', 'Gramm'], ['ml', 'Milliliter'], ['Stück', 'Stück']], unit)}</div><h3 id="per">${per(unit)}</h3>
  <div class="g2">${N.slice(0, 8).map(inp).join('')}</div><details><summary>Vitamine, Mineralstoffe, Kollagen</summary><div class="g2">${N.slice(8).map((x, i) => inp(x, i + 8)).join('')}${fld('v_col', 'Kollagen', f.v ? C.collagen({ name: f.name || '', v }) : null, 'g')}</div></details>
  <div class="g2"><label class="fld"><span>Portion heißt</span><input id="pn" autocomplete="off" placeholder="z. B. Becher" value="${esc(f.por?.[0]?.[0])}"></label>${fld('pa', 'Portion hat', f.por?.[0]?.[1], '<span id="pu">' + esc(unit) + '</span>')}</div>
  ${fld('ean', 'Barcode (freiwillig)', f.ean, '')}<p class="err" id="e" role="alert"></p><button class="btn main" data-act="ok">Speichern</button>${f.id && S.foods.has(f.id) ? '<button class="link" style="color:#ff9b85" data-act="del">Aus meinen Lebensmitteln löschen</button>' : ''}`, {
    ok: async () => {
      const g = i => $('#' + i, d).value.trim(), name = g('nm'), vals = [...N.map(x => num(g('v_' + x[0]))), num(g('v_col'))], bad = [...N, ['col', 'Kollagen']].find((x, i) => g('v_' + x[0]) && !(vals[i] >= 0)), ean = g('ean').replace(/\D/g, ''), u = chipVal(d, 'un'), pa = num(g('pa'));
      const g100 = u !== 'Stück', er = !name ? 'Gib dem Lebensmittel einen Namen.' : bad ? `${bad[1]}: Bitte eine Zahl eingeben.` : vals[0] == null ? 'Trag die Kalorien ein.' : g100 && [1, 2, 3, N.length].some(i => vals[i] > 100) ? 'Je 100 g können es höchstens 100 g sein.' : g100 && vals[0] > 920 ? 'Je 100 g sind höchstens etwa 900 kcal möglich. Hast du kJ eingetragen?' : g('ean') && !C.validEan(ean) ? 'Der Barcode stimmt nicht. Prüf die Ziffern.' : '';
      if (er) { $('#e', d).textContent = er; return; }
      const own = f.id && S.foods.has(f.id), n = { ...(own ? S.foods.get(f.id) : {}), id: own || f.src === 'off' ? f.id : C.uid('o'), name, brand: g('br'), unit: u, v: vals[N.length] == null ? vals.slice(0, N.length) : vals, por: pa > 0 ? [[g('pn') || 'Portion', pa], ...(f.por || []).slice(1)] : [], src: 'own' };
      if (ean) n.ean = ean.length === 12 ? '0' + ean : ean; else delete n.ean;
      if (f.id && !S.foods.has(f.id) && (base.has(f.id) || bls.has(f.id))) n.rep = f.id;
      if (n.id !== f.id && f.id && S.stats[f.id]) S.stats[n.id] = S.stats[f.id];
      S.foods.set(n.id, n); await db.put('foods', n); d.close(); done(n);
    },
    del: async () => { S.foods.delete(f.id); await db.del('foods', f.id); document.querySelectorAll('dialog').forEach(x => x.close()); toast('Lebensmittel gelöscht. Einträge im Tagebuch bleiben.'); },
  }, 'full');
  $('#ps', d)?.addEventListener('input', e => {
    if (!e.target.value.trim()) return; const x = C.parseCode(e.target.value);
    if (!x) { $('#e', d).textContent = ''; e.target.nextElementSibling.textContent = 'Das ist kein vollständiger Code. Kopier ihn noch einmal ganz.'; return; }
    d.close(); openForm({ ...x, pasted: true, note: 'Werte übernommen. Prüf sie kurz und tippe unten auf Speichern.' }, done);
  });
  $('#un', d).addEventListener('input', () => { const u = chipVal(d, 'un'); $('#per', d).textContent = per(u); $('#pu', d).textContent = u; });
}

// ---------- Scannen ----------
function openScan(meal, done) {
  let cam, dead = false; meal ??= autoMeal();
  const d = sheet('Barcode scannen', `<div class="cam"><video playsinline muted></video><p>Kamera startet …</p></div><div class="row"><button class="btn sp" data-act="torch" hidden>Licht</button><label class="btn sp" tabindex="0">Foto auswählen<input type="file" accept="image/*" id="ph" hidden></label></div>
  <form class="row" id="man"><input id="code" inputmode="numeric" placeholder="Nummer unter dem Barcode" aria-label="Nummer unter dem Barcode" autocomplete="off"><button class="btn">Suchen</button></form><p class="err" id="e" role="alert"></p>`, {
    torch: () => cam?.torch?.(), closed: () => { dead = true; cam?.stop(); }, retry: () => run(),
  }, 'full');
  const msg = t => { $('.cam p', d).textContent = t; }, err = t => { $('#e', d).textContent = t; };
  const found = async code => {
    err(''); msg('Produkt wird gesucht …');
    let f = [...S.foods.values()].find(x => x.ean === code);
    if (!f) {
      try { f = await C.lookup(code); } catch (e) {
        if (dead) return; msg('Keine Verbindung'); err('Die Produktdatenbank antwortet nicht. Prüf deine Verbindung und versuch es noch einmal.');
        $('#e', d).insertAdjacentHTML('beforeend', ' <button type="button" class="link">Nochmal</button>'); $('#e button', d).onclick = () => found(code); return;
      }
    }
    if (dead) return;
    const go = x => openAmount({ food: x, meal, done, fresh: x.src === 'off' }); d.close();
    if (f?.name && f.v[0] != null) go(f);
    else openForm({ ...(f ? { ...f, id: f.id } : { ean: code }), name: f?.name || '', note: f ? 'Das Produkt ist bekannt, aber es fehlen Angaben. Ergänze sie von der Packung.' : 'Dieses Produkt ist noch nicht in der Datenbank. Übertrag die Werte einmal von der Packung, danach erkennt die App den Barcode.' }, go);
  };
  const run = async () => {
    try { cam = await startCam($('video', d), c => { cam = null; found(c); }); if (dead) return cam?.stop(); msg('Barcode in den Rahmen halten'); $('[data-act=torch]', d).hidden = !cam?.torch; }
    catch (e) { console.warn(e); if (!dead) { msg(e.name === 'NotAllowedError' ? 'Kein Zugriff auf die Kamera' : 'Kamera nicht verfügbar'); err(e.name === 'NotAllowedError' ? 'Erlaube die Kamera in den iPhone-Einstellungen unter Safari, oder nimm ein Foto oder die Nummer.' : 'Nimm ein Foto des Barcodes oder tipp die Nummer ein.'); } }
  };
  $('#ph', d).addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; err(''); const c = await decodePhoto(f).catch(() => null); e.target.value = ''; if (!c) return err('Auf dem Foto ist kein Barcode zu erkennen. Geh näher ran und halte ihn gerade.'); cam?.stop(); cam = null; found(c); });
  $('#man', d).addEventListener('submit', e => { e.preventDefault(); let c = $('#code', d).value.replace(/\D/g, ''); if (c.length === 12) c = '0' + c; if (!C.validEan(c)) return err('Die Nummer stimmt nicht. Sie hat 8 oder 13 Ziffern.'); cam?.stop(); cam = null; found(c); });
  run();
}
/** Mahlzeit nach Uhrzeit: die Mahlzeiten verteilen sich gleichmäßig zwischen 5 und 22 Uhr. */
function autoMeal() { const m = S.prof.meals, h = new Date().getHours(); return m[m.length > 3 ? (h < 11 ? 0 : h < 15 ? 1 : h < 17 ? m.length - 1 : 2) : Math.min(m.length - 1, Math.max(0, Math.floor((h - 5) / 17 * m.length)))].id; }

// ---------- Aktionen der Hauptansicht ----------
const act = {
  tab: b => { S.tab = b.dataset.id; return render(); },
  day: b => goDay(C.addDays(S.date, +b.dataset.n)),
  range: b => { S.range = +b.dataset.n; return render(true); },
  span: b => { S.span = +b.dataset.n; return render(true); },
  add: b => openPicker(b.dataset.id), scan: () => openScan(),
  entry: b => openAmount({ entry: S.day.entries.find(e => e.id === b.dataset.id) }),
  mealmenu: b => {
    const m = b.dataset.id, es = S.day.entries.filter(e => e.meal === m), d = sheet(mealName(m), `<button class="btn" style="width:100%" data-act="copy">Vom Vortag übernehmen</button>${es.length ? '<button class="btn" style="width:100%" data-act="save">Als Vorlage speichern</button><button class="btn danger" style="width:100%" data-act="clear">Mahlzeit leeren</button>' : ''}`, {
      copy: async () => { const y = (await loadDay(C.addDays(S.date, -1))).entries.filter(e => e.meal === m); d.close(); if (!y.length) return toast('Am Vortag ist hier nichts eingetragen.'); await addEntries(y, m); toast(`${y.length} ${y.length === 1 ? 'Eintrag' : 'Einträge'} übernommen`); },
      save: () => { d.close(); const n = sheet('Als Vorlage speichern', '<label class="fld"><span>Name der Vorlage</span><input id="nm" autocomplete="off" placeholder="z. B. Haferbrei mit Beeren"></label><button class="btn main" data-act="ok">Speichern</button>', { ok: async () => { const name = $('#nm', n).value.trim(); if (!name) return $('#nm', n).focus(); S.tpl.push({ id: C.uid('v'), name, items: es.map(({ id, meal, ...e }) => e) }); await db.put('kv', S.tpl, 'templates'); n.close(); toast('Vorlage gespeichert'); } }); },
      clear: async () => { const day = S.day, old = day.entries; day.entries = old.filter(e => e.meal !== m); await db.put('days', day); await render(true); d.close(); toast('Mahlzeit geleert', async () => { day.entries = old; await db.put('days', day); await render(true); }); },
    });
  },
  body: () => { const d = sheet('Körperdaten und Ziele', `<form id="bodyform" class="stack">${bodyFields()}<button class="btn main">Speichern</button></form>`, {}, 'full'); bindBody($('form', d), () => d.close()); },
  weigh: () => {
    const d = sheet('Wiegen', `${fld('kg', 'Gewicht', '', 'kg', '', `placeholder="${esc(fmt(kgAt(), 1))}"`)}<label class="fld"><span>Datum</span><input type="date" id="dt" value="${C.today()}" max="${C.today()}"></label><button class="btn main" data-act="ok">Speichern</button>`, {
      ok: async () => { const k = num($('#kg', d).value), t = $('#dt', d).value; if (!(k >= 35 && k <= 300) || !t || t > C.today()) return $('#kg', d).focus(); S.weights[t] = k; await db.put('kv', S.weights, 'weights'); d.close(); await render(true); },
    });
  },
  delkg: async b => { const k = b.dataset.id, old = S.weights[k]; if (Object.keys(S.weights).length < 2) return toast('Die letzte Messung wird für die Berechnung gebraucht.'); delete S.weights[k]; await db.put('kv', S.weights, 'weights'); await render(true); toast('Messung gelöscht', async () => { S.weights[k] = old; await db.put('kv', S.weights, 'weights'); await render(true); }); },
  plan: () => {
    const P = S.prof.plan || { start: C.today(), end: C.addDays(C.today(), 84), from: kgAt(), kg: null };
    const d = sheet('Zeitplan', `<div class="g2"><label class="fld"><span>Start</span><input type="date" id="s" value="${P.start}"></label>${fld('f', 'Startgewicht', P.from, 'kg')}</div><div class="g2"><label class="fld"><span>Ziel am</span><input type="date" id="z" value="${P.end}"></label>${fld('g', 'Zielgewicht', P.kg, 'kg')}</div><p class="note" id="r" aria-live="polite" hidden></p><button class="btn main" data-act="ok">Speichern</button>${S.prof.plan ? '<button class="link" style="color:#ff9b85" data-act="del">Zeitplan löschen</button>' : ''}`, {
      ok: async () => { const p = read(); if (!p) { $('#r', d).hidden = false; $('#r', d).textContent = 'Füll alle Felder aus. Das Ziel muss mindestens eine Woche nach dem Start liegen.'; return; } S.prof.plan = p; await saveProf(); d.close(); await render(true); },
      del: async () => { delete S.prof.plan; await saveProf(); d.close(); await render(true); },
    });
    const read = () => { const p = { start: $('#s', d).value, end: $('#z', d).value, from: num($('#f', d).value), kg: num($('#g', d).value) }; return p.start && p.end && C.dayNo(p.end) - C.dayNo(p.start) >= 7 && p.from >= 35 && p.kg >= 35 && p.kg <= 300 && p.from <= 300 ? p : null; };
    d.addEventListener('input', () => { const p = read(), r = $('#r', d); r.hidden = !p; if (p) { const c = planCalc(p); r.textContent = `${fmt(Math.abs(c.week), 2)} kg pro Woche, das sind etwa ${fmt(Math.abs(c.delta))} kcal ${c.delta < 0 ? 'Defizit' : 'Überschuss'} am Tag. ${c.warn}`; r.classList.toggle('warn', !!c.warn); } });
  },
  useplan: async () => { const r = planCalc(S.prof.plan); S.prof.delta = r.delta; S.prof.phase = r.week < -.05 ? 'cut' : r.week > .05 ? 'bulk' : 'hold'; await saveProf(); await render(true); toast(`Tagesziel jetzt ${fmt(goals().kcal)} kcal`); },
  usereal: async b => { S.prof.tdee = +b.dataset.n; await saveProf(); await render(true); toast(`Tagesziel jetzt ${fmt(goals().kcal)} kcal`); },
  meals: () => {
    let L = S.prof.meals.map(m => ({ ...m }));
    const grab = () => d.querySelectorAll('[data-m]').forEach((i, n) => { L[n].name = i.value; });
    const d = sheet('Mahlzeiten', '<div id="ml"></div><button class="btn" style="width:100%" data-act="new">Mahlzeit hinzufügen</button><button class="btn main" data-act="ok">Speichern</button>', {
      new: () => { grab(); L.push({ id: C.uid('m'), name: '' }); draw(); d.querySelectorAll('[data-m]')[L.length - 1].focus(); },
      up: b => { grab(); const i = +b.dataset.n;[L[i - 1], L[i]] = [L[i], L[i - 1]]; draw(); }, rm: b => { grab(); L.splice(+b.dataset.n, 1); draw(); },
      ok: async () => { grab(); L = L.map(m => ({ ...m, name: m.name.trim() })).filter(m => m.name); if (!L.length) return; S.prof.meals = L; await saveProf(); d.close(); await render(true); },
    }), draw = () => { $('#ml', d).innerHTML = L.map((m, i) => `<div class="row" style="margin-bottom:8px;gap:2px"><input data-m value="${esc(m.name)}" aria-label="Name der Mahlzeit ${i + 1}" maxlength="40">${i ? ic('up', 'up', 'Nach oben', '', `data-n="${i}"`) : '<span class="ic"></span>'}${L.length > 1 ? ic('del', 'rm', 'Löschen', '', `data-n="${i}"`) : ''}</div>`).join(''); };
    draw();
  },
  export: async () => {
    const f = new File([JSON.stringify(await db.dump())], `stadion-${C.today()}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
      localStorage.setItem('backup', new Date().toISOString()); await render(true);
    } catch (e) { if (e.name !== 'AbortError') throw e; }
  },
  wipe: () => confirmSheet('Alle Daten löschen?', 'Tagebuch, Gewicht, eigene Lebensmittel und Vorlagen werden endgültig gelöscht. Sichere sie vorher, wenn du sie noch brauchst.', 'Endgültig löschen', async () => { await db.clear(); localStorage.removeItem('backup'); location.reload(); }),
};
async function importFile(file) {
  let b; try { b = JSON.parse(await file.text()); } catch { /* unten abgefangen */ }
  const okDay = d => d && /^\d{4}-\d\d-\d\d$/.test(d.date) && Array.isArray(d.entries) && d.entries.every(e => e && typeof e.amt === 'number' && Array.isArray(e.v));
  if (b?.app !== 'stadion' || !b.kv?.profile || !Array.isArray(b.foods) || !Array.isArray(b.days) || !b.days.every(okDay)) return toast('Das ist keine Sicherung dieser App.');
  confirmSheet('Sicherung einspielen?', `Die Sicherung vom ${new Date(b.created).toLocaleDateString('de-DE')} mit ${b.days.length} Tagen ersetzt alles, was jetzt in der App ist.`, 'Einspielen', async () => { await db.restore(b); location.reload(); });
}
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.closest('dialog')) Promise.resolve(act[b.dataset.act]?.(b)).catch(fail); });
$('#main').addEventListener('change', e => { if (e.target.id === 'pick' && e.target.value) goDay(e.target.value).catch(fail); if (e.target.id === 'import' && e.target.files[0]) { importFile(e.target.files[0]).catch(fail); e.target.value = ''; } });

// Nach Mitternacht auf den neuen Tag springen, wenn „Heute“ offen war
let seen = C.today();
document.addEventListener('visibilitychange', () => { const t = C.today(); if (!document.hidden && t !== seen) { if (S.date === seen && S.prof && !$('dialog')) goDay(t); seen = t; } });

(async () => {
  try {
    const [p, w, s, t, f] = await Promise.all([db.get('kv', 'profile'), db.get('kv', 'weights'), db.get('kv', 'stats'), db.get('kv', 'templates'), db.all('foods')]);
    Object.assign(S, { prof: p || null, weights: w || {}, stats: s || {}, tpl: t || [], foods: new Map(f.map(x => [x.id, x])), day: await loadDay(S.date) });
    await render();
  } catch (e) { console.error(e); $('#main').innerHTML = '<div class="hello stack"><h1>Speicher nicht verfügbar</h1><p>Die App kann auf diesem Gerät nichts speichern. Öffne sie nicht im privaten Modus und lade sie neu.</p></div>'; }
  loadBls().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
