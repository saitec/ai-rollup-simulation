// The explainer reads the game's own copy and simulation, so it can never drift from what the game says.
import { DECISION_COPY, CHAPTERS, ENDINGS } from '../src/game/content.js';
import { run } from '../src/game/sim.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const HI = '#178aa8';
const MUTED = '#b6c6ca';
const SURFACE = '#fbfdf8';

// ---------- font, grain and media (paths stay relative, so the page works under any sub-path) ----------
new FontFace('LXGW WenKai', 'url(../fonts/lxgw-wenkai.woff2)').load().then((f) => document.fonts.add(f)).catch(() => {});
document.body.style.setProperty('--grain', 'url(../grain.webp)');
// Where a video file isn't shipped (the Claude artifact leaves them out), show its poster linked to the hosted copy.
const HOSTED = 'https://saitec.github.io/ai-rollup-simulation/';
for (const el of document.querySelectorAll('[data-src]')) {
  if (el.dataset.poster) el.poster = el.dataset.poster;
  if (el.tagName === 'VIDEO') {
    const fallback = () => {
      if (!el.isConnected) return;
      const a = document.createElement('a');
      a.href = HOSTED + el.dataset.src.replace('../', '');
      a.target = '_blank';
      a.rel = 'noopener';
      a.className = 'poster-link';
      a.innerHTML = `<img class="frame" src="${el.dataset.poster}" alt="" /><span>▶ Watch the run</span>`;
      el.replaceWith(a);
    };
    el.addEventListener('error', fallback, { once: true });
    // a quick check up front, since videos that don't preload only report a missing file when played
    fetch(el.dataset.src, { method: 'HEAD' }).then((r) => { if (!r.ok) fallback(); }, fallback);
  }
  el.src = el.dataset.src;
  if (el.autoplay) el.play?.().catch(() => {});
}

// ---------- the eight calls ----------
const list = $('call-list');
DECISION_COPY.forEach((d, i) => {
  const right = d.options.find((o) => o.good);
  const wrong = d.options.find((o) => !o.good);
  const li = document.createElement('li');
  li.className = 'call';
  li.innerHTML = `<span class="num">${i + 1}</span>
    <div class="meta"><span class="kicker">${d.idea}</span><span class="chapter">${CHAPTERS[d.chapter]}</span></div>
    <h3>${d.ask}</h3><p class="detail">${d.detail}</p>
    <div class="opt right"><i class="mark">✓</i><div><b>${right.label}</b><span>${d.result.true}</span></div></div>
    <div class="opt wrong"><i class="mark">✗</i><div><b>${wrong.label}</b><span>${d.result.false}</span></div></div>
    <p class="lesson">${d.lesson}</p>`;
  list.appendChild(li);
});

// ---------- every possible game ----------
const games = [];
for (let n = 0; n < 256; n++) {
  const choices = DECISION_COPY.map((_, i) => !!(n & (1 << i)));
  const r = run(choices);
  games.push({ n, choices, ending: r.ending, m: r.metrics });
}
const ROWS = ['collective', 'family', 'covenant', 'empty'];
const byEnding = Object.fromEntries(ROWS.map((k) => [k, games.filter((g) => g.ending === k)]));
$('n-collective').textContent = byEnding.collective.length;
$('n-total').textContent = games.length;

const ALL = DECISION_COPY.map(() => true);
const flip = (...idx) => ALL.map((g, i) => (idx.includes(i) ? !g : g));
const STRATEGIES = [
  ['Right call every time', ALL],
  ['Bought three more instead of cross-selling', flip(7)],
  ['Took the debt', flip(3)],
  ['All cash, then mandated the OS', flip(2, 4)],
  ['Sold it 30% cheaper', flip(5)],
  ['Bought the biggest studio', flip(1)],
  ['Wrong call every time', ALL.map(() => false)],
].map(([name, choices]) => {
  const r = run(choices);
  return { name, choices, ending: r.ending, m: r.metrics };
});

const money = (v) => `$${v >= 10 ? Math.round(v) : v.toFixed(1)}M`;
const el = (tag, attrs = {}, text) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
};

// tooltip
const tip = $('tip');
function showTip(e, html) {
  tip.innerHTML = html;
  tip.hidden = false;
  const pad = 14;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = e.clientX + pad, y = e.clientY + pad;
  if (x + w > innerWidth - 8) x = e.clientX - w - pad;
  if (y + h > innerHeight - 8) y = e.clientY - h - pad;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}
const hideTip = () => (tip.hidden = true);
const describe = (g, title) => `<b>${title ?? ENDINGS[g.ending].title}</b>
  <div class="picks">${g.choices.map((c, i) => `<i class="${c ? 'y' : 'n'}" title="${DECISION_COPY[i].idea}">${c ? '✓' : '✗'}</i>`).join('')}</div>
  <div>Worth <b>${money(g.m.value)}</b></div>
  <div class="k">Revenue ${money(g.m.arr)} · margin ${Math.round(g.m.margin * 100)}% · ${g.m.multiple.toFixed(1)}x</div>`;

const XMAX = 80;
function axis(svg, x, top, bottom, left, right) {
  for (let v = 0; v <= XMAX; v += 20) {
    const px = x(v);
    svg.append(el('line', { x1: px, x2: px, y1: top, y2: bottom, stroke: '#e1ebe8', 'stroke-width': 1 }));
    svg.append(el('text', { x: px, y: bottom + 18, 'text-anchor': v === 0 && px < 20 ? 'start' : 'middle', class: 'tick' }, `$${v}M`));
  }
}

function drawStrip() {
  const host = $('strip');
  const W = Math.max(320, host.clientWidth);
  const narrow = W < 560;
  const L = narrow ? 10 : 200, R = 20, band = narrow ? 86 : 66, T = 6;
  const H = T + band * ROWS.length + 30;
  const x = (v) => L + (v / XMAX) * (W - L - R);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  axis(svg, x, T, T + band * ROWS.length, L, R);
  const r = narrow ? 4 : 4.5;
  const placed = [];
  ROWS.forEach((key, row) => {
    const cy = T + band * row + (narrow ? band * 0.62 : band / 2);
    const lx = narrow ? L : 0;
    const ly = narrow ? T + band * row + 16 : cy - 2;
    if (narrow) {
      // one line per row: the name, then its count in the quieter ink
      const t = el('text', { x: lx, y: ly, class: 'row-label' }, ENDINGS[key].title);
      t.append(el('tspan', { class: 'count', dx: 8 }, `${byEnding[key].length} games`));
      svg.append(t);
    } else {
      svg.append(el('text', { x: lx, y: ly, class: 'row-label' }, ENDINGS[key].title));
      svg.append(el('text', { x: 0, y: cy + 16, class: 'count' }, `${byEnding[key].length} games`));
    }
    // simple beeswarm: sort by value, then take the nearest free slot above or below the centre line
    const mine = [];
    const room = (narrow ? band * 0.36 : band / 2) - r - 2;
    for (const g of [...byEnding[key]].sort((a, b) => a.m.value - b.m.value)) {
      const px = x(g.m.value);
      let py = cy;
      for (let k = 0; k < 40; k++) {
        const off = Math.ceil(k / 2) * (r * 2 + 1) * (k % 2 ? 1 : -1);
        if (Math.abs(off) > room) { py = cy + (((g.n * 37) % 17) / 16 - 0.5) * room * 2; break; }
        const cand = cy + off;
        if (!mine.some((q) => (q.x - px) ** 2 + (q.y - cand) ** 2 < (r * 2 + 1) ** 2)) { py = cand; break; }
      }
      mine.push({ x: px, y: py, g });
    }
    for (const d of mine) {
      const c = el('circle', { cx: d.x, cy: d.y, r, fill: key === 'collective' ? HI : MUTED, stroke: SURFACE, 'stroke-width': 2, class: 'dot' });
      c.addEventListener('pointerenter', (e) => { c.classList.add('on'); showTip(e, describe(d.g)); });
      c.addEventListener('pointermove', (e) => showTip(e, describe(d.g)));
      c.addEventListener('pointerleave', () => { c.classList.remove('on'); hideTip(); });
      svg.append(c);
      placed.push(d);
    }
  });
  // the one game that gets every call right gets a direct label
  const best = placed.find((d) => d.g.n === 255);
  if (best) {
    svg.append(el('circle', { cx: best.x, cy: best.y, r: r + 4, fill: 'none', stroke: HI, 'stroke-width': 1.5 }));
    // on a phone the label sits at the right end of the row's title line, clear of the dots
    const at = narrow ? { x: W - R, y: T + 16 } : { x: best.x - r - 8, y: best.y - r - 8 };
    svg.append(el('text', { ...at, 'text-anchor': 'end', class: 'val' }, `${narrow ? 'All right' : 'Every call right'}: ${money(best.g.m.value)}`));
  }
  host.replaceChildren(svg);
}

function drawBars() {
  const host = $('bars');
  const W = Math.max(320, host.clientWidth);
  const narrow = W < 560;
  const L = narrow ? 0 : 300, R = 64, row = narrow ? 58 : 44, T = 4, thick = 20;
  const H = T + row * STRATEGIES.length + 30;
  const x = (v) => (narrow ? 0 : L) + (v / XMAX) * (W - (narrow ? 0 : L) - R);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  axis(svg, x, T, T + row * STRATEGIES.length, L, R);
  STRATEGIES.forEach((s, i) => {
    const top = T + row * i + (narrow ? 22 : (row - thick) / 2);
    const x0 = x(0), x1 = Math.max(x0 + 4, x(s.m.value));
    const rr = 4;
    const path = `M${x0},${top} H${x1 - rr} Q${x1},${top} ${x1},${top + rr} V${top + thick - rr} Q${x1},${top + thick} ${x1 - rr},${top + thick} H${x0} Z`;
    const bar = el('path', { d: path, fill: i === 0 ? HI : MUTED });
    const labelY = narrow ? top - 6 : top + thick / 2 + 5;
    svg.append(el('text', { x: narrow ? 0 : L - 14, y: labelY, 'text-anchor': narrow ? 'start' : 'end', class: 'row-label' }, s.name));
    svg.append(bar);
    svg.append(el('text', { x: x1 + 8, y: top + thick / 2 + 5, class: 'val' }, money(s.m.value)));
    const hit = el('rect', { x: 0, y: T + row * i, width: W, height: row, fill: 'transparent' });
    hit.addEventListener('pointermove', (e) => { bar.setAttribute('opacity', 0.8); showTip(e, describe(s, `${s.name} → ${ENDINGS[s.ending].title}`)); });
    hit.addEventListener('pointerleave', () => { bar.removeAttribute('opacity'); hideTip(); });
    svg.append(hit);
  });
  host.replaceChildren(svg);
}

// table view and ending cards
$('strategy-table').querySelector('tbody').innerHTML = STRATEGIES.map((s) => `<tr><td>${s.name}</td><td>${ENDINGS[s.ending].title}</td><td>${money(s.m.arr)}</td><td>${Math.round(s.m.margin * 100)}%</td><td>${s.m.multiple.toFixed(1)}x</td><td>${money(s.m.value)}</td></tr>`).join('');
$('ending-table').querySelector('tbody').innerHTML = ROWS.map((k) => {
  const v = byEnding[k].map((g) => g.m.value);
  return `<tr><td>${ENDINGS[k].title}</td><td>${v.length}</td><td>${money(Math.min(...v))}</td><td>${money(Math.max(...v))}</td></tr>`;
}).join('');
$('ending-cards').innerHTML = ROWS.map((k) => `<div class="ending reveal${k === 'covenant' || k === 'empty' ? ' bad' : ''}"><h4>${ENDINGS[k].title}</h4><p>${ENDINGS[k].line}</p><span class="n">${byEnding[k].length} of ${games.length} games</span></div>`).join('');

// colour swatches from the game's tokens
const SW = [
  ['paper', '#fbfdf8', 'cards, buttons'], ['ink', '#23485a', 'text, outlines'], ['line', '#b9d6d0', 'borders, drop edges'],
  ['accent', '#3f9fb5', 'you, primary'], ['accent-2', '#2b7a8e', 'title strokes'], ['gold', '#f0c64a', 'value, the ring'],
  ['good', '#3f9a6b', 'right calls'], ['bad', '#c0605a', 'wrong calls'], ['sky', '#79bde8', 'the backdrop'],
];
$('swatches').innerHTML = SW.map(([n, c, use]) => `<div class="sw"><i style="background:${c}"></i><div>${n}<small>${c} · ${use}</small></div></div>`).join('');

// ---------- draw, redraw on resize, reveal on scroll ----------
const draw = () => { drawStrip(); drawBars(); };
draw();
let raf = 0;
new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }).observe($('strip'));

const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
for (const n of document.querySelectorAll('.reveal, .call, .stairs')) io.observe(n);
addEventListener('scroll', hideTip, { passive: true });
