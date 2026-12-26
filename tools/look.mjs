// Pictures of any moment in the 3D game, without a GPU. Start `pnpm dev --port 5193` first.
// usage: node tools/look.mjs <out-dir> <scene,...|all> [width] [height] [hash]
// Needs Playwright (npx playwright, or NODE_PATH pointing at a global install).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [out = 'shots', want = 'all', w = '1280', h = '800', hash = '#high'] = process.argv.slice(2);
const HUD = "document.querySelector('#card').hidden = true;";
// [setup, seconds to run before each picture...]
const SCENES = {
  arrive: ['', 0.4, 1.2],
  start: ['start()', 5],
  clean: [`start();${HUD}`, 6],
  q1: [`start();${HUD}stage.mood('q1',{instant:true})`, 6],
  q3: [`start();${HUD}stage.mood('q3',{instant:true})`, 6],
  q4: [`start();${HUD}stage.mood('q4',{instant:true})`, 6],
  deal: [`start();${HUD}island.join('tidy').then(()=>island.join('copy',{quick:true,by:'scout'}))`, 2.6, 1.4, 2.0, 3.5],
  walkout: [`start();${HUD}island.join('loud',{founderLeaves:true})`, 2.4, 2, 2],
  os: [`start();${HUD}island.join('tidy',{quick:true}).then(()=>island.engineer('tidy'))`, 8, 1.2, 1.2],
  brand: [`start();${HUD}island.join('tidy',{quick:true}).then(()=>island.brandArrives('tidy'))`, 9, 1.4],
  centre: [`start();${HUD}island.join('tidy',{quick:true}).then(()=>island.join('copy',{quick:true,by:'scout'})).then(()=>island.brandArrives('tidy')).then(()=>island.toCentre(true)).then(()=>island.setTree(4))`, 17, 2, 3],
  tree: [`start();${HUD}island.setTree(3).then(()=>island.setTree(5))`, 1, 5],
  lender: [`start();${HUD}island.lenderArrives().then(()=>island.covenantTrips())`, 3, 2.5],
  collective: [`start();${HUD}for(const i of ['tidy','copy','reel'])island.join(i,{quick:true});island.setTree(5).then(()=>(stage.mood('collective',{instant:true}),island.finale(true)))`, 9, 2],
  covenant: [`start();${HUD}stage.mood('covenant',{instant:true});island.finale(false)`, 6],
  family: [`start();${HUD}for(const i of ['tidy','copy'])island.join(i,{quick:true});island.setTree(4).then(()=>(stage.mood('family',{instant:true}),island.finale(true)))`, 9],
  empty: [`start();${HUD}stage.mood('empty',{instant:true});island.finale(false)`, 6],
  under: [`start();${HUD}stage.debug.VIEW.pitch=0.02;stage.debug.VIEW.yaw=1.1;stage.debug.VIEW.zoom=1.1`, 6],
  pond: [`start();${HUD}stage.debug.director.focus({x:6.2,y:0,z:-.45,isVector3:true},{x:0,y:0,z:1})`, 6],
  camp: [`start();${HUD}stage.debug.director.focus(island.camps.reel.at,{x:1,y:0,z:0})`, 5],
};
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GL Driver|GPU stall|No available adapters|WebGPU is not available/.test(m.text()) && console.log('page:', m.text().slice(0, 600)));
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.addInitScript(readFileSync(new URL('./clock.js', import.meta.url), 'utf8'));
await page.goto(`http://127.0.0.1:5193/${hash}`);
await page.waitForFunction(() => document.querySelector('#loading.done'), null, { timeout: 90000 });
await page.evaluate(() => clock.hold());
for (const name of want === 'all' ? Object.keys(SCENES) : want.split(',')) {
  const [setup, ...times] = SCENES[name];
  await page.evaluate((code) => {
    document.querySelector('#loading')?.remove();
    document.querySelector('#intro').hidden = /start\(\)/.test(code) || document.querySelector('#intro').hidden;
    stage.debug.VIEW.pitch = 0.78; stage.debug.VIEW.zoom = 1; stage.debug.director.release();
    if (/start\(\)/.test(code)) stage.debug.skipArrival();
    (0, eval)(code);
  }, setup.replace(/\blet |\bconst /g, ''));
  for (const [i, s] of times.entries()) {
    await page.evaluate(async (s) => {
      stage.debug.blind = true;
      for (let n = Math.round(s * 20) - 2; n > 0; n--) await clock.tick(50);
      stage.debug.blind = false;
      await clock.tick(50);
      await clock.tick(50);
    }, s);
    await page.screenshot({ path: `${out}/${name}${times.length > 1 ? i + 1 : ''}.png` });
  }
}
await browser.close();
