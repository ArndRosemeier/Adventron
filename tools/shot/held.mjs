/**
 * One held by raiders (plan 5a), seen and freed: `node tools/shot/held.mjs [out dir]` after `npm run build` and
 * `npm run packs`, SHOT_GPU=1 on a machine with a GPU. A new game of the seed `adventron` (or SHOT_SEED) at 9:00: who
 * the town's people say is held, and where; then the hero a few steps from them at the camp: a picture of them there,
 * the talk opened (their plea), asked to come along while the takers are about (not yet), the takers near laid low (a
 * debug step, not a fight), asked again (free), and them on their way home. Prints the chat. Checks: someone is shown
 * there and answers, no page errors. JPEGs into `<out dir>` (default `shots/held/`). Muted. A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/held';
const seed = process.env.SHOT_SEED ?? 'adventron';
mkdirSync(dir, { recursive: true });
const gl = process.env.SHOT_GPU ? '' : '&gl';

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
const ready = async () => {
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
};
const shot = async (name) => { const f = join(dir, `${name}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 85 }); console.log(f); };
const chat = () => page.evaluate(() => [...document.querySelectorAll('.chat .log:not(.fights) p')].map((e) => e.textContent.trim()).filter(Boolean).slice(-8));

await page.goto(`${base}?title=0&seed=${seed}&hour=9&weather=fair${gl}`);
await ready();
const held = await page.evaluate(() => {
  const s = window.game.peopleNear.societyNow;
  return s ? s.holding.map((h) => ({ ...h, name: s.residents.get(h.who).def.name, by: s.captive(h.who).by })) : null;
});
console.log('held at the start:', JSON.stringify(held));
let ok = !!held?.length;
if (ok) {
  const h = held[0];
  // Two and a half metres off them (within talking reach), on the town's side, facing them.
  const town = await page.evaluate(() => window.game.peopleNear.societyNow.town.plan.centre);
  const d = Math.hypot(town[0] - h.x, town[1] - h.z) || 1, hx = h.x + ((town[0] - h.x) / d) * 2.5, hz = h.z + ((town[1] - h.z) / d) * 2.5;
  const yaw = (Math.atan2(h.x - hx, -(h.z - hz)) * 180) / Math.PI;
  await page.goto(`${base}?title=0&seed=${seed}&hour=9&weather=fair&pos=${hx.toFixed(2)},${hz.toFixed(2)}&look=${yaw.toFixed(1)},-8${gl}`);
  await ready();
  await page.waitForTimeout(15000);
  await shot('1-at-the-camp');
  const drawn = await page.evaluate((who) => !!window.game.peopleNear.drawnAt(who), h.who);
  console.log(`${h.name} drawn there: ${drawn}`);
  ok &&= drawn;
  await page.evaluate(() => window.game.voices.toggleTalk());
  await page.waitForTimeout(2500);
  await shot('2-plea');
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(2500);
  await shot('3-not-yet');
  // (Debug: the takers within 30 m laid low, as a fight would.)
  await page.evaluate(([x, z]) => { for (const c of window.game.camps.camps) for (const b of c.delve?.den.creatures ?? []) if (Math.hypot(b.x - x, b.z - z) < 30) { b.state = 'dead'; b.act = 'dead'; b.health = 0; } }, [h.x, h.z]);
  await page.waitForTimeout(1500);
  if (!(await page.evaluate(() => window.game.voices.talkingWith))) await page.evaluate(() => window.game.voices.toggleTalk());
  await page.waitForTimeout(1500);
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(2500);
  await shot('4-freed');
  const free = await page.evaluate((who) => !window.game.peopleNear.societyNow.captive(who), h.who);
  console.log(`${h.name} free: ${free}`);
  ok &&= free;
  await page.waitForTimeout(20000);
  await shot('5-going-home');
  const going = await page.evaluate((who) => !!window.game.peopleNear.drawnAt(who), h.who);
  console.log(`${h.name} drawn on the way home: ${going}`);
  ok &&= going;
  console.log('chat:', JSON.stringify(await chat()));
}
for (const e of errors) console.log(`FAIL page error: ${e}`);
await browser.close();
await server.close();
const pass = ok && !errors.length;
console.log(pass ? 'held: ok' : 'held: FAILED');
process.exit(pass ? 0 : 1);
