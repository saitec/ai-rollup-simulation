// Opens the built site the way a visitor would and fails with one plain sentence if something is wrong.
// Run `pnpm build` first, then `pnpm check`. The site is served under /ai-rollup-simulation/, as GitHub Pages does.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const BASE = '/ai-rollup-simulation/';
const CLOCK = readFileSync(new URL('./clock.js', import.meta.url), 'utf8');
const MB = 1024 * 1024;
const HEAVIEST = 12 * MB; // the videos; everything else is far below
const FIRST_LOAD = { '3D': 7.5 * MB, 'Light version': 8 * MB }; // what a visitor downloads before the game is ready, uncompressed
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };
const SOFT_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const NO_GL = ['--disable-gpu', '--disable-software-rasterizer', '--disable-webgl', '--disable-3d-apis'];

const must = (ok, why) => { if (!ok) throw new Error(why); };
const mb = (n) => `${(n / MB).toFixed(1)} MB`;
let failed = 0;
async function check(name, f) {
  try {
    const note = await f();
    console.log(`ok    ${name}${note ? `  (${note})` : ''}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}: ${e.message.split('\n')[0]}`);
  }
}

must(existsSync(DIST), 'there is no dist/ folder: run pnpm build first');
const server = createServer((q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0]);
  let f = join(DIST, path.slice(BASE.length));
  if (path.endsWith('/')) f = join(f, 'index.html');
  if (!path.startsWith(BASE) || !f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}${BASE}`;

async function visit(args, opts, path, look) {
  const browser = await chromium.launch({ args });
  try {
    const page = await browser.newPage(opts);
    const trouble = [];
    const sizes = [];
    page.on('pageerror', (e) => trouble.push(e.message));
    page.on('request', (q) => !/^(data|blob):/.test(q.url()) && !q.url().startsWith(url) && trouble.push(`asks another site for ${q.url()}`));
    page.on('response', (r) => {
      if (r.status() > 399 && !r.url().endsWith('favicon.ico')) trouble.push(`missing ${r.url().replace(url, '')}`);
      sizes.push(r.body().then((b) => b.length, () => 0));
    });
    await page.addInitScript(CLOCK);
    await page.goto(url + path);
    const note = await look(page, async () => (await Promise.all(sizes)).reduce((a, b) => a + b, 0));
    must(!trouble.length, [...new Set(trouble)].join('; '));
    return note;
  } finally {
    await browser.close();
  }
}
const ready = (page) => page.waitForFunction(() => document.querySelector('#loading.done'), null, { timeout: 90000 });
const kind = (page) => page.evaluate(() => document.querySelector('#backend').textContent);
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

await check('files', () => {
  const files = readdirSync(DIST, { recursive: true }).filter((f) => statSync(join(DIST, f)).isFile());
  const fat = files.filter((f) => statSync(join(DIST, f)).size > HEAVIEST);
  must(!fat.length, `too heavy: ${fat}`);
  const banned = files.filter((f) => /\.(glb|wasm)$/.test(f));
  must(!banned.length, `Claude's public share refuses these files: ${banned}`);
  return `${files.length} files`;
});

// on its own first: drawing 3D without a graphics card takes every core there is
await check('3D starts', () => visit(SOFT_GL, { viewport: { width: 1000, height: 640 } }, '#lite', async (page, bytes) => {
    await ready(page);
    const k = await kind(page);
    must(k === 'WebGL2' || k === 'WebGPU', `3D did not start, it fell back to "${k}"`);
    const size = await bytes();
    must(size < FIRST_LOAD['3D'], `the first load grew to ${mb(size)}, over the ${mb(FIRST_LOAD['3D'])} limit`);
    // stop the clock and wind it by hand, so a slow computer isn't drawing while the picture is taken
    await page.evaluate(async () => {
      clock.hold();
      document.querySelector('#loading').remove();
      document.querySelector('#intro').hidden = true;
      for (let i = 0; i < 3; i++) await clock.tick(1000);
    });
    // the picture has to be an island, not one flat colour
    const colours = await page.evaluate(async (b64) => {
      const im = new Image();
      im.src = `data:image/png;base64,${b64}`;
      await im.decode();
      const c = Object.assign(document.createElement('canvas'), { width: 64, height: 40 }), x = c.getContext('2d');
      x.drawImage(im, 0, 0, 64, 40);
      const d = x.getImageData(0, 0, 64, 40).data, seen = new Set();
      for (let i = 0; i < d.length; i += 4) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`);
      return seen.size;
    }, (await page.screenshot({ timeout: 60000 })).toString('base64'));
    must(colours > 60, `the 3D view looks blank (${colours} colours)`);
    return `${k}, ${mb(size)}`;
}));
await Promise.all([
  check('no 3D on this computer', () => visit(NO_GL, { viewport: { width: 1280, height: 800 } }, '', async (page, bytes) => {
    await ready(page);
    const k = await kind(page);
    must(k === 'Light version', `expected the light version, got "${k}"`);
    const size = await bytes();
    must(size < FIRST_LOAD[k], `the first load grew to ${mb(size)}, over the ${mb(FIRST_LOAD[k])} limit`);
    return mb(size);
  })),
  ...[360, 1440].map((width) => check(`explainer at ${width}`, () => visit([], { viewport: { width, height: 800 } }, 'explainer/', async (page) => {
    await page.waitForTimeout(1000);
    must((await sideways(page)) <= 0, 'scrolls sideways');
    const dead = await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].filter((a) => a.hash && !document.getElementById(a.hash.slice(1))).map((a) => a.hash));
    must(!dead.length, `dead links: ${dead}`);
  }))),
  check('phone, less motion', () => visit([], { viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' }, '#flat', async (page) => {
    await ready(page);
    must((await sideways(page)) <= 0, 'scrolls sideways');
    await page.click('#btn-start');
    await page.waitForSelector('#options button');
    const low = await page.evaluate(() => document.querySelector('#options').getBoundingClientRect().bottom - innerHeight);
    must(low <= 0, `the choices hang ${Math.round(low)} px off the bottom of the screen`);
  })),
  // the one thing this site exists to do
  ...[['good', 800, 500], ['bad', 360, 640]].map(([how, w, h]) => check(`a whole ${how} game`, async () => {
    const p = spawn(process.execPath, [join(ROOT, 'tools/film.mjs'), 'check', how, w, h, '#flat'], { env: { ...process.env, URL: url } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    const code = await new Promise((r) => p.on('close', r));
    const last = out.trim().split('\n').pop();
    must(code === 0, last);
    return last.match(/"(.+)"/)?.[1];
  })),
]);

server.close();
console.log(failed ? `\n${failed} failed` : '\nall good');
process.exit(failed ? 1 : 0);
