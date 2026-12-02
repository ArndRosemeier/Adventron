/**
 * The crowd at every distance, seen (`npm run shot:crowd -- [out dir]` after `npm run build` and `npm run packs`,
 * SHOT_GPU=1 on a machine with a GPU; a slow check, docs/CHECKS.md). Muted. For the seed `adventron`, scenes:
 *
 * - `market-noon`: by the market's well at noon, the crowd at its fullest.
 * - `figures-near`: the market at noon with everyone drawn as a crowd figure, however near (to judge the figures).
 * - `market-far-*`: the market seen from 70 m off from four sides, and `town-far` from 160 m.
 * - `inn-evening`: the taproom full at half past seven.
 *
 * For each: a JPEG, the frame interval (median, 95th percentile, share over 33 ms), how many are drawn whole (and at
 * which of Actors' detail levels) and as crowd figures, and how smoothly the whole bodies further than 15 m move: the
 * share of frames in which a walking body's place moved but its right hand did not (a pose held over frames, a
 * stutter: the share of their frames in which they stood still), the main thread's ms a frame on the people, the names over heads and on drawing, and
 * the names shown. Fails on a page error, or
 * when that share is over HELD_MOST.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/crowd';
const only = process.argv[3] ? new RegExp(process.argv[3], 'i') : null;
mkdirSync(dir, { recursive: true });
const HELD_MOST = 0.05;
/** The start town's well for the seed `adventron`. */
const WELL = [156.37, 8524.03];
const gpu = process.env.SHOT_GPU ? '' : '&gl';
const yawTo = (from, to) => (Math.atan2(to[0] - from[0], -(to[1] - from[1])) * 180) / Math.PI;
const from = (dx, dz) => [WELL[0] + dx, WELL[1] + dz];
const view = (at, pitch) => `pos=${at.map((v) => v.toFixed(2)).join(',')}&look=${yawTo(at, WELL).toFixed(1)},${pitch}`;

const SCENES = [
  { name: 'market-noon', query: `hour=12&${view(from(5, 6), -10)}`, settle: 15000 },
  { name: 'figures-near', query: `hour=12&${view(from(5, 6), -10)}`, settle: 15000, allFigures: true },
  // From 70 m off, from four sides (one at least looks down a street at the market).
  ...[[50, 50], [-50, 50], [50, -50], [-50, -50]].map(([dx, dz]) => ({ name: `market-far-${dz < 0 ? 'n' : 's'}${dx < 0 ? 'w' : 'e'}`, query: `hour=12&${view(from(dx, dz), -4)}`, settle: 12000 })),
  { name: 'town-far', query: `hour=12&${view(from(-115, -115), -6)}`, settle: 15000 },
  { name: 'inn-evening', query: 'room=inn&hour=19.5', settle: 15000 },
].filter((s) => !only || only.test(s.name));

const { server, base, browser } = await launch({ headed: !!process.env.SHOT_HEADED });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));
let failed = false;

for (const s of SCENES) {
  await page.goto(`${base}?title=0&seed=adventron&weather=fair&${s.query}${gpu}`);
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  await page.evaluate(() => { for (const e of document.body.children) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.display = 'none'; });
  await page.waitForTimeout(s.settle);
  const file = join(dir, `${s.name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
  if (s.allFigures) await page.evaluate(() => {
    // Everyone a crowd figure, however near (to judge the figures up close): nobody drawn whole, each known stands.
    const P = window.game.people;
    P.weigh = function () { for (const id of [...this.shown.keys(), ...this.loading]) this.unload(id); };
    P.farTier = function (dt, x, z) {
      this.figures.beginFrame(dt);
      for (const [id, k] of this.known) if (Number.isFinite(k.x) && Math.hypot(k.x - x, k.z - z) > 2) this.figures.standFigure(id, k.look, k.x, k.y, k.z, k.yaw + Math.PI, true, k.sitting);
      this.figures.placeFigures(x, z);
    };
  });
  if (s.allFigures) { await page.waitForTimeout(3000); await page.screenshot({ path: file, type: 'jpeg', quality: 88 }); }
  const r = await page.evaluate(() => new Promise((done) => {
    const P = window.game?.people, g = window.game, cam = g?.view?.camera, dts = [], track = new Map(), ms = {};
    // What the main thread spends a frame on the people, and on drawing.
    const wrap = (name, obj, key) => {
      const f = obj?.[key];
      if (typeof f !== 'function' || f.__timed) return;
      const w = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { ms[name] = (ms[name] ?? 0) + performance.now() - t; } };
      w.__timed = true;
      obj[key] = w;
    };
    wrap('people.frame', P, 'frame'); wrap('people.workOut', P, 'workOut'); wrap('people.showBody', P, 'showBody'); wrap('people.farTier', P, 'farTier');
    wrap('render', g?.view?.renderer, 'render');
    // The names over heads (app/nameTags.ts): what they cost, and how many show.
    wrap('names', g?.nameTags, 'overHeads');
    let prev = performance.now(), loads = 0;
    const t0 = prev;
    const step = (now) => {
      dts.push(now - prev); prev = now;
      loads = Math.max(loads, P?.loading?.size ?? 0);
      for (const [id, s] of P?.shown ?? []) {
        if (!s.place?.visible || !cam) continue;
        if (!s.ch.update.__timed) wrap('ch.update', s.ch, 'update');
        const d = Math.hypot(s.place.position.x - cam.position.x, s.place.position.z - cam.position.z);
        if (d < 15 || s.body?.mode !== 'walk') continue;
        // Walking bodies past 15 m: the frames their place stood still in, against all their frames (a body shown
        // only every few frames stands still in the frames between).
        const q = s.place.position, t = track.get(id) ?? { x: q.x, z: q.z, frames: 0, still: 0, way: 0 };
        const m = Math.hypot(q.x - t.x, q.z - t.z);
        t.frames++; t.way += m; if (m < 0.0005) t.still++;
        t.x = q.x; t.z = q.z;
        track.set(id, t);
      }
      if (now - t0 < 10000) requestAnimationFrame(step);
      else {
        dts.sort((a, b) => a - b);
        const n = dts.length, lods = {};
        let whole = 0, frames = 0, still = 0;
        for (const [, s] of P?.shown ?? []) if (s.place?.visible) { whole++; lods[s.lod] = (lods[s.lod] ?? 0) + 1; }
        // (Only those that walked on, at least 0.4 m/s over the watch.)
        for (const t of track.values()) if (t.way / (t.frames * 0.0167) > 0.4) { frames += t.frames; still += t.still; }
        const per = Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, +(v / n).toFixed(2)]));
        done({ names: g?.nameTags?.names ?? null, n, p50: dts[n >> 1], p95: dts[Math.floor(n * 0.95)], over: dts.filter((x) => x > 33).length / n, whole, lods, figures: P?.figures?.count ?? null, moving: frames, held: frames ? still / frames : 0, per, loads });
      }
    };
    requestAnimationFrame(step);
  }));
  const bad = r.held > HELD_MOST;
  failed ||= bad;
  console.log(`${file}: ${r.n} frames, median ${r.p50.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms, ${(100 * r.over).toFixed(1)}% over 33 ms; whole ${r.whole} (levels ${JSON.stringify(r.lods)}), figures ${r.figures}; walking past 15 m: ${(100 * r.held).toFixed(1)}% of ${r.moving} body-frames held${bad ? ' TOO MANY' : ''}; ms a frame ${JSON.stringify(r.per)}; most loading at once ${r.loads}; names shown ${r.names ? `${r.names.length} (${r.names.join(', ')})` : '-'}`);
}

for (const e of errors) console.log(`FAIL page error: ${e}`);
await browser.close();
await server.close();
const ok = !errors.length && !failed;
console.log(ok ? 'crowd: ok' : 'crowd: FAILED');
process.exit(ok ? 0 : 1);
