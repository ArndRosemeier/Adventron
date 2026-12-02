/**
 * Walking over the bridges and the townsfolk keeping out of the water (a slow check, run by hand on a machine with a
 * GPU; docs/CHECKS.md): `node tools/shot/bridges.mjs [out dir]` after `npm run build`, SHOT_GPU=1. The hero is set
 * watches the people near the start for a minute: none stands in a brook or river where no bridge is. Then the hero is
 * set 4 m before each end of the bridges nearest the start (up to BRIDGES_MOST) and holds W along the deck, both ways:
 * he has to come out past the far end, never held at an end (no jump). JPEGs of the first bridge into `<out dir>` (default
 * `shots/bridges/<date>-<commit>/`). Muted (launch.mjs).
 */
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const MOST = Number(process.env.BRIDGES_MOST ?? 4);
const gl = process.env.SET_GL !== '0' && !process.env.SHOT_GPU;
const git = (cmd) => { try { return execSync(`git ${cmd}`, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const dir = process.argv[2] ?? join('shots/bridges', `${new Date().toISOString().slice(0, 10)}-${git('rev-parse --short HEAD') || 'nocommit'}`);
mkdirSync(dir, { recursive: true });

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
await page.goto(`${base}?seed=adventron&title=0&hour=11&weather=clear${gl ? '&gl' : ''}`);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
await page.addStyleTag({ content: '#loading{display:none!important}' });
await page.waitForTimeout(12000);
await page.click('canvas', { position: { x: 640, y: 360 } }).catch(() => {});

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL ${line}`); };
const shoot = async (name) => {
  const file = join(dir, `${name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 88, timeout: TIMEOUT });
  console.log(file);
};

// First, by the start (before the hero walks off to the bridges): the people near for a minute, every half second: none in the water where no bridge carries one over.
const wading = await page.evaluate(() => new Promise((done) => {
  const g = window.game, P = g.people, seen = new Map();
  let looks = 0;
  const t0 = performance.now();
  const tick = () => {
    const h = g.player.walker.pos;
    for (const [id, k] of P.known ?? []) {
      if (!Number.isFinite(k.x) || Math.hypot(k.x - h.x, k.z - h.z) > 400) continue;
      looks++;
      const town = g.terrain.towns.find((t) => t.near(k.x, k.z, 0));
      if (town?.unbridged(k.x, k.z, -0.25)) seen.set(id, `${id} at ${k.x.toFixed(1)}, ${k.z.toFixed(1)}`);
    }
    if (performance.now() - t0 < 60000) setTimeout(tick, 500); else done({ looks, wading: [...seen.values()] });
  };
  tick();
}));
console.log(`people looked at ${wading.looks} times, in the water: ${wading.wading.length ? wading.wading.join('; ') : 'nobody'}`);
if (!wading.looks) fail('nobody near to watch');
if (wading.wading.length) fail(`in the water: ${wading.wading.join('; ')}`);
const bridges = await page.evaluate((most) => {
  const g = window.game, p = g.player.walker.pos;
  return g.terrain.bridges.list
    .map((b) => ({ id: b.id, x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, d: Math.hypot(b.x - p.x, b.z - p.z) }))
    .sort((a, b) => a.d - b.d).slice(0, most);
}, MOST);
console.log(`bridges nearest the start: ${bridges.map((b) => `${b.id} (${Math.round(b.d)} m)`).join(', ')}`);
if (!bridges.length) fail('no bridge');

for (const [i, b] of bridges.entries()) {
  for (const dir of [1, -1]) {
    const r = await page.evaluate(([b, dir]) => {
      const p = window.game.player, w = p.walker, L = Math.hypot(b.x1 - b.x0, b.z1 - b.z0), ux = (b.x1 - b.x0) / L, uz = (b.z1 - b.z0) / L;
      const [sx, sz] = dir > 0 ? [b.x0, b.z0] : [b.x1, b.z1];
      w.place(sx - dir * ux * 4, sz - dir * uz * 4);
      w.vel?.set?.(0, 0, 0);
      w.yaw = Math.atan2(-dir * ux, -dir * uz);
      p.heroCam.yaw = w.yaw + 1.2; p.heroCam.pitch = 0.15; p.heroCam.zoom = 6;
      return { L, ux, uz };
    }, [b, dir]);
    // (The camera follows the hero's back after a moment; the heading is the walker's.)
    await page.evaluate(() => { const p = window.game.player; p.heroCam.yaw = p.walker.yaw; });
    await page.keyboard.down('KeyW');
    let along = -4, y = 0, top = -Infinity;
    for (let t = 0; t < 60 && along < r.L + 2; t++) {
      await page.waitForTimeout(250);
      const s = await page.evaluate(([b, dir]) => { const q = window.game.player.walker.pos; return { x: q.x, y: q.y, z: q.z, at: dir > 0 ? (q.x - b.x0) * (b.x1 - b.x0) + (q.z - b.z0) * (b.z1 - b.z0) : (q.x - b.x1) * (b.x0 - b.x1) + (q.z - b.z1) * (b.z0 - b.z1) }; }, [b, dir]);
      along = s.at / r.L; y = s.y; top = Math.max(top, s.y);
      if (i === 0 && dir === 1 && t === 8) { await page.keyboard.up('KeyW'); await page.evaluate(() => { const p = window.game.player; p.heroCam.yaw = p.walker.yaw + 1.3; }); await page.waitForTimeout(800); await shoot(`0-${b.id.replace(/[^a-z0-9]+/gi, '_')}-on-deck`); await page.keyboard.down('KeyW'); }
    }
    await page.keyboard.up('KeyW');
    const ok = along >= r.L + 2;
    console.log(`${b.id} ${dir > 0 ? 'forth' : 'back'}: ${ok ? 'over' : `held at ${along.toFixed(1)} of ${r.L.toFixed(1)} m`} (top ${top.toFixed(2)}, end ${y.toFixed(2)})`);
    if (!ok) fail(`${b.id} ${dir > 0 ? 'forth' : 'back'}: held at ${along.toFixed(1)} of ${r.L.toFixed(1)} m`);
  }
}

for (const e of errors) fail(`page error: ${e}`);
await browser.close();
await server.close();
console.log(failed ? 'bridges: FAILED' : 'bridges: ok');
process.exit(failed ? 1 : 0);
