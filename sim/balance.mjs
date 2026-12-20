// Plays named strategies through the pitch run and checks each gets the ending it should.
// This is the game's honesty test: the good operator must win, and each classic mistake must cost.
import { run } from '../src/game/sim.js';

const ALL_GOOD = [true, true, true, true, true, true, true, true];
const flip = (...idx) => ALL_GOOD.map((g, i) => (idx.includes(i) ? !g : g));

const POLICIES = [
  ['good operator', ALL_GOOD, 'collective', (m) => m.multiple >= 15],
  ['cost-cutter', flip(5), 'collective', (m, best) => m.value < best.value * 0.75],
  ['buy-everything', flip(7), 'family', (m, best) => m.arr > best.arr && m.value < best.value],
  ['debt-first', flip(3), 'covenant', (m, best) => m.value < best.value * 0.7],
  ['size over filters', flip(1), 'family', (m, best) => m.value < best.value * 0.5],
  ['cash-out and mandate', flip(2, 4), 'empty', () => true],
  ['every mistake', ALL_GOOD.map(() => false), 'empty', (m) => m.multiple < 4],
];

const best = run(ALL_GOOD).metrics;
let failed = 0;
const fmt = (m) => `ARR $${m.arr.toFixed(1)}M · margin ${(m.margin * 100).toFixed(0)}% · ${m.multiple.toFixed(1)}x · $${m.value.toFixed(0)}M`;
for (const [name, choices, want, check] of POLICIES) {
  const r = run(choices);
  const ok = r.ending === want && check(r.metrics, best);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(22)} ${r.ending.padEnd(10)} ${fmt(r.metrics)}${r.state.cash < 0 ? ' · CASH NEGATIVE' : ''}`);
  if (r.state.cash < 0) failed++;
}

// every one of the 256 runs must end with money in the bank and sane numbers
for (let n = 0; n < 256; n++) {
  const r = run(ALL_GOOD.map((_, i) => !!(n & (1 << i))));
  const m = r.metrics;
  if (r.state.cash < 0 || !(m.multiple >= 1.3 && m.multiple <= 21) || m.margin > 0.8) {
    failed++;
    console.log(`FAIL run ${n.toString(2).padStart(8, '0')}: cash ${r.state.cash.toFixed(2)}, ${fmt(m)}`);
  }
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
