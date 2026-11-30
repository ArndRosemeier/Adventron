/**
 * The portal stone (show, don't tell): `node tools/shot/stone.mjs [out dir]` after `npm run build` and `npm run packs`
 * (SHOT_GPU=1 on a machine with a GPU). The hero takes the stone out of the pack (I, a click on its card); the first
 * glyph marks home where they stand; some way off the second glyph tears a portal open, its twin at home; the hero
 * walks through and comes out at home. Checks: the pack card raises it, each glyph takes, the hero crosses and comes
 * out at home, no page errors. JPEGs into `<out dir>` (default `shots/stone/`). A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/stone';
mkdirSync(dir, { recursive: true });

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
await page.goto(`${base}?title=0&hud${process.env.SHOT_GPU ? '' : '&gl'}`);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
await page.addStyleTag({ content: '#loading{display:none!important}' });
await page.waitForTimeout(3000);

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL ${line}`); };
const shoot = async (name) => { const file = join(dir, `${name}.jpg`); await page.screenshot({ path: file, type: 'jpeg', quality: 88, timeout: TIMEOUT }); console.log(file); };
const state = () => page.evaluate(() => {
  const g = window.game, w = g.player.walker.pos;
  return { x: w.x, z: w.z, raised: g.stone.raised, counts: { ...g.stone.counts }, home: g.stone.stone.home?.frame ?? null, far: g.stone.stone.far?.frame ?? null, passed: g.portals.passed };
});
const look = (turn = 0, zoom = 3.6, pitch = -0.18) => page.evaluate(([turn, zoom, pitch]) => {
  const p = window.game.player;
  p.heroCam.yaw = p.walker.yaw + turn; p.heroCam.pitch = pitch; p.heroCam.zoom = zoom;
}, [turn, zoom, pitch]);
/** Stand where a portal has room, `near`..`far` m ahead (up to 12 m to either side), facing back the way the hero came. */
const standClear = (near, far) => page.evaluate(([near, far]) => {
  const g = window.game, p = g.player, w = p.walker, fx = -Math.sin(w.yaw), fz = -Math.cos(w.yaw);
  for (let d = near; d <= far; d += 3) for (const side of [0, 4, -4, 8, -8, 12, -12]) {
    const x = w.pos.x + fx * d - fz * side, z = w.pos.z + fz * d + fx * side, y = g.terrain.height(x, z);
    const bx = x + Math.sin(w.yaw) * 4, bz = z + Math.cos(w.yaw) * 4;
    if (g.stone.wouldOpen({ x, y, z }, w.yaw) && g.stone.wouldOpen({ x: bx, y: g.terrain.height(bx, bz), z: bz }, w.yaw)) { p.teleport(x, undefined, z, w.yaw); return true; }
  }
  return false;
}, [near, far]);
const press = async (glyph) => {
  const at = await page.evaluate((g) => window.game.stone.glyphOnScreen(g), glyph);
  if (!(at.x > 0 && at.x < 1280 && at.y > 0 && at.y < 720)) { fail(`glyph ${glyph} is off the screen (${at.x.toFixed(0)},${at.y.toFixed(0)})`); return; }
  await page.mouse.click(at.x, at.y);
};
const raise = async (byPack) => {
  if (byPack) {
    await page.keyboard.press('KeyI');
    await page.waitForTimeout(900);
    // (A click by script: under software rendering the cards' entrance takes far longer than a player's eye.)
    const had = await page.evaluate(() => { const c = document.querySelector('.use[title="Hold it up"]'); c?.click(); return !!c; });
    if (!had) { fail('no portal stone card in the pack'); await page.evaluate(() => window.game.stone.holdUp()); }
  } else await page.evaluate(() => window.game.stone.holdUp());
  await page.waitForTimeout(300);
  if (!(await state()).raised) fail('the stone did not come up');
  await look();
  await page.waitForTimeout(1300);
};

console.log('start', JSON.stringify(await state()));
await look();
await raise(true);
await shoot('1-stone-held-up');
await press(1);
await page.waitForTimeout(1000);
await shoot('2-home-marked');
await page.waitForTimeout(2500);
const s1 = await state();
if (s1.raised) fail('the stone stayed up after the glyph');
if (s1.counts.home !== 1 || !s1.home) fail(`home not marked (${JSON.stringify(s1.counts)})`);
// Turn round, go 20-60 m off, open a portal there (it leads home).
await page.evaluate(() => { const p = window.game.player, w = p.walker; p.teleport(w.pos.x, undefined, w.pos.z, w.yaw + Math.PI); });
if (!(await standClear(20, 60))) fail('no spot with room for a portal 20-60 m from home');
await page.evaluate(() => { const p = window.game.player, w = p.walker; p.teleport(w.pos.x, undefined, w.pos.z, w.yaw + Math.PI); });
await page.waitForTimeout(2500);
await raise(false);
await press(2);
await page.waitForTimeout(1800);
await shoot('3-portal-open');
const s2 = await state();
if (s2.counts.opened !== 1) fail(`no portal opened (${JSON.stringify(s2.counts)})`);
await look(0.9, 5, -0.15);
await page.waitForTimeout(600);
await shoot('4-portal-from-the-side');
await look();
await page.keyboard.down('KeyW');
await page.waitForFunction((n) => window.game.portals.passed > n, s2.passed, { timeout: 10000 }).catch(() => fail('the hero did not go through'));
await page.waitForTimeout(500);
await page.keyboard.up('KeyW');
await page.waitForTimeout(800);
const s3 = await state();
console.log('through', JSON.stringify(s3));
if (s1.home && Math.hypot(s3.x - s1.home.x, s3.z - s1.home.z) > 6) fail('not at home after going through');
await shoot('5-out-at-home');
await look(Math.PI, 4.5, -0.12);
await page.waitForTimeout(700);
await shoot('6-looking-back-through');

for (const e of errors) fail(`page error: ${e}`);
await browser.close();
await server.close();
console.log(failed ? 'stone: FAILED' : 'stone: ok');
process.exit(failed ? 1 : 0);
