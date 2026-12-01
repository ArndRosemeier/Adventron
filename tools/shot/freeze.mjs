/**
 * The 3D view keeps drawing after taking the free camera at run time and after closing the map:
 * `node tools/shot/freeze.mjs` after `npm run build` (and `npm run packs`), SHOT_GPU=1 on the reference machine.
 * A slow check (docs/CHECKS.md), at most 5 min.
 *
 * Starts on foot (no `?fly`), takes the free camera while playing and flies it over the town and out (W, Shift),
 * then lands, opens the map, zooms it out and back, closes it and turns the hero's camera. Every few seconds it
 * takes two shots of the page a moment apart while the view moves: two alike while the camera moved is a frozen
 * view. Fails on a frozen view, on any page error and on any console error from three (with its stack).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 120000);
const { server, base, browser } = await launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(`page error: ${e.stack ?? e.message}`); console.log(`PAGE ERROR: ${e.stack ?? e.message}`); });
page.on('console', (m) => {
  if (m.type() !== 'error' && m.type() !== 'warning') return;
  const t = m.text();
  if (m.type() === 'warning' && !/THREE|TSL|WebGPU|GPU/.test(t)) return;
  console.log(`console ${m.type()}: ${t}`);
  if (m.type() === 'error') errors.push(`console: ${t}`);
});
// Every console.error with the stack it was called from (three's own errors carry none of use).
await page.addInitScript(() => {
  const e = console.error.bind(console);
  console.error = (...a) => e(...a, '\n  at ' + (new Error().stack ?? '').split('\n').slice(2, 14).join('\n  at '));
});
await page.goto(`${base}?title=0&day=0&hour=11&weather=fair`);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
await page.waitForTimeout(3000);
// FREEZE_TRACE=1: every render object freed while a render bundle still holds it, with what freed it.
if (process.env.FREEZE_TRACE === '1') await page.evaluate(() => {
  const objects = window.game.view.renderer._objects;
  const make = objects.createRenderObject.bind(objects);
  let told = 0;
  objects.createRenderObject = (...a) => {
    const ro = make(...a), off = ro.onDispose;
    ro.onDispose = () => {
      if (ro.bundle && told++ < 12) {
        let o = ro.object, path = [];
        for (; o; o = o.parent) path.push(o.name || o.type);
        console.log(`[trace] freed in a bundle: ${path.join(' < ')}; geometry ${ro.geometry?.uuid?.slice(0, 6)} attrs ${Object.keys(ro.geometry?.attributes ?? {}).length}\n${new Error().stack.split('\n').slice(2, 12).join('\n')}`);
      }
      off();
    };
    return ro;
  };
});
page.on('console', (m) => { if (m.text().startsWith('[trace]')) console.log(m.text()); });

mkdirSync('shots/freeze', { recursive: true });
const hash = async (name) => {
  const png = await page.screenshot();
  writeFileSync(`shots/freeze/${name}.png`, png);
  return createHash('sha1').update(png).digest('hex');
};
let frozen = 0;
/** Two shots a moment apart while `move` turns the camera: alike is a frozen view. */
const moving = async (label, move) => {
  const a = await hash(`${label}-a`);
  await page.evaluate(move);
  await page.waitForTimeout(400);
  const b = await hash(`${label}-b`);
  const same = a === b;
  if (same) frozen++;
  console.log(`${label}: ${same ? 'FROZEN (two shots alike)' : 'drawing'}`);
};

await moving('on foot', () => { window.game.player.heroCam.yaw += 0.4; });

// The free camera while playing (as F once the debug menu has flown).
await page.evaluate(() => { window.game.player.flying = true; });
await page.keyboard.down('KeyW');
for (let i = 0; i < 8; i++) {
  if (i === 2) await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(2500);
  await moving(`flying ${i}`, () => { const f = window.game.player.fly; f.setLook((-f.yaw * 180 / Math.PI) + 25, -15); });
}
await page.keyboard.up('ShiftLeft');
await page.keyboard.up('KeyW');
await page.evaluate(() => { window.game.player.flying = false; });
await page.waitForTimeout(3000);
await moving('landed', () => { window.game.player.heroCam.yaw += 0.4; });

// The map: open, zoomed out far and back, closed.
await page.keyboard.press('KeyM');
await page.waitForTimeout(1500);
await page.mouse.move(480, 270);
for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(250); }
await page.waitForTimeout(2000);
for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(150); }
await page.keyboard.press('KeyM');
await page.waitForTimeout(2000);
for (let i = 0; i < 3; i++) await moving(`map closed ${i}`, () => { window.game.player.heroCam.yaw += 0.4; });

await browser.close();
await server.close();
const fails = [...(frozen ? [`${frozen} frozen views`] : []), ...errors];
if (fails.length) {
  console.log(`FAIL:\n${fails.join('\n')}`);
  process.exit(1);
}
console.log('ok: the view kept drawing, no errors');
