// Desktop playtest: real keyboard/mouse only. Shots to out/playtest/desktop/NN.png
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve('.');
const out = join(dir, 'out/playtest/desktop'); mkdirSync(out, { recursive: true });
const roots = [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))];
let chromium;
for (const r of roots) { const p = join(r, 'node_modules', 'playwright-core'); if (existsSync(p)) { chromium = createRequire(join(r, 'package.json'))('playwright-core').chromium; break; } }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || (['tests', 'tools', 'node_modules'].includes(parts[0]) || (parts[0] === 'out' && !path.startsWith('out/new-')))) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
// WebGL 2 on SwiftShader: WebGPU/GPU captures come back blank on the cluster.
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--disable-features=WebGPU', ...JSON.parse(process.env.CHROME_EXTRA_ARGS || '[]')] });
const close = () => browser.close();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(m.text()); });
page.on('pageerror', (e) => logs.push('pageerror ' + e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(3000);
let n = 0;
const shot = async (tag = '') => { await page.screenshot({ path: join(out, String(++n).padStart(2, '0') + '.png') }); console.log('shot', n, tag); };
await shot('title');
const load = createRequire(join(dir, 'x.js')); const R = load('./js/rules.js'), C = load('./js/content.js');
const T = (c) => Math.round(c.goal * (c.board.cols + c.board.rows) * 0.4);
// Beam planner; tidy only the station the T key would pick.
const near = (s, c) => { const d = (q) => Math.abs(q.x - c.x) + Math.abs(q.y - c.y); return s.stations.find((q) => q.messy && d(q) === 0) ?? s.stations.find((q) => q.messy && d(q) === 1); };
function acts(s) { const a = R.legalActions(s).filter((x) => { if (x.type !== 'tidy') return true; const m = near(s, s.companions.find((c) => c.id === x.companion)); return m.x === x.x && m.y === x.y; }); const sv = a.filter((x) => x.type === 'serve'); return sv.length ? [sv[0]] : a; }
function val(s) { let v = s.fulfilled * 1000 - s.misses * 3000 - s.tick * 5; for (const c of s.companions) { if (!c.wish) continue; let d = 99; for (const st of s.stations) if (st.activity === c.wish.activity) d = Math.min(d, Math.abs(st.x - c.x) + Math.abs(st.y - c.y) + (st.messy ? 1 : 0)); v -= d * 40 + (d >= c.wish.patience ? 800 : 0); } return v + s.score.total / 10; }
function beam(cfg, W) { let f = [{ s: R.createGame(cfg), p: [] }], best = null; for (let t = 0; t < cfg.dayLength && f.length; t++) { const n = [], seen = new Set(); for (const x of f) for (const a of acts(x.s)) { const s = R.applyCommand(x.s, a).state; if (s.terminal) { if (s.terminal.won) { const k = (s.misses === 0) + (s.tick <= T(cfg)); if (!best || k > best.k || k === best.k && s.score.total > best.s.score.total) best = { s, p: [...x.p, a], k }; } continue; } const key = JSON.stringify([s.companions, s.stations.map((q) => q.messy), s.fulfilled, s.misses, s.rngState]); if (seen.has(key)) continue; seen.add(key); n.push({ s, p: [...x.p, a], v: val(s) }); } n.sort((a, b) => b.v - a.v); f = n.slice(0, W); if (best && t >= T(cfg)) break; } return best; }
const key = async (k, w = 250) => { await page.keyboard.down(k); await page.waitForTimeout(80); await page.keyboard.up(k); await page.waitForTimeout(w); };
const ARW = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const at = async (cfg, x, y, w = 350) => { const { cols, rows } = cfg.board, c = (693 - 9 * (rows - 1)) / rows, W = c * cols + 9 * (cols - 1); await page.mouse.click(924 - W / 2 + x * (c + 9) + c / 2, 167 + y * (c + 9) + c / 2, { delay: 90 }); await page.waitForTimeout(w); };
await page.mouse.click(664, 567, { delay: 100 }); await page.waitForTimeout(3000); await shot('day1 start');
for (let day = 0; day < 6; day++) {
  const cfg = C.JOURNEY[day], plan = beam(cfg, 200), ids = R.createGame(cfg).companions.map((c) => c.id);
  console.log('day', day + 1, plan.k + 1, 'stars', plan.p.length, 'actions', plan.s.score.total);
  let sel = 0, i = 0, st = R.createGame(cfg);
  for (const a of plan.p) {
    const f = st.companions.find((c) => c.id === a.companion);
    if (day < 3) { // mouse
      if (ids[sel] !== a.companion) { await at(cfg, f.x, f.y); sel = ids.indexOf(a.companion); }
      if (a.type === 'move') { const d = R.DIRS[a.dir]; await at(cfg, f.x + d[0], f.y + d[1]); } else if (a.type === 'tidy') await at(cfg, a.x, a.y); else await key('KeyS');
    } else {
      while (ids[sel] !== a.companion) { await key('KeyF'); sel = (sel + 1) % ids.length; }
      await key(a.type === 'move' ? ARW[a.dir] : a.type === 'serve' ? 'KeyS' : 'KeyT');
    }
    st = R.applyCommand(st, a).state;
    if (++i % (day < 2 ? 4 : 8) === 0) await shot(`day${day + 1} action ${i}`);
  }
  await page.waitForTimeout(1500); await shot(`day${day + 1} result`);
  await key('Enter', 2500);
}
await shot('day7 start');
const d7 = C.JOURNEY[6], g = R.createGame(d7), p = g.companions[0], far = g.stations.find((q) => q.activity === p.wish.activity);
await at(d7, far.x, far.y, 2500); await shot('mouse long walk');
await key('KeyH', 800); await shot('hint');
await key('KeyZ', 800); await shot('after Z'); await key('KeyZ', 800); await shot('after Z twice');
// try to lose: idle back and forth
for (let i = 0, j = 0; i < 60; i++) { await key(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'][(i >> 0) % 4], 150); if (i % 12 === 11) await shot('losing ' + i); }
await shot('after losing');
console.log('console problems:', logs.slice(0, 10));
await close(); server.close();
