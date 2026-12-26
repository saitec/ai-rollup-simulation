// Plays a whole game by pressing its real buttons, and checks it reaches the right ending. With a video path it
// also films it, frame by frame, so even a computer with no GPU gets a smooth 25 fps film.
// Start `pnpm dev --port 5193` first. Needs Playwright (NODE_PATH pointing at a global install is fine), and
// ffmpeg for filming (set FFMPEG=/path/to/ffmpeg if it isn't on the PATH).
// usage: node tools/film.mjs check <good|bad|01011111> [width] [height] [hash]
//        node tools/film.mjs out.mp4 <good|bad|01011111> [width] [height] [hash]
// A game is a couple of thousand frames, at about a second each without a GPU. FROM and TO (in seconds) film just a
// slice: every run plays out the same, so slices made side by side join up with ffmpeg's concat.
// The digits are the eight calls, 1 for the right one. SHOTS=dir saves a picture of every call and the ending
// (SCALE=2 for sharper ones).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { run } from '../src/game/sim.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [out = 'check', how = 'good', w = '1280', h = '800', hash = '#high'] = process.argv.slice(2);
const calls = (how === 'good' ? '11111111' : how === 'bad' ? '00000000' : how).split('').map((c) => c === '1');
const want = run(calls);
const film = out !== 'check';
const FPS = film ? 25 : 12;
const URL_ = process.env.URL ?? 'http://127.0.0.1:5193/';
const shots = process.env.SHOTS;
const FROM = Math.round((process.env.FROM ?? 0) * FPS), TO = Math.round((process.env.TO ?? 1e6) * FPS);
if (shots) mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.SCALE ?? 1) });
let errors = 0;
page.on('console', (m) => {
  if (!['error', 'warning'].includes(m.type()) || /GL Driver|GPU stall|No available adapters|WebGPU is not available|AudioContext/.test(m.text())) return;
  errors++;
  console.log('page:', m.text().slice(0, 400));
});
page.on('pageerror', (e) => (errors++, console.log('pageerror', e.message)));
await page.addInitScript(readFileSync(new URL('./clock.js', import.meta.url), 'utf8'));
// the same dice every time, so a film can be made again
await page.addInitScript(() => { let s = 20; Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; });
await page.goto(URL_ + hash);
await page.waitForFunction(() => document.querySelector('#loading.done'), null, { timeout: 90000 });
await page.evaluate(() => { clock.hold(); document.querySelector('#loading').remove(); });

const ff = film && spawn(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', FPS, '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const cdp = await page.context().newCDPSession(page);
let frames = 0;
class Cut extends Error {}
async function go(seconds, look = film) {
  const n = Math.round(seconds * FPS);
  if (film && frames >= TO) throw new Cut();
  if (!look || (film && frames + n <= FROM)) {
    await page.evaluate(async ([n, ms]) => {
      if (window.stage?.debug) stage.debug.blind = true;
      for (let i = 0; i < n; i++) await clock.tick(ms);
    }, [n, 1000 / FPS]);
    frames += n;
    return;
  }
  for (let i = 0; i < n; i++, frames++) {
    await page.evaluate((ms) => { if (window.stage?.debug) stage.debug.blind = false; return clock.tick(ms); }, 1000 / FPS);
    if (!film || frames < FROM || frames >= TO) continue;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
    if (!ff.stdin.write(Buffer.from(data, 'base64'))) await once(ff.stdin, 'drain');
  }
}
const see = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.hidden && !e.closest('[hidden]'); }, sel);
async function until(sel, limit = 45) {
  for (let t = 0; t < limit; t += 0.4) {
    if (await see(sel)) return;
    await go(0.4);
  }
  throw new Error(`${sel} never appeared`);
}
async function shot(name) {
  if (!shots) return;
  if (!film) await go(0.1, true);
  await page.screenshot({ path: `${shots}/${name}.png` });
}
const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);

const began = Date.now();
try {
  await go(3.4);
  await shot('0-intro');
  await press('#btn-start');
  for (const [i, good] of calls.entries()) {
    const from = frames;
    await until('#options');
    await go(2.6);
    await press(`#options button[data-good="${good}"]`);
    await go(1.6);
    await shot(`${i + 1}-play`);
    await until('#result');
    await go(1.0);
    await shot(`${i + 1}-result`);
    await go(2.4);
    console.log(`call ${i + 1} ${good ? 'right' : 'wrong'}: ${((frames - from) / FPS).toFixed(1)}s of game, ${((Date.now() - began) / 1000).toFixed(0)}s so far`);
    await press('#btn-next');
  }
  await until('#end');
  await go(5);
  await shot('9-end');
} catch (err) {
  if (!(err instanceof Cut)) throw err;
  ff.stdin.end();
  await once(ff, 'close');
  await browser.close();
  console.log(`filmed ${FROM / FPS}s to ${TO / FPS}s`);
  process.exit(errors ? 1 : 0);
}
const title = await page.evaluate(() => document.querySelector('#end-title').textContent);
const numbers = await page.evaluate(() => document.querySelector('#piles').innerText.replace(/\s+/g, ' '));
const kind = await page.evaluate(() => document.querySelector('#backend').textContent);
if (ff) {
  ff.stdin.end();
  await once(ff, 'close');
}
await browser.close();
const { ENDINGS } = await import('../src/game/content.js');
const ok = title === ENDINGS[want.ending].title && numbers.includes(`$${want.metrics.value.toFixed(1)}M`) && !errors;
console.log(`${ok ? 'ok  ' : 'FAIL'} ${how} on ${kind}: "${title}" · ${numbers} · ${(frames / FPS).toFixed(0)}s of game · ${errors} errors`);
process.exit(ok ? 0 : 1);
