/**
 * The rooms one walks into, and the camera in them (Arnd: the inn felt crammed, the camera wacky indoors): `node
 * tools/shot/rooms.mjs [out dir]` after `npm run build` and `npm run packs`, SHOT_GPU=1 on a machine with a GPU. For each
 * of ROOMS (default the inn and the smithy) of the start town of the seed `adventron`, at HOUR (default 20): the hero
 * just inside the door; pictures from behind the hero looking in, round the room, and down from high; then the camera
 * is swung right round the hero at three pitches and every frame measured: how far it is from the head, whether
 * the hero is drawn, and how much that distance jumps from one frame to the next.
 * Checks: no page errors; the hero starts inside; the camera never jumps more than JUMP m between frames for each degree the view turned in that frame while it swings (it popped into the
 * hero's eyes by a wall) and never shakes back and forth; the hero stays in view (not pulled into first person) in at least 90 % of
 * the frames. SEEDS (default adventron) picks the worlds; QUERY adds to the page's query (`&roomday=0.1,0.6,0.6`); last, a picture of the front from a few steps before the door. JPEGs into `<out dir>` (default `shots/rooms/`). Muted. A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/rooms';
mkdirSync(dir, { recursive: true });
const ROOMS = (process.env.ROOMS ?? 'inn,smithy').split(',');
/** The worlds (seeds) looked at: a new game draws a fresh one, so a few besides the docs' own. */
const SEEDS = (process.env.SEEDS ?? 'adventron').split(',');
const HOUR = Number(process.env.HOUR ?? 20);
/**
 * The most the camera's distance from the head may change between two frames of a steady swing (m): a wall met at a
 * slant brings it in fast, but never by a pop of metres (before the fix: 5.6 m, into first person).
 */
const JUMP = 0.6;

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [], fails = [];
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));

for (const seed of SEEDS) for (const room of ROOMS) {
  const at = seed === 'adventron' ? room : `${seed}-${room}`;
  await page.goto(`${base}?title=0&seed=${seed}&hour=${HOUR}&weather=fair&room=${room}${process.env.SHOT_GPU ? '' : '&gl'}${process.env.QUERY ?? ''}`);
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  await page.evaluate(() => { for (const e of document.body.children) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.display = 'none'; });
  // (The people settle: those come into view take up what they do.)
  await page.waitForTimeout(10000);
  let from = null;
  const shoot = async (name) => {
    const file = join(dir, `${at}-${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    // (Where the hero stands, and whether the eye is in the room: a hero pushed out into the doorway leaves the room's camera.)
    const s = await page.evaluate(() => { const w = window.game.player.walker, c = window.game.view.camera; return { x: w.pos.x, z: w.pos.z, up: c.position.y - w.pos.y, inside: window.game.view.sky.sheltered }; });
    from ??= s;
    console.log(`${file}  hero moved ${Math.hypot(s.x - from.x, s.z - from.z).toFixed(2)} m, camera ${s.up.toFixed(2)} m over the feet, eye ${s.inside ? 'inside' : 'OUTSIDE'}`);
  };
  await shoot('in');
  // (In the room, not left outside: a world whose towns have no such house, or a start that missed it.)
  if (!(await page.evaluate(() => window.game.view.sky.sheltered))) fails.push(`${at}: the hero did not start inside the ${room}`);
  const base0 = await page.evaluate(() => window.game.player.heroCam.yaw);
  for (const [name, turn, pitch, zoom] of [['left', 1.6, -0.25, 6], ['back', Math.PI, -0.25, 6], ['right', -1.6, -0.25, 6], ['down', 0.5, -0.9, 8], ['up', 0.5, 0.35, 5]]) {
    await page.evaluate(([y, p, z]) => { const c = window.game.player.heroCam; c.yaw = y; c.pitch = p; c.zoom = z; }, [base0 + turn, pitch, zoom]);
    await page.waitForTimeout(1500);
    await shoot(name);
  }
  // The swing: each pitch once round in 6 s (a brisk turn of the mouse), measured each frame.
  const m = await page.evaluate(async (y0) => {
    const g = window.game, c = g.player.heroCam, cam = g.view.camera, w = g.player.walker;
    const out = [];
    for (const pitch of [-0.2, -0.6, 0.2]) {
      c.pitch = pitch; c.zoom = 6;
      const t0 = performance.now();
      let last = null, worst = 0, perDeg = 0, seen = 0, n = 0, prev = 0, shakes = 0, lastYaw = c.yaw, where = '';
      await new Promise((done) => {
        const step = () => {
          const t = (performance.now() - t0) / 6000;
          c.yaw = y0 + t * 2 * Math.PI;
          const head = { x: w.pos.x, y: w.pos.y + 1.6, z: w.pos.z };
          const d = Math.hypot(cam.position.x - head.x, cam.position.y - head.y, cam.position.z - head.z);
          if (last !== null && n > 5) {
            const step = d - last;
            worst = Math.max(worst, Math.abs(step));
            // (Per degree the view turned that frame, at least one: a slow frame turns further and may move further.)
            const k = Math.abs(step) / Math.max(1, (Math.abs(c.yaw - lastYaw) * 180) / Math.PI);
            if (k > perDeg) { perDeg = k; where = `${Math.round(t * 360)}° round, ${last.toFixed(2)} -> ${d.toFixed(2)} m from the head`; }
            // Jitter: the distance going one way and straight back the next frame.
            if (Math.abs(step) > 0.05 && Math.abs(prev) > 0.05 && Math.sign(step) !== Math.sign(prev)) shakes++;
            prev = step;
          }
          last = d; lastYaw = c.yaw; n++;
          if (!c.firstPerson) seen++;
          if (t < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
      out.push({ pitch, frames: n, worst: +worst.toFixed(3), perDeg: +perDeg.toFixed(3), where, seen: +(seen / n).toFixed(2), shakes });
    }
    return out;
  }, base0);
  // From the street: a few steps before the door, looking at the front (the shell, the door, the sign, what stands by).
  await page.evaluate((kind) => {
    const g = window.game, w = g.player.walker;
    let best = null;
    for (const t of g.terrain.towns) for (const b of t.plan.buildings) {
      if (b.kind !== kind) continue;
      const d = Math.hypot(b.cx - w.pos.x, b.cz - w.pos.z);
      if (!best || d < best.d) best = { b, d };
    }
    const b = best.b, dx = b.door[0] - b.cx, dz = b.door[1] - b.cz, d = Math.hypot(dx, dz);
    const x = b.door[0] + (dx / d) * 7, z = b.door[1] + (dz / d) * 7;
    g.player.goTo([x, z], [(-Math.atan2(dx, dz) * 180) / Math.PI, -4]);
  }, room);
  await page.waitForTimeout(4000);
  await page.evaluate(() => { const c = window.game.player.heroCam; c.zoom = 7; c.pitch = -0.15; });
  await page.waitForTimeout(1500);
  await shoot('front');
  for (const r of m) {
    console.log(`${at} swing pitch ${r.pitch}: ${r.frames} frames, biggest step ${r.worst} m (${r.perDeg} m per degree turned, at ${r.where}), ${r.shakes} shakes, hero in view ${Math.round(r.seen * 100)} %`);
    if (r.shakes > 2) fails.push(`${at}: the camera shook back and forth ${r.shakes} times at pitch ${r.pitch}`);
    if (r.perDeg > JUMP) fails.push(`${at}: the camera jumped ${r.perDeg} m for a degree of turn at pitch ${r.pitch}`);
    if (r.seen < 0.9) fails.push(`${at}: the hero was in view in only ${Math.round(r.seen * 100)} % of the frames at pitch ${r.pitch}`);
  }
}

for (const e of errors) console.log(`FAIL page error: ${e}`);
for (const f of fails) console.log(`FAIL ${f}`);
await browser.close();
await server.close();
const bad = errors.length + fails.length;
console.log(bad ? 'rooms: FAILED' : 'rooms: ok');
process.exit(bad ? 1 : 0);
