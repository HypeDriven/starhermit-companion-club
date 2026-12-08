// Casual 2-minute phone player: taps only. node tests/playtest/casual.mjs [GAME_DIR]
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve(process.argv[2] ?? '.');
const out = resolve(dir, 'out/playtest/casual'); mkdirSync(out, { recursive: true });
function findPW() { for (const r of [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))]) { const p = join(r, 'node_modules', 'playwright-core'); if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core'); } throw new Error('no playwright-core'); }
const { chromium } = findPW();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.ttf': 'font/ttf', '.webp': 'image/webp' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules', 'out'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const f = join(dir, path);
  if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const sizes = [];
// Software capture can come back blank, so try launch modes until a frame has content.
const base = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...JSON.parse(process.env.CHROME_EXTRA_ARGS || '[]')];
const gpuArgs = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'];
const modes = [[...gpuArgs, '--use-angle=swiftshader'], [...gpuArgs, '--use-angle=swiftshader', '--disable-vulkan-surface'], ['--use-angle=swiftshader', '--disable-features=WebGPU']];
let browser, page;
for (const [m, args] of modes.entries()) {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: [...base, ...args] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  page = await ctx.newPage();
  page.on('console', (x) => { if (['error', 'warning'].includes(x.type())) console.log('console', x.text().slice(0, 200)); });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const size = (await page.screenshot()).length;
  console.log('mode', m, 'state', await page.evaluate(() => document.documentElement.dataset.starhermit), 'bytes', size);
  if (size > 40000 || m === modes.length - 1) break;
  await browser.close();
}
let n = 0;
const shot = async () => { await page.screenshot({ path: join(out, String(n++).padStart(2, '0') + '.png') }); };
const tap = async (x, y, w = 1500) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(w); };
await shot();
await tap(146, 505, 3000); await shot();   // Play
// Day 1: tap the stations themselves, the way the hint line says to.
const at = (c, r) => [67 + 85 * c, 154 + 85 * r];
const card = { pip: [107, 572], momo: [283, 572] };
await tap(...at(1, 3), 2500); await shot();                 // Pip -> Paint
await tap(...card.momo, 600); await tap(...at(3, 3), 2500); await shot();   // Momo -> Snack
await tap(...card.pip, 600); await tap(...at(1, 3), 2500); await shot();    // tidy Paint
await tap(...at(3, 3), 2500); await shot();
await tap(...card.momo, 600); await tap(...at(3, 3), 2500); await shot();
await tap(...at(1, 3), 2500); await shot();
await tap(311, 747); await shot();                          // Hint
// Then follow whatever a player would: alternate friends and stations until the day ends.
for (const [who, c] of [['pip', 3], ['momo', 1], ['pip', 1], ['momo', 3], ['pip', 3], ['momo', 1]]) { await tap(...card[who], 500); await tap(...at(c, 3), 2200); await shot(); }
await page.keyboard.press('Enter', { delay: 150 }); await page.waitForTimeout(3000); await shot();   // primary button
// Day 2, impatient.
for (const [c, r] of [[1, 3], [3, 3], [0, 0], [3, 0]]) { await tap(...at(c, r), 2500); await shot(); }
await tap(311, 747); await shot();
console.log('shots', n);
await browser.close(); server.close();
