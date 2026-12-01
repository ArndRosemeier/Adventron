/**
 * Things in hand, seen (show, don't tell): `node tools/shot/held.mjs [out dir]` after `npm run build` and `npm run packs`,
 * SHOT_GPU=1 on a machine with a GPU (too slow for SwiftShader). Someone is walked round the smithy doing each act
 * that holds a thing (src/people/body/acts.ts: the hammer at the anvil, a mug at the table, a jug, a broom, a basket,
 * an axe, a scrubbing brush), and the free camera looks at their hands from the front and the side once the thing is in
 * hand. Checks: each thing is in hand at its act, no page errors. JPEGs into `<out dir>` (default `shots/held/`) to look
 * at. Muted. A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/held';
const who = process.env.WHO ?? 'wenna';
mkdirSync(dir, { recursive: true });
/** Each act and the thing it holds, in the order of the round. */
const ROUND = [['anvil', 'hammer', 'hammer'], ['table', 'drink', 'mug'], ['anvil', 'serve', 'jug'], ['anvil', 'sweep', 'broom'], ['anvil', 'gather', 'basket'], ['anvil', 'chop', 'axe'], ['anvil', 'scrub', 'brush']];

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
const round = ROUND.map(([k, a]) => `${k}:${a}`).join(',');
await page.goto(`${base}?title=0&hour=11&bodies=${who}&round=${round}${process.env.SHOT_GPU ? '' : '&gl'}`);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
await page.addStyleTag({ content: '#loading{display:none!important}' });

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL ${line}`); };
const ID = 'bodies:smith';
/**
 * The free camera `d` m from the thing in hand, `turn` rad round from the body's front, a little above it and looking
 * at it.
 */
const look = (thing, turn, d) => page.evaluate(([id, thing, turn, d]) => {
  const g = window.game, b = g.people.bodyOf(id), p = b.place, o = g.people.shown.get(id).things.get(thing), O = g.origin.at;
  const m = o.matrixWorld.elements, tx = m[12] + O.x, ty = m[13], tz = m[14] + O.z;
  const a = p.yaw + turn, x = tx + Math.sin(a) * d, z = tz + Math.cos(a) * d, y = ty + 0.3;
  g.player.flying = true;
  g.player.fly.place(x, z, y, true);
  const dx = tx - x, dz = tz - z;
  g.player.fly.setLook((Math.atan2(dx, -dz) * 180) / Math.PI, (Math.atan2(ty - y, Math.hypot(dx, dz)) * 180) / Math.PI);
}, [ID, thing, turn, d]);

// Only the picture: no HUD over the hands, and the hero not drawn (it stands about where the camera goes; moved away,
// the town round the smithy would no longer be the near one the person walks in). Its own code sets `visible` every
// frame, so it is pinned hidden.
await page.evaluate(() => {
  for (const e of document.body.children) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.display = 'none';
  window.game.view.scene.traverse((o) => { if (o.name === 'hero') Object.defineProperty(o, 'visible', { configurable: true, get: () => false, set: () => {} }); });
});

for (const [, act, thing] of ROUND) {
  try {
    await page.waitForFunction(([id, thing]) => { const b = window.game.people.bodyOf(id); return !!b && b.mode === 'act' && (b.holding === thing || b.holdingLeft === thing); }, [ID, thing], { timeout: 60000 });
  } catch {
    const now = await page.evaluate((id) => { const b = window.game.people.bodyOf(id); return b && { mode: b.mode, clip: b.player.def?.loop[0]?.clip, holding: b.holding, left: b.holdingLeft, place: b.place }; }, ID);
    fail(`${thing} never in hand at ${act}: ${JSON.stringify(now)}`);
    continue;
  }
  await page.waitForTimeout(1500);
  // (Seen from the front, and from the side of the hand that holds it: the body's right is -x of its facing.)
  const right = await page.evaluate(([id, thing]) => window.game.people.bodyOf(id).holding === thing, [ID, thing]);
  for (const [name, turn] of [['front', right ? -0.5 : 0.5], ['side', right ? -1.5 : 1.5]]) {
    await look(thing, turn, 1.2);
    await page.waitForTimeout(400);
    const file = join(dir, `${thing}-${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    console.log(file);
  }
  await page.evaluate(() => { window.game.player.flying = false; });
}

for (const e of errors) fail(`page error: ${e}`);
await browser.close();
await server.close();
console.log(failed ? 'held: FAILED' : 'held: ok');
process.exit(failed ? 1 : 0);
