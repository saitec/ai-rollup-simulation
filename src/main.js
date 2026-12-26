import { createAudio } from './audio.js';
import { can3D, createStage3D } from './stage3d.js';
import { createStage2D } from './stage2d.js';
import { loadFlatArt } from './game/flat.js';
import { newGame, decide, epilogue, metrics, ending, STUDIOS, FILTERS, RULES } from './game/sim.js';
import { CHAPTERS, DECISION_COPY, ENDINGS } from './game/content.js';

const $ = (id) => document.getElementById(id);
const audio = createAudio();

// ---------- loading: phases, real progress, tips, and a way out if anything stalls ----------
const TIPS = [
  'Studios trade at about 1.2x revenue. AI roll-ups get priced at 15 to 21x.',
  'Buy, boost, bundle. In that order.',
  'Five filters before any offer: retainers, low churn, similar workflows, a committed founder, fixable data.',
  'Cost wins get copied in 18 to 24 months. Sell outcomes instead.',
  'Founders keep real equity. They are why the clients stay.',
  'One workflow engineer per studio. Meet the clients first.',
  'Tip: drag the island to look around.',
];
const load = {
  done: false,
  failed: false,
  tip: Math.floor(Math.random() * TIPS.length),
  phase(text) {
    if (!this.failed) $('load-text').textContent = text;
  },
  progress(f) {
    $('load-bar').style.width = `${Math.round(f * 100)}%`;
    if (!this.failed) $('load-text').textContent = `Loading the island… ${Math.round(f * 100)}%`;
  },
  fail(err) {
    this.failed = true;
    $('loading').classList.add('failed');
    $('load-text').textContent = `Something went wrong: ${err?.message ?? err}`;
    $('load-actions').hidden = false;
  },
  finish() {
    this.done = true;
    $('load-bar').style.width = '100%';
    $('loading').classList.add('done');
    clearInterval(tipTimer);
  },
};
const showTip = () => {
  const el = $('load-tip');
  el.classList.remove('in');
  void el.offsetWidth;
  el.textContent = TIPS[load.tip++ % TIPS.length];
  el.classList.add('in');
};
showTip();
const tipTimer = setInterval(showTip, 3600);
// if 3D is slow or stuck, offer the light version rather than leave anyone staring at a bar
setTimeout(() => {
  if (!load.done) $('load-actions').hidden = false;
}, 14000);
$('btn-retry').onclick = () => location.reload();
let wantLight;
const lightAsked = new Promise((res) => (wantLight = res));
$('btn-light').onclick = () => wantLight();

function toast(text, ms = 5200) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), ms);
}

addEventListener('unhandledrejection', (e) => console.error('unhandled', e.reason));
addEventListener('error', (e) => console.error('error', e.error ?? e.message));

// ---------- the stage: 3D where the browser can, the 2D island everywhere else ----------
async function boot() {
  let stage = null;
  let why = '';
  const flat = location.hash === '#flat';
  load.phase('Checking your browser…');
  if (!flat && (await can3D())) {
    const signal = { aborted: false };
    const start = (webgl) =>
      createStage3D({ audio, signal, webgl, onProgress: (f) => load.progress(f), onPhase: (t) => load.phase(t), onFrame: placeTags, onLost: () => switchTo2D() });
    try {
      stage = await Promise.race([
        // WebGPU first; if it starts and then gives up, WebGL2 draws the same island
        start(false).catch((err) => {
          if (err.backend !== 'WebGPU' || signal.aborted) throw err;
          console.warn('WebGPU gave up, trying WebGL2', err);
          return start(true);
        }),
        lightAsked.then(() => {
          signal.aborted = true;
          return null;
        }),
      ]);
      if (!stage) why = 'picked';
    } catch (err) {
      console.warn('3D island failed, switching to the 2D island', err);
      why = 'failed';
      signal.aborted = true;
    }
  } else why = flat ? 'picked' : 'no3d';
  if (!stage) {
    load.phase('Painting the island…');
    stage = createStage2D({ audio, onFrame: placeTags, art: await flatArt((f) => load.progress(f)) });
  }
  $('backend').textContent = stage.kind === '2D' ? 'Light version' : stage.kind;
  if (why === 'no3d') toast('This browser can’t draw 3D, so you’re playing the light version. Same game, same numbers.');
  if (why === 'failed') toast('3D didn’t start here, so you’re playing the light version. Same game, same numbers.');
  return stage;
}

let stage, island;
// a scene on the island resolves early if the stage is swapped mid-animation, so the game never waits
// on a canvas that is gone
let swapped, swapNow;
const armSwap = () => (swapped = new Promise((r) => (swapNow = r)));
armSwap();
const scene = (p) => Promise.race([p, swapped]);
// the light version's baked art; without it the 2D stage draws its own shapes
const flatArt = (onProgress) =>
  loadFlatArt(onProgress).catch((err) => {
    console.warn('light-version art unavailable, drawing shapes instead:', err);
    return null;
  });
let switching = false;
async function switchTo2D() {
  if (!load.done || stage?.kind === '2D' || switching) return;
  switching = true;
  console.warn('3D context lost, switching to the 2D island');
  stage.dispose?.();
  const attract = game.ended || $('hud').hidden;
  stage = createStage2D({ audio, onFrame: placeTags, art: await flatArt() });
  island = stage.island;
  if (!$('hud').hidden) island.sync(game.state, game.index);
  stage.attract = attract;
  $('backend').textContent = 'Light version';
  paintStats();
  const resume = swapNow;
  armSwap();
  resume();
  switching = false;
  toast('The 3D view stopped on this device, so we switched to the light version. Your game carries on.');
}
// floating name tags over each camp, the Lab and the tree
const tags = {};
function makeTag(key, html, cls = '') {
  const el = document.createElement('div');
  el.className = `tag ${cls}`;
  el.innerHTML = html;
  $('labels').appendChild(el);
  tags[key] = el;
  return el;
}
function buildTags() {
  $('labels').innerHTML = '';
  for (const id of Object.keys(island.camps)) {
    const st = STUDIOS[id];
    makeTag(id, `<i style="background:${st.tone}"></i>${st.name}<small>$${st.rev.toFixed(1)}M</small>`);
    tags[id].rev = tags[id].querySelector('small');
  }
  makeTag('lab', 'The Lab<small>workflow engineers</small>', 'plain');
  makeTag('tree', 'Memory<small id="tree-level">0 / 5</small>', 'plain');
}
// where the top bar's pieces are, so a tag can step aside instead of sliding under them
let bar = [], barAge = 0;
const underBar = (el, p) => {
  const w = (el.w ||= el.offsetWidth), l = p.x - w / 2, r = p.x + w / 2;
  return bar.some((b) => p.y > b.top && p.y - 28 < b.bottom && Math.min(r, b.right) - Math.max(l, b.left) > w * 0.25);
};
function placeTags() {
  if (!stage) return;
  if (barAge-- <= 0) {
    barAge = 30;
    bar = ['chapter', 'tray', 'stats', 'log'].map((id) => $(id).getBoundingClientRect()).filter((b) => b.width);
    for (const el of Object.values(tags)) el.w = 0;
  }
  for (const [key, el] of Object.entries(tags)) {
    // the Memory tag rides above the tree as it grows
    const p = stage.screenPos(key, key === 'tree' ? 1.35 + 0.42 * game.state.memory : undefined);
    el.style.display = p && !game.ended ? '' : 'none';
    if (p) {
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.classList.toggle('aside', underBar(el, p));
    }
  }
}

// ---------- the numbers ----------
const money = (v) => `$${v.toFixed(1)}M`;
let shown = null;
// how a change reads in the little label that floats out of a stat
const DELTA = {
  cash: (d) => `${d > 0 ? '+' : '−'}$${Math.abs(d).toFixed(1)}M`,
  arr: (d) => `${d > 0 ? '+' : '−'}$${Math.abs(d).toFixed(1)}M`,
  margin: (d) => `${d > 0 ? '+' : '−'}${Math.abs(Math.round(d * 100))} pts`,
  memory: (d) => (d > 0 ? `+${d} memory` : `${d} memory`),
  mult: (d) => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}x`,
};
function floatDelta(k, d) {
  if (!d || !Number.isFinite(d) || (k !== 'memory' && Math.abs(d) < 0.05 && k !== 'margin') || (k === 'margin' && Math.abs(d) < 0.005)) return;
  const host = $(`st-${k}`).parentElement;
  const el = document.createElement('span');
  el.className = `delta ${d > 0 ? 'up' : 'down'}`;
  el.textContent = DELTA[k](d);
  host.appendChild(el);
  setTimeout(() => el.remove(), 1700);
}
// founders of studios you own, as portraits (kings run the louder studios, queens the others)
const FOUNDER = (id) => (id === 'loud' || id === 'reel' ? 'k' : 'q');
let trayKey = '';
function paintTray() {
  const s = game.state;
  const key = s.studios.map((x) => x.id + (s.founderLeft && x.id === s.target ? '!' : '')).join(',');
  if (key === trayKey) return;
  trayKey = key;
  $('tray').innerHTML = s.studios
    .map((x, i) => `<img src="icons/${FOUNDER(x.id)}w.webp" class="${s.founderLeft && x.id === s.target ? 'gone' : ''}" style="animation-delay:${i * 90}ms" title="${STUDIOS[x.id].name}" alt="${STUDIOS[x.id].name}" />`)
    .join('') + (s.studios.length ? `<span class="adv">${s.studios.length} studio${s.studios.length > 1 ? 's' : ''}</span>` : '');
}
function paintStats() {
  const s = game.state;
  const m = metrics(s);
  const next = {
    cash: money(s.cash),
    arr: m.arr ? money(m.arr) : '—',
    margin: m.arr ? `${Math.round(m.margin * 100)}%` : '—',
    memory: '●'.repeat(s.memory) + '○'.repeat(5 - s.memory),
    mult: m.arr ? `${m.multiple.toFixed(1)}x` : '—',
  };
  const raw = { cash: s.cash, arr: m.arr, margin: m.margin, memory: s.memory, mult: m.arr ? m.multiple : 0 };
  for (const k of Object.keys(next)) {
    const el = $(`st-${k}`);
    el.textContent = next[k];
    el.classList.toggle('leaves', k === 'memory');
    if (shown && raw[k] !== shown[k]) {
      floatDelta(k, raw[k] - shown[k]);
      el.classList.remove('up', 'down');
      void el.offsetWidth;
      el.classList.add(raw[k] > shown[k] ? 'up' : 'down');
      setTimeout(() => el.classList.remove('up', 'down'), 1600);
    }
  }
  shown = raw;
  paintTray();
  const lvl = document.getElementById('tree-level');
  if (lvl) lvl.textContent = `${s.memory} / 5`;
  for (const id of Object.keys(island.camps)) {
    tags[id]?.classList.toggle('joined', island.camps[id].joined);
    const owned = s.studios.find((x) => x.id === id);
    if (tags[id]?.rev) tags[id].rev.textContent = `$${(owned ? owned.rev : STUDIOS[id].rev).toFixed(1)}M`;
  }
}

// ---------- the game ----------
const game = { state: newGame(), index: 0, busy: false, ended: false };

// big outlined words for the moment a call lands: [right call, wrong call]
const BANNERS = {
  'The staircase': ['Up the stairs!', 'Copied by Friday'],
  'The five filters': ['Good pick!', 'Wrong studio'],
  'The deal': ['Deal signed!', 'The founder walked'],
  'Equity first': ['Equity first!', 'Debt on the books'],
  'The first 90 days': ['Day one, done right', 'A client walked'],
  'Revenue over cost': ['Revenue up!', 'Cheap wins fade'],
  'Value in the centre': ['One front door!', 'Value stayed home'],
  'Cross-sell': ['Cross-sold!', 'Still siloed'],
};
function banner(text, warn = false) {
  const b = $('banner');
  b.querySelector('span').textContent = text;
  b.className = '';
  void b.offsetWidth;
  b.className = `show${warn ? ' warn' : ''}`;
}
// which character's portrait stands for each call in the deal log
const LOG_ICON = {
  'The staircase': () => 'pw',
  'The five filters': () => 'nw',
  'The deal': (s) => `${FOUNDER(s.target ?? 'tidy')}w`,
  'Equity first': (s, good) => (good ? 'kw' : 'rb'),
  'The first 90 days': () => 'bw',
  'Revenue over cost': () => 'rw',
  'Value in the centre': () => 'qw',
  'Cross-sell': () => 'nw',
};
function logMove(i, good) {
  const d = DECISION_COPY[i];
  const pick = d.options.find((o) => o.good === good);
  for (const li of $('moves').children) li.classList.remove('last');
  const li = document.createElement('li');
  li.className = 'last';
  li.innerHTML = `<span class="n">${i + 1}</span><img src="icons/${LOG_ICON[d.idea]?.(game.state, good) ?? 'pw'}.webp" alt="" /><span class="what" title="${pick.label}">${pick.label}</span><span class="ck ${good ? 'good' : 'bad'}">${good ? '✓' : '✗'}</span>`;
  $('moves').appendChild(li);
  $('moves').scrollTop = 1e6;
  $('log-count').textContent = `${$('moves').children.length} / ${DECISION_COPY.length}`;
  // opens to show the new line, then tucks itself away unless you opened it yourself
  $('log').classList.remove('closed');
  clearTimeout(logTimer);
  if (!logPinned) logTimer = setTimeout(() => $('log').classList.add('closed'), 3600);
}
let logPinned = false, logTimer;
$('log-head').onclick = () => {
  audio.play('click');
  clearTimeout(logTimer);
  logPinned = $('log').classList.toggle('closed') === false;
};

function setChapter(key, step) {
  const el = $('chapter');
  if ($('chapter-text').textContent !== CHAPTERS[key]) {
    el.classList.remove('swap');
    void el.offsetWidth;
    el.classList.add('swap');
  }
  $('chapter-text').textContent = CHAPTERS[key];
  if (key !== 'epilogue') stage.mood?.(key);
  $('step-text').textContent = step ? `${step} / ${DECISION_COPY.length}` : '';
}

function start() {
  audio.play('click');
  $('toast').hidden = true;
  island.build();
  game.state = newGame();
  game.index = 0;
  game.ended = false;
  shown = null;
  trayKey = '';
  $('moves').innerHTML = '';
  $('log-count').textContent = '';
  buildTags();
  paintStats();
  stage.attract = false;
  $('intro').hidden = $('end').hidden = true;
  $('hud').hidden = false;
  showDecision(0);
}

function filterGrid(ids, open) {
  const grid = $('filters');
  grid.innerHTML = '';
  for (const id of ids) {
    const st = STUDIOS[id];
    const col = document.createElement('div');
    col.className = 'fcol';
    col.innerHTML = `<h4>${st.name}<small>$${st.rev.toFixed(1)}M a year</small></h4>` +
      FILTERS.map(([key, label]) => `<div class="frow"><span>${label}</span><div class="flip" data-key="${key}"><div class="back">?</div><div class="front ${st.filters[key] ? 'yes' : 'no'}">${st.filters[key] ? '✓' : '✗'}</div></div></div>`).join('');
    grid.appendChild(col);
  }
  if (open) flipAll();
}
async function flipAll() {
  const flips = [...$('filters').querySelectorAll('.flip')];
  // row by row, so both studios flip side by side
  const rows = FILTERS.length;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < flips.length / rows; c++) flips[c * rows + r]?.classList.add('open');
    audio.play('select');
    await scene(island.wait(0.22));
  }
}

function showDecision(i) {
  const d = DECISION_COPY[i];
  game.index = i;
  setChapter(d.chapter, i + 1);
  const card = $('card');
  card.hidden = false;
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = '';
  $('card-idea').textContent = d.idea;
  $('card-ask').textContent = d.ask;
  $('card-detail').textContent = d.detail;
  $('result').hidden = true;
  $('filters').hidden = !d.filters;
  if (d.filters) filterGrid(['loud', 'tidy']);
  for (const t of Object.values(tags)) t.classList.remove('focus');
  if (d.filters) ['loud', 'tidy'].forEach((id) => tags[id]?.classList.add('focus'));
  const box = $('options');
  box.hidden = false;
  box.innerHTML = '';
  const opts = [...d.options];
  if (Math.random() < 0.5) opts.reverse();
  opts.forEach((o, n) => {
    const b = document.createElement('button');
    b.innerHTML = `${o.label}<small>${o.sub}</small><span class="num">${n + 1}</span>`;
    b.dataset.good = o.good;
    b.onclick = () => choose(i, o.good);
    box.appendChild(b);
  });
}

async function choose(i, good) {
  if (game.busy) return;
  game.busy = true;
  audio.play('click');
  [...$('options').children].forEach((b) => ((b.disabled = true), b.classList.toggle('picked', b.dataset.good === String(good))));
  const d = DECISION_COPY[i];
  const s = game.state;
  const memoryBefore = s.memory;
  decide(s, i, good);
  if (d.filters) await flipAll();
  $('card').classList.add('watching');
  await scene(island.wait(0.35));
  $('options').hidden = true;
  await scene(play(i, good, memoryBefore));
  paintStats();
  const words = BANNERS[d.idea];
  if (words) banner(words[good ? 0 : 1], !good);
  logMove(i, good);
  $('result-text').textContent = d.result[good];
  $('result-text').className = good ? 'good' : 'bad';
  $('result-lesson').innerHTML = `<b>The idea:</b> ${d.lesson}`;
  $('result').hidden = false;
  $('btn-next').textContent = i === DECISION_COPY.length - 1 ? 'Two years on →' : 'Next →';
  game.busy = false;
}

// what each decision looks like on the island
async function play(i, good, memoryBefore) {
  const s = game.state;
  const first = s.studios[0]?.id;
  const tree = () => (s.memory !== memoryBefore ? island.setTree(s.memory) : null);
  switch (DECISION_COPY[i].idea) {
    case 'The staircase':
      paintStats();
      return good ? island.cheer() : island.mistake();
    case 'The five filters':
      return good ? island.cheer() : island.mistake();
    case 'The deal': {
      await island.join(s.target, { founderLeaves: !good });
      paintStats();
      if (s.target === 'tidy') {
        await island.join('copy', { quick: true, by: 'scout' });
        paintStats();
      }
      return;
    }
    case 'Equity first':
      paintStats();
      return good ? island.cheer() : island.lenderArrives();
    case 'The first 90 days': {
      const ids = s.studios.map((x) => x.id);
      await island.engineer(ids[0], { proof: good, wizard: 0 });
      if (ids[1]) await island.engineer(ids[1], { proof: good, wizard: 1 });
      paintStats();
      if (s.covenant) await island.covenantTrips();
      await tree();
      return;
    }
    case 'Revenue over cost':
      await island.brandArrives(first, { cheap: !good });
      return;
    case 'Value in the centre':
      await island.toCentre(good);
      await tree();
      return;
    case 'Cross-sell': {
      if (good) {
        const to = s.studios[1]?.id ?? (first === 'tidy' ? 'copy' : 'reel');
        await island.crossSell(first, to);
      } else {
        for (const x of s.studios) if (!island.camps[x.id].joined) await island.join(x.id, { quick: true, by: 'scout' });
      }
      paintStats();
      await tree();
      return;
    }
  }
}

async function finish() {
  $('card').hidden = true;
  setChapter('epilogue');
  const s = game.state;
  const before = s.memory;
  epilogue(s);
  paintStats();
  if (s.memory !== before) await scene(island.setTree(s.memory));
  const end = ending(s);
  // evening falls the way the run went
  stage.mood?.(end, { pace: 1.1 });
  await scene(island.finale(end === 'collective'));
  await scene(island.wait(1.4));
  game.ended = true;
  stage.attract = true;
  showEnd(end);
}

function showEnd(key) {
  const s = game.state;
  const m = metrics(s);
  const e = ENDINGS[key];
  audio.play(key === 'collective' ? 'win' : 'lose');
  $('end-title').textContent = e.title;
  $('end-title').classList.toggle('warn', key !== 'collective');
  $('end-line').textContent = e.line;
  const n = s.studios.length;
  const parts = [`I bought ${n} studio${n === 1 ? '' : 's'} at about ${RULES.buyMultiple}x revenue.`];
  if (n === 1) parts.push(m.os >= 0.8 ? 'I ran it on the OS.' : 'It never really ran on the OS.');
  else parts.push(m.os >= 0.8 ? 'I ran them on one OS.' : 'Only some of them run on the OS.');
  parts.push(s.front >= 0.5 ? 'Brands now buy from one front.' : 'Each studio still sells on its own.');
  parts.push(`The same ${money(m.arr)} of revenue is priced at ${m.multiple.toFixed(1)}x.`);
  $('end-quote').textContent = `“${parts.join(' ')}”`;
  const coins = (v, max) => Array.from({ length: 12 }, (_, i) => {
    const h = Math.max(4, Math.min(70, (v / max) * 70 * (0.85 + 0.15 * Math.sin(i * 1.7))));
    return `<i style="height:${h}px;animation-delay:${i * 40}ms"></i>`;
  }).join('');
  const max = Math.max(m.value, m.familyValue);
  $('piles').innerHTML = `
    <div class="pile"><small>As a family of businesses</small><div class="coins">${coins(m.familyValue, max)}</div><b>${money(m.familyValue)}</b><span>${money(m.arr)} revenue × ${RULES.agencyMultiple}x</span></div>
    <div class="pile ours"><small>As you ran it</small><div class="coins">${coins(m.value, max)}</div><b>${money(m.value)}</b><span>${money(m.arr)} revenue × ${m.multiple.toFixed(1)}x · ${Math.round(m.margin * 100)}% margin</span></div>`;
  const bad = s.notes.filter((x) => !x.good);
  const list = (bad.length ? bad : s.notes.filter((x) => x.good)).slice(0, 4);
  $('notes').innerHTML = `<small class="kicker">${bad.length ? 'What went wrong' : 'What went right'}</small>` + list.map((x) => `<p class="${x.good ? 'good' : 'bad'}">${x.text}</p>`).join('');
  $('end').hidden = false;
  // the two prices count up, so the gap lands
  for (const b of $('piles').querySelectorAll('b')) {
    const to = parseFloat(b.textContent.slice(1));
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / 1100);
      b.textContent = money(to * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

// ---------- buttons ----------
$('btn-start').onclick = start;
$('btn-again').onclick = start;
$('btn-next').onclick = () => {
  if (game.busy) return;
  audio.play('click');
  $('card').classList.remove('watching');
  if (game.index + 1 < DECISION_COPY.length) showDecision(game.index + 1);
  else finish();
};
for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => (audio.play('click'), ($(b.dataset.open).hidden = false));
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => (audio.play('click'), (b.closest('.overlay').hidden = true));
const paintSound = () => $('btn-sound').classList.toggle('off', !audio.settings.sfx);
$('btn-sound').onclick = () => {
  audio.toggle('sfx');
  if (audio.settings.music !== audio.settings.sfx) audio.toggle('music');
  paintSound();
};
paintSound();


// ---------- keyboard: 1 / 2 to choose, Enter to go on ----------
addEventListener('keydown', (e) => {
  if (!load.done || e.metaKey || e.ctrlKey || e.altKey) return;
  const open = (id) => !$(id).hidden;
  if (e.key === 'Escape' && open('numbers')) return ($('numbers').hidden = true);
  if (open('numbers')) return;
  if ((open('intro') || open('end')) && e.key === 'Enter') {
    e.preventDefault();
    return start();
  }
  if (!$('card').hidden && !$('options').hidden && !game.busy) {
    const b = [...$('options').children];
    const i = { 1: 0, 2: 1, ArrowLeft: 0, ArrowRight: 1, ArrowUp: 0, ArrowDown: 1 }[e.key];
    if (i !== undefined && b[i]) {
      e.preventDefault();
      b[i].click();
    }
    return;
  }
  if (!$('result').hidden && !game.busy && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) {
    e.preventDefault();
    $('btn-next').click();
  }
});

try {
  stage = await boot();
  island = stage.island;
  buildTags();
  paintStats();
  load.finish();
} catch (err) {
  console.error(err);
  load.fail(err);
}
if (import.meta.env.DEV) Object.assign(window, { stage, island, game, start, choose, finish, switchTo2D });
