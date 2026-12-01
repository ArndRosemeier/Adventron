/**
 * The review's night and crowd leftovers, seen (review P6, P12): `node tools/shot/night.mjs [out dir]` after
 * `npm run build` and `npm run packs`, SHOT_GPU=1 on a machine with a GPU. Muted. For the seed `adventron`:
 *
 * - `inn-<hour>-<shelter>`: in the inn's taproom facing its door, at 21:00 and 14:00 in clear weather, for each of
 *   NIGHT_SHELTER (`?shelter=`: off, or the share of the night sky's light seen from a lamplit room). Prints the mean
 *   brightness of the middle of the picture (the doorway and the street through it) against its sides (the wall).
 * - `town-3-rain`: the market at 3 a.m. in rain, looking down the lane (lit windows carry the night).
 * - `market-12`: the market's well at noon in fair weather, the crowd at its fullest: the frame interval's median, 95th
 *   percentile and share over 33 ms, and how many people are drawn whole and as figures.
 *
 * JPEGs into `<out dir>` (default `shots/night/`). Fails on a page error. A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/night';
mkdirSync(dir, { recursive: true });
/** The start town's inn for the seed `adventron`: its middle and its door (x, z); and its well. */
const INN = [195.413, 8587.022], DOOR = [197.075, 8592.636], WELL = [156.37, 8524.03];
const SHELTERS = (process.env.NIGHT_SHELTER ?? 'off,0.35').split(',');
const gpu = process.env.SHOT_GPU ? '' : '&gl';

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
const yawTo = (from, to) => (Math.atan2(to[0] - from[0], -(to[1] - from[1])) * 180) / Math.PI;

async function open(query, settle) {
  await page.goto(`${base}?title=0&seed=adventron${query}${gpu}`);
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  await page.evaluate(() => { for (const e of document.body.children) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.display = 'none'; });
  await page.waitForTimeout(settle);
}

/** Mean brightness (0..255) of the picture's middle fifth across against its outer fifths, from a JPEG. */
async function middleAgainstSides(bytes) {
  return page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const mean = (x0, x1) => {
      const d = g.getImageData(Math.round(x0 * c.width), Math.round(0.2 * c.height), Math.round((x1 - x0) * c.width), Math.round(0.45 * c.height)).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
      return s / (d.length / 4);
    };
    return { middle: mean(0.4, 0.6), sides: (mean(0, 0.2) + mean(0.8, 1)) / 2 };
  }, `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`);
}

const shoot = async (name) => {
  const file = join(dir, `${name}.jpg`);
  const bytes = await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
  console.log(file);
  return bytes;
};

// The taproom facing its door, a few steps in.
const d = Math.hypot(DOOR[0] - INN[0], DOOR[1] - INN[1]), at = [INN[0] + ((DOOR[0] - INN[0]) / d) * 1.4, INN[1] + ((DOOR[1] - INN[1]) / d) * 1.4];
const SCENES = (process.env.NIGHT_SCENES ?? 'inn,town,market').split(',');
for (const hour of SCENES.includes('inn') ? (process.env.NIGHT_HOURS ?? '21,14').split(',').map(Number) : []) {
  for (const sh of SHELTERS) {
    await open(`&hour=${hour}&weather=clear&pos=${at.map((v) => v.toFixed(2)).join(',')}&look=${yawTo(at, DOOR).toFixed(1)},-4&shelter=${sh}`, 9000);
    const b = await middleAgainstSides(await shoot(`inn-${hour}-${sh}`));
    console.log(`inn ${hour}:00 shelter=${sh}: doorway ${b.middle.toFixed(0)}, walls ${b.sides.toFixed(0)}, ratio ${(b.middle / Math.max(1, b.sides)).toFixed(2)}`);
  }
}

// The market at 3 a.m. in rain, down the lane from the well.
if (SCENES.includes('town')) {
await open(`&hour=3&weather=rain&pos=${WELL[0] + 5},${WELL[1] + 6}&look=${yawTo([WELL[0] + 5, WELL[1] + 6], [WELL[0] + 60, WELL[1] + 60]).toFixed(1)},-2`, 9000);
await shoot('town-3-rain');
}

// The noon market's crowd and its frames.
if (SCENES.includes('market')) {
await open(`&hour=12&weather=fair&pos=${WELL[0] + 5},${WELL[1] + 6}&look=${yawTo([WELL[0] + 5, WELL[1] + 6], WELL).toFixed(1)},-10`, 15000);
await shoot('market-12');
const f = await page.evaluate(() => new Promise((done) => {
  const dts = [];
  let last = performance.now();
  const t0 = last;
  const step = (now) => {
    dts.push(now - last); last = now;
    if (now - t0 < 15000) requestAnimationFrame(step);
    else {
      dts.sort((a, b) => a - b);
      const n = dts.length, g = window.game, people = g?.people;
      done({ n, p50: dts[n >> 1], p95: dts[Math.floor(n * 0.95)], max: dts[n - 1], over: dts.filter((x) => x > 33).length / n, whole: people?.group?.children?.filter((c) => c.visible && c.name !== 'far figures').length ?? null, figures: people?.figures?.count ?? null });
    }
  };
  requestAnimationFrame(step);
}));
console.log(`market 12:00: ${f.n} frames, median ${f.p50.toFixed(1)} ms, p95 ${f.p95.toFixed(1)} ms, max ${f.max.toFixed(0)} ms, ${(100 * f.over).toFixed(1)}% over 33 ms; whole ${f.whole}, figures ${f.figures}`);
}

for (const e of errors) console.log(`FAIL page error: ${e}`);
await browser.close();
await server.close();
console.log(errors.length ? 'night: FAILED' : 'night: ok');
process.exit(errors.length ? 1 : 0);
