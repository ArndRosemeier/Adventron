/**
 * Does the sky's environment map come out the same every time it is drawn again? (a slow check, GPU: SHOT_GPU=1)
 * `node tools/shot/envflip.mjs [out dir]` after a build: the start town at 8:06 in fair weather, the clock held, the
 * environment map drawn again N times (default 6), the view's mean brightness after each; then the sun moved on a
 * little each time (0.05 h), so that the sky redraws the map itself, as it does while playing. The first look's haze
 * came and went every ~10 s, as often as the moving sun redraws the map.
 * Fails when the mean changes by more than 3 (of 255) from one picture to the next.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const dir = process.argv[2] ?? 'shots/envflip';
mkdirSync(dir, { recursive: true });
const N = Number(process.env.N ?? 6), HOUR = 8.1;
const { server, base, browser } = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(600000);
await page.goto(`${base}?title=0&seed=adventron&hour=${HOUR}&weather=fair${process.env.SHOT_GPU ? '' : '&gl'}${process.env.QUERY ?? ''}`);
await page.waitForFunction(() => window.__mwReady === true);
await page.waitForTimeout(8000);
/** Mean brightness (0..255) of a screenshot, decoded in the page. */
const mean = async (file) => {
  const png = await page.screenshot({ path: file, type: 'png' });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height * 0.85).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return s / (d.length / 4);
  }, png.toString('base64'));
};
const fails = [];
for (const moving of [false, true]) {
  const means = [];
  for (let i = 0; i < N; i++) {
    const h = HOUR + (moving ? (i + 1) * 0.05 : 0);
    await page.evaluate(([hh, mv]) => { const g = window.game; g.view.sky.hour = hh; if (!mv) g.view.sky.redrawEnvironment(); }, [h, moving]);
    await page.waitForTimeout(1000);
    await page.evaluate((hh) => { window.game.view.sky.hour = hh; }, h);
    means.push(await mean(join(dir, `${moving ? 'sun' : 'held'}-${i}.png`)));
  }
  // (Neighbours compared: with the sun moving the morning brightens a little from one picture to the next by itself.)
  const spread = Math.max(...means.slice(1).map((m, i) => Math.abs(m - means[i])));
  const what = moving ? 'the sun moving, the sky redrawing it' : 'the clock held, redrawn by hand';
  console.log(`${what}: means ${means.map((m) => m.toFixed(1)).join(', ')} (largest step ${spread.toFixed(1)})`);
  if (spread > 3) fails.push(`${what}: the view's brightness changes by ${spread.toFixed(1)} from one redraw to the next`);
}
await browser.close();
server.httpServer.closeAllConnections?.();
await server.close();
for (const f of fails) console.error(`FAIL ${f}`);
console.log(fails.length ? 'envflip: FAIL' : 'envflip: ok');
process.exit(fails.length ? 1 : 0);
