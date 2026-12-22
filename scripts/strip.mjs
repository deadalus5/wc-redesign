// Dev helper: photograph a list of moments in the test browser and tile them into one sheet.
//
//   node scripts/strip.mjs <out.png> [--size 640x360] [--cols 6] [--port 9333]
//        [--setup "<js>"] [--frames 24 --dt 0.2] [--each "<js>"] [--shot "<js>" ...]
//
// With --frames the game is stepped by hand, `dt` seconds between pictures, after `setup`.
// With --shot (as many as you like) each snippet is run and photographed as it stands.
// In every snippet `sw` is the debug API, and `t` and `i` the time and number of the picture.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [out, ...rest] = process.argv.slice(2);
const opt = { size: '640x360', cols: '6', port: process.env.PORT_CDP ?? '9333', setup: '', frames: '0', dt: '0.2', each: '', quality: '88' };
const shots = [];
for (let i = 0; i < rest.length; i += 2) {
  const key = rest[i].replace(/^--/, '');
  if (key === 'shot') shots.push(rest[i + 1]);
  else if (key in opt) opt[key] = rest[i + 1];
  else throw new Error(`unknown option ${rest[i]}`);
}
const [width, height] = opt.size.split('x').map(Number);
const browser = await chromium.connectOverCDP(`http://localhost:${opt.port}`);
const page = browser.contexts()[0].pages().find((p) => /localhost:/.test(p.url()));
if (!page) throw new Error('the game is not open in the test browser');
const cdp = await page.context().newCDPSession(page);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const run = async (js, i = 0, t = 0) => {
  const r = await page.evaluate(`(async () => { const sw = window.__sw, i = ${i}, t = ${t}; ${js}\n; return 'ok'; })()`).catch((e) => `error: ${String(e).split('\n')[0]}`);
  if (r !== 'ok') console.log(`[${i}] ${r}`);
};
await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
await page.waitForFunction('window.__swReady === true', null, { timeout: 60000 });
await page.evaluate("document.documentElement.classList.add('strip'); if (!document.getElementById('strip-css')) document.head.insertAdjacentHTML('beforeend', '<style id=strip-css>.strip #hud,.strip #title,.strip .title,.strip .loading{display:none!important}</style>')");
const dir = mkdtempSync(join(tmpdir(), 'strip-'));
const files = [];
const snap = async () => {
  const file = join(dir, `${String(files.length).padStart(3, '0')}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: +opt.quality, scale: 'css' });
  files.push(file);
};
await run(`sw.manual(false); await new Promise((r) => setTimeout(r, 120)); sw.manual(true); ${opt.setup}`);
if (shots.length) {
  for (const [i, js] of shots.entries()) {
    await run(`${js}\n; sw.step(1 / 60);`, i, 0);
    await snap();
  }
} else {
  const dt = +opt.dt;
  for (let i = 0; i < +opt.frames; i++) {
    await run(`${i ? `sw.step(${dt}); await Promise.resolve();` : 'sw.step(1 / 60);'} ${opt.each}`, i, i * dt);
    await snap();
  }
}
await run('sw.manual(false);');
await page.evaluate("document.documentElement.classList.remove('strip')");
await cdp.send('Emulation.clearDeviceMetricsOverride');
const cols = Math.min(+opt.cols, files.length);
const rows = Math.ceil(files.length / cols);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap((f) => ['-i', f]), '-filter_complex', `concat=n=${files.length}:v=1:a=0,tile=${cols}x${rows}:padding=3:color=black`, '-frames:v', '1', out]);
rmSync(dir, { recursive: true });
for (const e of errors.slice(0, 5)) console.log('page error:', e);
console.log(out);
process.exit(0);
