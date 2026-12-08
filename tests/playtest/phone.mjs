import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve('.');
const out = resolve('out/playtest/phone'); mkdirSync(out, { recursive: true });
function findPw() { for (const r of [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))]) { const p = join(r, 'node_modules', 'playwright-core'); if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core'); } throw new Error('no pw'); }
const { chromium } = findPw();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.opus': 'audio/ogg', '.ogg': 'audio/ogg' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const f = join(dir, path);
  if (!existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
// Software capture can come back blank: try launch modes until a frame has content.
const extra = JSON.parse(process.env.CHROME_EXTRA_ARGS || '[]');
const base = ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...extra];
const wg = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'];
const modes = [[...wg, '--use-angle=swiftshader', '--disable-vulkan-surface'], ['--use-angle=swiftshader', '--disable-features=WebGPU'], [...wg, '--use-angle=vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface'], [...wg, '--use-angle=swiftshader', '--use-vulkan=swiftshader']];
let browser, page;
modes.unshift(modes.splice(1, 1)[0]);
for (const [m, args] of modes.entries()) {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: [...base, ...args] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(url);
  await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const size = (await page.screenshot()).length;
  console.log('mode', m, await page.evaluate(() => document.documentElement.dataset.starhermit), size);
  if (size > 40000 || m === modes.length - 1) break;
  await browser.close();
}
const close = () => browser.close();
let n = 0;
const shot = async (t = '') => { await page.screenshot({ path: join(out, String(++n).padStart(2, '0') + '.png') }); console.log('shot', n, t); };
const tap = async (x, y, t) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(600); console.log('tap', x, y, t ?? ''); };
const btn = { serve: [78, 747], tidy: [194, 747], hint: [311, 747] };
const req = createRequire(join(dir, 'package.json'));
const rules = req('./js/rules.js'), content = req('./js/content.js');
const at = (st, x, y) => { const { cols: c, rows: r } = st.cfg.board; const big = st.companions.length > 2; const p = Math.min(362.5 / c, (big ? 262 : 342) / r); return [Math.round(195 + (x - (c - 1) / 2) * p), Math.round((big ? 243 : 281) + (y - (r - 1) / 2) * p)]; };
const D = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];
function pathTo(s, f, x, y) { const q = [{ x: f.x, y: f.y, path: [] }], seen = new Set([f.x + ',' + f.y]); for (let i = 0; i < q.length; i++) { const a = q[i]; if (a.x === x && a.y === y) return a.path; for (const [d, dx, dy] of D) { const nx = a.x + dx, ny = a.y + dy; if (seen.has(nx + ',' + ny) || s.grid[ny]?.[nx] === undefined || s.grid[ny][nx] === '#' || s.companions.some((c) => c.x === nx && c.y === ny)) continue; seen.add(nx + ',' + ny); q.push({ x: nx, y: ny, path: [...a.path, d] }); } } return null; }
await shot('title'); await tap(146, 505, 'Play'); await page.waitForTimeout(1500);
let st;
const apply = (a) => { st = rules.applyCommand(st, a).state; };
for (let d = 0; d < 8; d++) {
  st = rules.createGame(content.JOURNEY[d]);
  await shot('day ' + (d + 1) + ' start');
  let n2 = 0;
  while (!st.terminal && n2++ < 60) {
    let best = null;
    for (const c of st.companions) {
      if (!c.wish) continue;
      for (const s of st.stations) {
        if (s.activity !== c.wish.activity) continue;
        const path = pathTo(st, c, s.x, s.y); if (!path) continue;
        const cost = path.length + (s.messy ? 1 : 0), score = cost + c.wish.patience * 0.4;
        if (cost < c.wish.patience && (!best || score < best.score)) best = { c, s, path, score };
      }
    }
    const before = st.tick;
    if (best) {
      const { c, s, path } = best;
      await tap(...at(st, c.x, c.y), 'select ' + c.id);
      await tap(...at(st, s.x, s.y), 'goto ' + s.activity + (s.messy ? ' messy' : ''));
      await page.waitForTimeout(path.length * 350);
      const adj = Math.abs(c.x - s.x) + Math.abs(c.y - s.y) <= 1;
      if (s.messy && adj) apply({ type: 'tidy', companion: c.id, x: s.x, y: s.y });
      else if (!path.length) apply({ type: 'serve', companion: c.id });
      else {
        for (const dir of path) if (!st.terminal) apply({ type: 'move', companion: c.id, dir });
        const f = st.companions.find((q) => q.id === c.id);
        if (!st.terminal && f.wish && !s.messy && f.wish.activity === s.activity) apply({ type: 'serve', companion: c.id });
      }
    }
    if (!best || st.tick === before) {
      const a = rules.hint(st).action, c = st.companions.find((q) => q.id === a.companion);
      await tap(...at(st, c.x, c.y), 'select ' + c.id);
      if (a.type === 'move') { const v = D.find((q) => q[0] === a.dir); await tap(...at(st, c.x + v[1], c.y + v[2]), 'step'); }
      else if (a.type === 'tidy') await tap(...btn.tidy); else await tap(...btn.serve);
      apply(a);
    }
    if (n2 % 4 === 0) await shot('day ' + (d + 1) + ' action ' + n2 + ' model served ' + st.served + ' tick ' + st.tick);
  }
  await page.waitForTimeout(2500); await shot('day ' + (d + 1) + ' result ' + JSON.stringify(st.terminal) + ' miss ' + st.misses);
  if (!st.terminal?.won) break;
  await tap(131, 704, 'Next day tall'); await tap(131, 665, 'Next day'); await page.waitForTimeout(2000);
}
// lose on purpose: a fresh load, then pace with the arrows
await page.reload(); await page.waitForTimeout(8000); await shot('title again'); await tap(146, 505, 'Play'); await page.waitForTimeout(1500); await shot('resume');
for (let i = 0; i < 40; i++) { await tap(i % 2 ? 150 : 240, 696, 'arrow'); if (i % 10 === 9) await shot('pacing ' + (i + 1)); }
await close(); server.close();
