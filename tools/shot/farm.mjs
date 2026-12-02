/**
 * The farms' animals, seen (`npm run shot:farm -- [out dir]` after `npm run build` and `npm run packs`, SHOT_GPU=1 on a
 * machine with a GPU; a slow check, docs/CHECKS.md). Muted. For the seed `adventron`, scenes:
 *
 * - `cows`: standing a few metres off the nearest grazing beast at noon (`?cows`).
 * - `hens`: beside the nearest farmyard hen at noon (`?hens`; drawn only in a build with the library's chicken).
 * - `hens-dusk`: the same at nine in the evening, the hens sat down.
 * - `none`: the cows' spot again with no animals drawn (`stock=0&hens=0`), the frame time to compare with.
 *
 * For each: a JPEG, the frame interval (median, 95th percentile, share over 33 ms), how many cattle and hens are laid out
 * and how many bodies are drawn. Fails on a page error, when no beast is drawn where there are cattle, or when the
 * animals cost more than SPEND_MOST ms of median frame over `none`.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/farm';
mkdirSync(dir, { recursive: true });
const SPEND_MOST = 3;
const gpu = process.env.SHOT_GPU ? '' : '&gl';
const SCENES = [
  { name: 'cows', query: 'hour=12&cows' },
  { name: 'none', query: 'hour=12&cows&stock=0&hens=0' },
  { name: 'hens', query: 'hour=12&hens' },
  { name: 'hens-dusk', query: 'hour=21&hens' },
];

const { server, base, browser } = await launch({ headed: !!process.env.SHOT_HEADED });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [], out = {};
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
let failed = false;

for (const s of SCENES) {
  await page.goto(`${base}?title=0&seed=adventron&weather=fair&${s.query}${gpu}`);
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  await page.evaluate(() => { for (const e of document.body.children) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.display = 'none'; });
  await page.waitForTimeout(12000);
  const file = join(dir, `${s.name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
  const r = await page.evaluate(() => new Promise((done) => {
    const g = window.game, dts = [];
    let prev = performance.now();
    const t0 = prev;
    const step = (now) => {
      dts.push(now - prev); prev = now;
      if (now - t0 < 8000) { requestAnimationFrame(step); return; }
      dts.sort((a, b) => a - b);
      const n = dts.length;
      const cows = g?.stock ? g.stock.toWarm().filter((o) => o.visible).length : 0;
      const hens = g?.henView ? g.henView.toWarm().filter((o) => o.visible).length : 0;
      done({ n, p50: dts[n >> 1], p95: dts[Math.floor(n * 0.95)], over: dts.filter((x) => x > 33).length / n, tally: g?.farmAnimals?.tally ?? '?', cows, hens, henBodies: !!g?.henView});
    };
    requestAnimationFrame(step);
  }));
  out[s.name] = r;
  console.log(`${file}: ${r.n} frames, median ${r.p50.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms, ${(100 * r.over).toFixed(1)}% over 33 ms; ${r.tally}; drawn: ${r.cows} cattle, ${r.hens} hens${r.henBodies ? '' : ' (this build has no hen bodies)'}`);
}

if (out.cows && /cattle [1-9]/.test(out.cows.tally) && out.cows.cows === 0) { failed = true; console.log('FAIL no beast drawn beside the cattle'); }
if (out.cows && out.none && out.cows.p50 - out.none.p50 > SPEND_MOST) { failed = true; console.log(`FAIL the animals cost ${(out.cows.p50 - out.none.p50).toFixed(1)} ms of median frame`); }
for (const e of errors) console.log(`FAIL page error: ${e}`);
await browser.close();
await server.close();
const ok = !errors.length && !failed;
console.log(ok ? 'farm: ok' : 'farm: FAILED');
process.exit(ok ? 0 : 1);
