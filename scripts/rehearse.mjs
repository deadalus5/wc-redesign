// Dev helper: every piece takes every other piece, with every attack it has, and the blows are
// measured. Fails if a blow misses the stone it was meant for, or if anything goes wrong.
//
//   node scripts/rehearse.mjs [--by kqbnrp] [--on qbnrp] [--port 9333] [--black] [--all] [--tab]
//
// Prints one line per attack: seconds it takes, and for each blow metres from the weapon to the
// stone and the height it lands at. `--all` lists the good ones too. With `--tab` it opens the
// game in a tab of its own, so that both armies can be rehearsed at the same time.
import { Chess } from 'chess.js';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : d);
const by = opt('by', 'kqbnrp');
const on = opt('on', 'qbnrp');
const black = args.includes('--black');
// (The stone is measured by the corners of its simplest mesh, which can be a hand away on a flat wall.)
const MISS = 0.22;

/** From and to, for each design: near and far, straight and slanting, and with its back to the victim. */
const WAYS = {
  k: ['e4d5', 'e4e5', 'e4f3'],
  q: ['d1d4', 'd1h5', 'e5e4'],
  b: ['c1g5', 'e4d5', 'g5e3'],
  n: ['e4f6', 'e4c3', 'e4g5'],
  r: ['e4h4', 'e4e5', 'e6e3'],
  p: ['e4d5', 'e4f5'],
};
const flip = (sq) => sq[0] + (9 - Number(sq[1]));

function position(attacker, victim, way, company = true) {
  let [from, to] = [way.slice(0, 2), way.slice(2)];
  if (black) [from, to] = [flip(from), flip(to)];
  const me = black ? 'b' : 'w';
  const you = black ? 'w' : 'b';
  const corners = ['a1', 'h8', 'a8', 'h1', 'a5', 'h2', 'a3', 'b8', 'g1', 'c8', 'h6', 'b2'];
  for (const mine of attacker === 'k' ? [from] : corners) {
    for (const theirs of corners) {
      if (new Set([mine, theirs, from, to]).size !== (attacker === 'k' ? 3 : 4)) continue;
      const c = new Chess();
      c.clear();
      c.put({ type: 'k', color: me }, mine);
      c.put({ type: 'k', color: you }, theirs);
      if (attacker !== 'k') c.put({ type: attacker, color: me }, from);
      c.put({ type: victim, color: you }, to);
      // Some company, to be shaken by it.
      if (company) for (const sq of ['c6', 'f2', 'd7', 'b4']) if (!c.get(sq) && Math.abs(sq.charCodeAt(0) - to.charCodeAt(0)) + Math.abs(sq[1] - to[1]) > 1) c.put({ type: 'p', color: Number(sq[1]) > 4 ? 'b' : 'w' }, sq);
      const fen = c.fen().replace(/ [wb] .*/, ` ${me} - - 0 1`);
      try {
        const t = new Chess(fen);
        t.move({ from, to });
        if (!t.isCheckmate()) return { fen, uci: from + to };
      } catch {
        // Not a legal move from there: try other corners.
      }
    }
  }
  return company ? position(attacker, victim, way, false) : null;
}

const cases = [];
for (const a of by) for (const v of on) for (const w of WAYS[a]) {
  const c = position(a, v, w);
  if (c) cases.push({ ...c, a, v });
  else console.log(`no position for ${a} takes ${v} by ${w}`);
}
const browser = await chromium.connectOverCDP(`http://localhost:${opt('port', process.env.PORT_CDP ?? '9333')}`);
const open = browser.contexts()[0].pages().find((p) => /localhost:/.test(p.url()));
if (!open) throw new Error('the game is not open in the test browser');
const page = args.includes('--tab') ? await browser.contexts()[0].newPage() : open;
if (page !== open) await page.goto(open.url());
await page.waitForFunction('window.__swReady === true', null, { timeout: 60000 });
let bad = 0;
let count = 0;
const times = {};
for (const c of cases) {
  const rows = await page.evaluate((x) => window.__sw.rehearse([x]), { fen: c.fen, uci: c.uci });
  for (const r of rows) {
    count++;
    const misses = r.contacts.filter((x) => x.gap > MISS);
    const wrong = misses.length > 0 || r.problems.length > 0 || r.contacts.length === 0;
    if (wrong) bad++;
    (times[`${c.a} ${r.attack}`] ??= []).push(r.seconds);
    if (wrong || args.includes('--all')) console.log(`${wrong ? '!' : ' '} ${c.a}x${c.v} ${c.uci} ${r.attack.padEnd(9)} ${String(r.seconds).padStart(5)} s  ${r.contacts.map((x) => `${x.gap.toFixed(2)}@${x.height.toFixed(2)}`).join('  ')}${r.problems.length ? `  ${r.problems.join(' | ').slice(0, 300)}` : ''}`);
  }
}
for (const [k, v] of Object.entries(times)) console.log(`${k.padEnd(12)} ${Math.min(...v).toFixed(1)} to ${Math.max(...v).toFixed(1)} s`);
console.log(`${count} attacks, ${bad} to look at`);
if (page !== open) await page.close();
process.exit(bad ? 1 : 0);
