/**
 * Hands at rest, seen (Arnd: the people's hands hung open, the fingers fanned): `node tools/shot/hands.mjs [out dir]`
 * after `npm run build` and `npm run packs`, SHOT_GPU=1 on a machine with a GPU. Someone walked round the smithy
 * (`?bodies`), standing idle with empty hands, then with a mug in hand: the free camera close on each hand from the
 * front, the side and the back of the hand. Checks: no page errors. JPEGs into `<out dir>` (default `shots/hands/`).
 * Muted. A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/hands';
const who = process.env.WHO ?? 'wenna';
mkdirSync(dir, { recursive: true });

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
await page.goto(`${base}?title=0&hour=11&bodies=${who}&round=anvil:idle,table:drink${process.env.SHOT_GPU ? '' : '&gl'}`);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
await page.addStyleTag({ content: '#loading{display:none!important}' });
await page.evaluate(() => {
  for (const e of document.body.children) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.display = 'none';
  window.game.view.scene.traverse((o) => { if (o.name === 'hero') Object.defineProperty(o, 'visible', { configurable: true, get: () => false, set: () => {} }); });
});
const ID = 'bodies:smith';

/** The free camera `d` m from `hand`, `turn` rad round from the body's front, level with it and looking at it. */
const look = (hand, turn, d) => page.evaluate(([id, hand, turn, d]) => {
  const g = window.game, b = g.people.bodyOf(id), s = g.people.shown.get(id), O = g.origin.at;
  const bone = s.ch.actor.bones.find((x) => x.name === hand), m = bone.matrixWorld.elements;
  const tx = m[12] + O.x, ty = m[13] - 0.05, tz = m[14] + O.z;
  const a = b.place.yaw + turn, x = tx + Math.sin(a) * d, z = tz + Math.cos(a) * d, y = ty + 0.05;
  g.player.flying = true;
  g.player.fly.place(x, z, y, true);
  const dx = tx - x, dz = tz - z;
  g.player.fly.setLook((Math.atan2(dx, -dz) * 180) / Math.PI, (Math.atan2(ty - y, Math.hypot(dx, dz)) * 180) / Math.PI);
}, [ID, hand, turn, d]);

for (const [name, ready] of [['empty', (b) => b.mode === 'act' && !b.holding && !b.holdingLeft], ['mug', (b) => b.mode === 'act' && b.holding === 'mug']]) {
  try {
    await page.waitForFunction(([id, src]) => { const b = window.game.people.bodyOf(id); return !!b && (0, eval)(src)(b); }, [ID, ready.toString()], { timeout: 90000 });
  } catch { console.log(`FAIL never ${name}`); errors.push(`never ${name}`); continue; }
  await page.waitForTimeout(1200);
  for (const [hand, side] of [['hand_r', -1], ['hand_l', 1]]) {
    for (const [view, turn] of [['front', 0.4 * side], ['side', 1.5 * side], ['back', 2.4 * side]]) {
      await look(hand, turn, 0.45);
      await page.waitForTimeout(300);
      const file = join(dir, `${name}-${hand}-${view}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
      console.log(file);
    }
  }
  await page.evaluate(() => { window.game.player.flying = false; });
}

for (const e of errors) console.log(`FAIL ${e}`);
await browser.close();
await server.close();
console.log(errors.length ? 'hands: FAILED' : 'hands: ok');
process.exit(errors.length ? 1 : 0);
