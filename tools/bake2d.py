# Bakes the light version's art from the real 3D island into public/flat/ (backdrop + sprite sheets + flat.json).
# Needs the dev server (pnpm dev) and Playwright's Chromium; 3D runs on SwiftShader so no GPU is needed.
# (set CHROME=/path/to/chrome to use a browser you already have)
# usage: uv run --with playwright --with pillow python tools/bake2d.py [http://localhost:5193] [only-key ...]
import asyncio, base64, io, json, os, sys, time
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'flat'
URL = (sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].startswith('http') else 'http://localhost:5193').rstrip('/')
JOBS = int(os.environ.get('JOBS', 3))  # browser pages baking at once
ONLY = [a for a in sys.argv[1:] if not a.startswith('http')]
PPU = 150          # sprite px per world unit
BACK_PPU = 165     # backdrop px per world unit
BACKDROP = [-8.3, 8.3, 6.0, 5.7]
PIECES = ['pw', 'pb', 'bw', 'kw', 'kb', 'qw', 'qb', 'nw', 'rw', 'rb']
# name, height, cell [left, right, up, down], headings
PROPS = [
    ('tent_light', 1.15, [-1.0, 1.0, 1.35, 0.6], 8),
    ('tent_dark', 1.15, [-1.0, 1.0, 1.35, 0.6], 8),
    ('tree', 2.0, [-1.2, 1.2, 2.25, 0.7], 4),
    ('rock', 0.4, [-0.4, 0.4, 0.5, 0.3], 4),
    ('mushrooms', 0.45, [-0.45, 0.45, 0.55, 0.3], 4),
]


def save(data_url, name, quality=88):
    raw = base64.b64decode(data_url.split(',', 1)[1])
    im = Image.open(io.BytesIO(raw)).convert('RGBA')
    im.save(OUT / name, 'WEBP', quality=quality, method=6, alpha_quality=90)
    return im.size


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    man_path = OUT / 'flat.json'
    man = json.loads(man_path.read_text()) if man_path.exists() else {'sprites': {}}
    man['ppu'] = PPU
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        want = lambda k: not ONLY or k in ONLY
        # biggest jobs first, shared out between a few pages
        todo = [k for k in ['backdrop', *PIECES, *[n for n, *_ in PROPS]] if want(k)]
        props = {n: rest for n, *rest in PROPS}

        async def worker():
            pg = await b.new_page(viewport={'width': 800, 'height': 600})
            pg.on('console', lambda m: m.type in ('error', 'warning') and 'GL_INVALID' not in m.text and 'GL Driver' not in m.text and print('  page:', m.text[:200]))
            pg.set_default_timeout(0)
            await pg.goto(f'{URL}/tools/bake2d.html')
            await pg.wait_for_function('document.title === "ready"', timeout=300000)
            while todo:
                key = todo.pop(0)
                t = time.time()
                if key == 'backdrop':
                    url = await pg.evaluate('([p, f]) => bakeBackdrop(p, f)', [BACK_PPU, BACKDROP])
                    size = save(url, 'backdrop.webp', 86)
                    man['backdrop'] = {'file': 'backdrop.webp', 'ppu': BACK_PPU, 'frame': BACKDROP, 'size': size}
                else:
                    if key in props:
                        h, cell, yaws = props[key]
                        r = await pg.evaluate('([n, h, p, c, y]) => bakeProp(n, h, p, c, y)', [key, h, PPU, cell, yaws])
                    else:
                        r = await pg.evaluate('([t, c, p]) => bakePiece(t, c, p)', [key[0], key[1], PPU])
                    size = save(r.pop('png'), f'{key}.webp')
                    man['sprites'][key] = {'file': f'{key}.webp', **r}
                print(f'{key} {size} {time.time() - t:.0f}s', flush=True)

        await asyncio.gather(*[worker() for _ in range(min(JOBS, len(todo)))])
        await b.close()
    order = [*PIECES, *[n for n, *_ in PROPS]]
    man['sprites'] = {k: man['sprites'][k] for k in order if k in man['sprites']}
    man_path.write_text(json.dumps(man, indent=1))


asyncio.run(main())
