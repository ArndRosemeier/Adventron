/**
 * The first look (a slow check, docs/CHECKS.md): `node tools/shot/firstlook.mjs [out dir]` after `npm run build` and
 * `npm run packs`, SHOT_GPU=1 on a machine with a GPU. Plays the start as a player does: a key at the title's gate,
 * the peoples card turned to PEOPLE (default dwarves) and its "Walk with ..." pressed after PRESS s (default 7). Then:
 * - the page's frames while the world loads (the tunnel runs in its own worker; a frame gap here is the page held),
 *   and its tasks over 50 ms, longest first;
 * - the hero's people as born (it must be the one picked);
 * - every STEP s (default 2) for SECONDS s (default 40) after the world is playable, a picture and the light as set
 *   (the eye's exposure, the sun, the sky's fill, the weather drawn), so a start that looks washed out and clears
 *   later shows what changed meanwhile.
 * JPEGs and `firstlook.json` into `<out dir>` (default `shots/firstlook/`). Muted.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const dir = process.argv[2] ?? 'shots/firstlook';
mkdirSync(dir, { recursive: true });
const PEOPLE = process.env.PEOPLE ?? 'dwarves';
const RACE = { humans: 'human', dwarves: 'dwarf', halflings: 'halfling', elves: 'elf' }[PEOPLE];
const PRESS = Number(process.env.PRESS ?? 7), STEP = Number(process.env.STEP ?? 2), SECONDS = Number(process.env.SECONDS ?? 40);
const query = process.env.SHOT_GPU ? '?' : '?gl';

const { server, base, browser } = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(Number(process.env.SHOT_TIMEOUT ?? 600000));
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { const t = m.text(); if (/^\[(load|tunnel)\]/.test(t)) console.log(`  ${t}`); });
await page.addInitScript(() => {
  window.__tasks = [];
  window.__gaps = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__tasks.push({ at: e.startTime, ms: e.duration, ready: !!window.__mwReady }); }).observe({ type: 'longtask', buffered: true }); } catch {}
  let last = 0;
  const tick = (t) => { if (last && t - last > 100) window.__gaps.push({ at: last, ms: t - last, ready: !!window.__mwReady }); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
await page.goto(base + query);
await page.waitForSelector('.t-gate');
await page.keyboard.press('Space');
await page.waitForTimeout(PRESS * 1000);
// Turn the card to the people (the pointer on the card holds it still).
await page.hover('.t-peoples');
for (let i = 0; i < 4 && (await page.textContent('.t-peoples h3'))?.trim().toLowerCase() !== PEOPLE; i++) {
  await page.click('.t-peoples .nav .arrow:last-child');
  await page.waitForTimeout(600);
}
const shown = (await page.textContent('.t-peoples h3'))?.trim();
await page.click('.t-peoples .nav .t-btn:not(.arrow)');
const pressedAt = await page.evaluate(() => performance.now());
console.log(`pressed "Walk with the ${shown}"`);
await page.waitForFunction(() => window.__mwReady === true);
const readyAt = await page.evaluate(() => performance.now());
console.log(`playable ${((readyAt - pressedAt) / 1000).toFixed(1)} s after the press`);
const race = await page.evaluate(() => window.game?.player?.hero?.look?.race ?? null);
console.log(`hero born a ${race}`);

/** The light as set this frame. */
const light = () => page.evaluate(() => {
  const g = window.game, v = g.view, s = v.sky, r = v.renderer, sc = v.scene ?? s.scene;
  const c = (x) => (x ? [x.r, x.g, x.b].map((n) => +n.toFixed(3)) : null);
  const w = g.wx?.shown ?? {};
  return {
    hour: +s.hour.toFixed(3), exposure: +r.toneMappingExposure.toFixed(3), env: +(sc?.environmentIntensity ?? -1).toFixed(3),
    sun: +(s.sun?.intensity ?? -1).toFixed(3), sunColor: c(s.sun?.color), hemi: +(s.hemi?.intensity ?? -1).toFixed(3), hemiColor: c(s.hemi?.color),
    mist: +(s.mist ?? 0).toFixed(3), weather: Object.fromEntries(['cover', 'density', 'dark', 'sun', 'fog', 'mist', 'rain'].map((k) => [k, +(w[k] ?? 0).toFixed(3)])),
    sheltered: !!s.sheltered,
  };
});
const series = [];
for (let t = 0; t <= SECONDS; t += STEP) {
  const at = await light();
  const file = `t${String(t).padStart(2, '0')}.jpg`;
  await page.screenshot({ path: join(dir, file), type: 'jpeg', quality: 85 });
  series.push({ t, file, ...at });
  console.log(`${String(t).padStart(3)} s ${JSON.stringify(at)}`);
  await page.waitForTimeout(STEP * 1000);
}
const { tasks, gaps } = await page.evaluate(() => ({ tasks: window.__tasks, gaps: window.__gaps }));
const loading = (x) => x.at >= pressedAt && x.at <= readyAt;
const top = (xs) => xs.filter(loading).sort((a, b) => b.ms - a.ms).slice(0, 8).map((x) => `${Math.round(x.ms)} ms at +${((x.at - pressedAt) / 1000).toFixed(1)} s`);
console.log(`while loading: page frames held over 100 ms: ${gaps.filter(loading).length}; longest ${top(gaps).join(', ')}`);
console.log(`while loading: tasks over 50 ms: ${tasks.filter(loading).length}; longest ${top(tasks).join(', ')}`);
const after = (xs) => xs.filter((x) => x.at > readyAt).sort((a, b) => b.ms - a.ms).slice(0, 8).map((x) => `${Math.round(x.ms)} ms at +${((x.at - readyAt) / 1000).toFixed(1)} s`);
console.log(`in the world: frames held over 100 ms: ${gaps.filter((x) => x.at > readyAt).length}; longest ${after(gaps).join(', ')}`);
writeFileSync(join(dir, 'firstlook.json'), JSON.stringify({ people: PEOPLE, race, ready: (readyAt - pressedAt) / 1000, series, gaps, tasks, pressedAt, readyAt, errors }, null, 1));
await browser.close();
server.httpServer.closeAllConnections?.();
await server.close();
const fails = [];
if (race !== RACE) fails.push(`picked the ${PEOPLE}, the hero was born a ${race}`);
for (const e of errors) fails.push(`page error: ${e}`);
for (const f of fails) console.error(`FAIL ${f}`);
console.log(fails.length ? 'firstlook: FAIL' : 'firstlook: ok');
process.exit(fails.length ? 1 : 0);
