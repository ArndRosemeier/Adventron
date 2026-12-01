/**
 * The market's well by day, seen (Arnd: people floating and crowded on one another there): `node tools/shot/well.mjs
 * [out dir]` after `npm run build` and `npm run packs`, SHOT_GPU=1 on a machine with a GPU. The start town of the seed
 * `adventron` loaded at three hours of the day with the hero a few steps from its well, looking at it; after the people
 * have settled, a picture from behind the hero and one from above. Checks: no page errors. JPEGs into `<out dir>`
 * (default `shots/well/`). Muted. A slow check (docs/CHECKS.md); `npm run check:crowd` measures the same without a GPU.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/well';
mkdirSync(dir, { recursive: true });
/** The start town's well for the seed `adventron` (x, z), and the hero's place off it. */
const WELL = [156.37, 8524.03], HERO = [WELL[0] + 5, WELL[1] + 6];
const HOURS = (process.env.HOURS ?? '8,11,16').split(',').map(Number);

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
const yaw = (Math.atan2(WELL[0] - HERO[0], -(WELL[1] - HERO[1])) * 180) / Math.PI;

for (const h of HOURS) {
  await page.goto(`${base}?title=0&seed=adventron&hour=${h}&weather=fair&pos=${HERO.join(',')}&look=${yaw.toFixed(1)},-12${process.env.SHOT_GPU ? '' : '&gl'}`);
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  await page.evaluate(() => { for (const e of document.body.children) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.display = 'none'; });
  // (The people settle: those come into view take up what they do.)
  await page.waitForTimeout(12000);
  for (const [name, at] of [['hero', null], ['above', [WELL[0] + 6, WELL[1] + 7, 9]]]) {
    if (at) {
      await page.evaluate(([x, z, up, wx, wz]) => {
        const g = window.game, y = g.terrain.height(x, z) + up;
        g.player.flying = true;
        g.player.fly.place(x, z, y, true);
        g.player.fly.setLook((Math.atan2(wx - x, -(wz - z)) * 180) / Math.PI, (Math.atan2(-up + 1, Math.hypot(wx - x, wz - z)) * 180) / Math.PI);
      }, [...at, ...WELL]);
      await page.waitForTimeout(1500);
    }
    const file = join(dir, `well-${h}h-${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    console.log(file);
  }
}

for (const e of errors) console.log(`FAIL page error: ${e}`);
await browser.close();
await server.close();
console.log(errors.length ? 'well: FAILED' : 'well: ok');
process.exit(errors.length ? 1 : 0);
