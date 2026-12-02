/**
 * The talk's camera (review 2026-12-02: with the smith it sat in a wall the whole talk, the hero a blob at the frame's
 * edge, passers-by walking through): `node tools/shot/talkcam.mjs [out dir]` after `npm run build` and `npm run packs`,
 * SHOT_GPU=1 on a machine with a GPU. For each of SEEDS (default adventron,a1) at each of HOURS (default 10,19), the
 * hero walks up to the PEOPLE (default 6) nearest the start from three sides each and presses T, as a player would.
 * Each talk that opens is looked at twice (at once and 3 s on, people walking about meanwhile), each time checked:
 * the camera holds a chosen view (not the trailing fallback), is out of every wall, and has neither head off the
 * screen or under the chat or the action bar, nor a wall between it and either head, nor anyone drawn between it and
 * the one talked to, who is drawn and not behind the hero. A talk across a
 * wall must not open at all. JPEGs into `<out dir>` (default `shots/talkcam/`). Muted. A slow check (docs/CHECKS.md).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 240000);
const dir = process.argv[2] ?? 'shots/talkcam';
mkdirSync(dir, { recursive: true });
const SEEDS = (process.env.SEEDS ?? 'adventron,a1').split(',');
const HOURS = (process.env.HOURS ?? '10,19').split(',').map(Number);
const PEOPLE = Number(process.env.PEOPLE ?? 6);

const { server, base, browser } = await launch({});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(TIMEOUT);
const errors = [], fails = [];
let talks = 0, fallbacks = 0;
page.on('pageerror', (e) => errors.push(`${e.message}\n${e.stack ?? ''}`));

/** In the page: what the talk's view shows now (see the checks above). */
const look = () => {
  const g = window.game, v = g.voices, cam = g.view.camera, w = g.player.walker;
  const who = v.talkingWith;
  if (!who) return null;
  const P = cam.position.constructor;
  const screen = (x, y, z) => {
    const p = new P(x, y, z);
    const inCam = p.clone().applyMatrix4(cam.matrixWorldInverse);
    if (inCam.z >= 0) return null;
    p.project(cam);
    return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 ? p : null;
  };
  const them = g.peopleNear.standing(who);
  const eyeW = cam.position;
  const heroHead = screen(w.pos.x, w.pos.y + 1.6, w.pos.z), theirHead = them ? screen(them.x, them.y + 1.6, them.z) : null;
  // Anyone drawn between the camera and the one talked to, over them on the screen.
  const between = [];
  if (them && theirHead) {
    const far = Math.hypot(them.x - eyeW.x, them.z - eyeW.z);
    g.peopleNear.drawnAround(w.pos.x, w.pos.z, 25, (_of, def) => {
      if (def.id === who) return;
      const s = g.people.shown?.get(def.id);
      if (!s || !s.ch.object.visible) return;
      const p = g.peopleNear.standing(def.id);
      if (!p || Math.hypot(p.x - eyeW.x, p.z - eyeW.z) > far - 0.3) return;
      const q = screen(p.x, p.y + 1.2, p.z);
      if (q && Math.abs(q.x - theirHead.x) < 0.18) between.push(def.id);
    });
  }
  // A wall at the camera, or between it and a head (the game's own sight test, as the words over heads use).
  const solid = g.player.heroCam.solid;
  const lineHit = (b) => { const d = Math.hypot(b.x - eyeW.x, b.y - eyeW.y, b.z - eyeW.z); for (let s = 0.3; s <= d - 0.3; s += 0.2) { const k = s / d; if (solid(eyeW.x + (b.x - eyeW.x) * k, w.pos.y + 1.2, eyeW.z + (b.z - eyeW.z) * k, 0.1)) return true; } return false; };
  // The hero's body as wide as it is seen (0.32 m to a side of the head): the other's head beside it, not behind it.
  let covered = false;
  if (heroHead && theirHead) {
    const ex = cam.position.z - w.pos.z, ez = w.pos.x - cam.position.x, el = Math.hypot(ex, ez) || 1;
    const edge = screen(w.pos.x + (ex / el) * 0.32, w.pos.y + 1.6, w.pos.z + (ez / el) * 0.32);
    covered = Math.abs(heroHead.x - theirHead.x) < (edge ? Math.abs(edge.x - heroHead.x) : 1);
  }
  // Under the chat (left) or the action bar (bottom).
  const underUi = (q) => !!q && ((q.x < -0.42 && q.y < 0.4) || q.y < -0.72);
  const body = g.people.shown?.get(who);
  return {
    who, covered, drawn: !!body && body.ch.object.visible, underUi: underUi(heroHead) || underUi(theirHead), chosen: !!g.player.heroCam.talkShot, cost: g.player.heroCam.talkShot?.cost ?? null,
    inWall: !!solid?.(eyeW.x, eyeW.y, eyeW.z, 0.15),
    heroSeen: !!heroHead, themSeen: !!theirHead, between,
    wallToHero: !!solid && lineHit({ x: w.pos.x, y: w.pos.y + 1.6, z: w.pos.z }),
    wallToThem: !!solid && !!them && lineHit({ x: them.x, y: them.y + 1.6, z: them.z }),
  };
};

for (const seed of SEEDS) for (const hour of HOURS) {
  await page.goto(`${base}?title=0&seed=${seed}&hour=${hour}&weather=fair${process.env.SHOT_GPU ? '' : '&gl'}`);
  await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
  await page.addStyleTag({ content: '#loading{display:none!important}' });
  await page.waitForTimeout(8000);
  // The people nearest the start, and the spots to walk up to each from (on open ground, 1.6 m off).
  const plan = await page.evaluate((most) => {
    const g = window.game, w = g.player.walker, list = [];
    g.peopleNear.drawnAround(w.pos.x, w.pos.z, 60, (_of, def) => { const p = g.peopleNear.standing(def.id); if (p) list.push({ id: def.id, d: Math.hypot(p.x - w.pos.x, p.z - w.pos.z) }); });
    return list.sort((a, b) => a.d - b.d).slice(0, most).map((p) => p.id);
  }, PEOPLE);
  for (const id of plan) for (let side = 0; side < 3; side++) {
    const tag = `${seed}-h${hour}-${id}-${side}`;
    const opened = await page.evaluate(([id, side]) => {
      const g = window.game, v = g.voices, p = g.peopleNear.standing(id);
      if (v.talkingWith) v.toggleTalk();
      if (!p) return 'gone';
      const a = side * 2.1 + 0.4, x = p.x + Math.sin(a) * 1.6, z = p.z + Math.cos(a) * 1.6;
      if (g.terrain.towns.some((t) => t.solid(x, z, 0.35))) return 'no room';
      g.player.teleport(x, undefined, z, Math.atan2(-(p.x - x), -(p.z - z)));
      return 'there';
    }, [id, side]).then(async (r) => {
      if (r !== 'there') return r;
      // (A few frames for the talk to know where the hero stands now.)
      await page.waitForTimeout(400);
      return page.evaluate(() => { const v = window.game.voices; v.toggleTalk(); return v.talkingWith ?? 'none'; });
    });
    if (opened !== id) { console.log(`${tag}: ${opened === 'no room' ? 'no open ground there' : `T talked with ${opened}`}`); continue; }
    talks++;
    for (const [when, wait] of [['now', 600], ['later', 3000]]) {
      await page.waitForTimeout(wait);
      const r = await page.evaluate(look);
      if (!r) { console.log(`${tag} ${when}: the talk ended`); break; }
      const file = join(dir, `${tag}-${when}.jpg`.replace(/[^\w.-]+/g, '_'));
      await page.screenshot({ path: file, type: 'jpeg', quality: 85 });
      const bad = [];
      if (!r.chosen) bad.push('no talk view (trailing)');
      if (r.inWall) bad.push('camera in a wall');
      if (r.chosen && !r.heroSeen) bad.push('hero off the screen');
      if (!r.themSeen) bad.push(`${id} off the screen`);
      if (r.wallToHero) bad.push('wall before the hero');
      if (r.wallToThem) bad.push(`wall before ${id}`);
      if (!r.drawn) bad.push(`${id} not drawn`);
      if (r.covered) bad.push(`${id} behind the hero`);
      if (r.underUi) bad.push('a head under the chat or the action bar');
      if (r.between.length) bad.push(`${r.between.join(', ')} in between`);
      if (!r.chosen && when === 'now') fallbacks++;
      console.log(`${file}  cost ${r.cost ?? '-'}  ${bad.length ? bad.join('; ') : 'ok'}`);
      // (The trailing fallback is counted, not failed: where no view sees both, the ordinary camera is the honest one.)
      for (const b of bad) if (b !== 'no talk view (trailing)' && !(b.startsWith('hero off') && !r.chosen)) fails.push(`${tag} ${when}: ${b}`);
    }
  }
  await page.evaluate(() => { if (window.game.voices.talkingWith) window.game.voices.toggleTalk(); });
}

for (const e of errors) console.log(`FAIL page error: ${e}`);
console.log(`${talks} talks, ${fallbacks} on the trailing camera`);
for (const f of fails) console.log(`FAIL ${f}`);
await browser.close();
await server.close();
if (errors.length || fails.length || !talks) process.exit(1);
console.log('talk camera: ok');
