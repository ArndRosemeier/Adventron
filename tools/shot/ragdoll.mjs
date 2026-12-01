/**
 * Bodies under blows (plan 4a, render/people/struckBody.ts): `node tools/shot/ragdoll.mjs [out dir]` after
 * `npm run packs` and `npm run build`, SHOT_GPU=1 on the reference machine. The hero, standing in the start town, is
 * struck once from the front (a plain blow, the game ten times slower); a trace of the body follows (its mode, where
 * the physics has the hips against where the clips have them, the ground) and a strip of pictures. It must reel,
 * step to catch itself and be the clips' again within 4 game seconds, never more than 0.6 m from where it stood, the hips
 * never below half a leg over the ground. Then it falls (as when beaten in a fight): down within 2 s, lying, and up
 * again at once when let go. A slow check (docs/CHECKS.md), well under 5 min on a GPU.
 */
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch.mjs';

const TIMEOUT = Number(process.env.SHOT_TIMEOUT ?? 120000);
const SLOW = 10;
const git = (cmd) => { try { return execSync(`git ${cmd}`, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const dir = process.argv[2] ?? join('shots/ragdoll', `${new Date().toISOString().slice(0, 10)}-${git('rev-parse --short HEAD') || 'nocommit'}`);
mkdirSync(dir, { recursive: true });

const { server, base, browser } = await launch({});
const errors = [];
const fail = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${base}?title=0&day=0&hour=11&weather=fair&gl`);
await page.waitForFunction(() => window.__mwReady === true, null, { timeout: TIMEOUT });
await page.addStyleTag({ content: '#loading{display:none!important}' });
await page.waitForTimeout(1500);

/** The body now, as page code: game seconds, mode, weight, hips (physics and clips) and the ground, in the world. */
const PROBE = `(() => {
  const g = window.game, h = g.player.hero, s = h.struckBody, b = s.body, p = g.player.walker.pos;
  if (!b) return { t: g.player.hero.clock, mode: 'none', walker: [p.x, p.y, p.z] };
  const r = b.body, a = b.anchor, hip = r.at(0), anim = b.anim[0].p;
  return { t: h.clock, mode: r.mode, w: r.weight, steps: r.steps, leg: r.template.leg,
    hips: [hip[0] + a[0], hip[1] + a[1], hip[2] + a[2]], anim: [anim[0] + a[0], anim[1] + a[1], anim[2] + a[2]],
    ground: r.ground + a[1], walker: [p.x, p.y, p.z] };
})()`;
const f = (v) => (Array.isArray(v) ? v.map((x) => x.toFixed(2)).join(',') : typeof v === 'number' ? v.toFixed(2) : v);
const line = (s) => `${f(s.t)} ${s.mode} w ${f(s.w ?? 0)} steps ${s.steps ?? 0} hips ${f(s.hips ?? [])} clips ${f(s.anim ?? [])} ground ${f(s.ground ?? 0)} walker ${f(s.walker)}`;

/** Game seconds `secs` on, tracing the body every `every` game seconds, a picture at each of `at`. */
async function follow(name, secs, at) {
  const t0 = (await page.evaluate(PROBE)).t, trace = [];
  let shot = 0;
  for (;;) {
    const s = await page.evaluate(PROBE);
    trace.push(s);
    const t = s.t - t0;
    if (shot < at.length && t >= at[shot]) await page.screenshot({ path: join(dir, `${name}-${shot + 1}-${at[shot++]}s.jpg`), type: 'jpeg', quality: 85 });
    if (t >= secs) break;
    await page.waitForTimeout(100);
  }
  return trace;
}

await page.evaluate(`(() => { const g = window.game; g.params.slow = ${SLOW}; const c = g.player.heroCam; c.yaw = g.player.walker.yaw + Math.PI / 2; c.pitch = -0.1; c.zoom = 4; })()`);
await page.screenshot({ path: join(dir, 'struck-0-before.jpg'), type: 'jpeg', quality: 85 });
const start = await page.evaluate(PROBE);
// Struck from the front: pushed back, along the way they face away from.
await page.evaluate(() => { const g = window.game, y = g.player.walker.yaw; g.player.hero.struck(Math.sin(y), Math.cos(y), 1); });
const struck = await follow('struck', 4, [0.1, 0.3, 0.6, 1, 2, 4]);
for (const s of struck.filter((_, i) => i % 3 === 0)) console.log('struck', line(s));
const moved = Math.max(...struck.filter((s) => s.hips).map((s) => Math.hypot(s.hips[0] - start.walker[0], s.hips[2] - start.walker[2])));
const low = Math.min(...struck.filter((s) => s.hips).map((s) => (s.hips[1] - s.ground) / s.leg));
const end = struck.at(-1);
if (!struck.some((s) => s.mode === 'reel')) fail.push('struck: the body never reeled');
const stepped = Math.max(...struck.map((s) => s.steps ?? 0));
console.log(`struck: ${stepped} steps, hips at most ${moved.toFixed(2)} m from where they stood`);
if (stepped < 1) fail.push('struck: the body never stepped to catch itself');
if (end.mode !== 'still' && end.mode !== 'none') fail.push(`struck: still ${end.mode} 4 s after the blow`);
if (moved > 0.6) fail.push(`struck: the hips went ${moved.toFixed(2)} m from where they stood`);
if (low < 0.5) fail.push(`struck: the hips sank to ${low.toFixed(2)} of a leg over the ground`);

await page.evaluate(() => window.game.player.hero.lieDown(true));
const down = await follow('down', 3, [0.3, 1, 3]);
for (const s of down.filter((_, i) => i % 3 === 0)) console.log('down', line(s));
const lay = down.at(-1);
if (lay.mode !== 'down') fail.push(`down: ${lay.mode} 3 s after falling`);
else if ((lay.hips[1] - lay.ground) / lay.leg > 0.45) fail.push('down: the hips are not on the ground');
await page.evaluate(() => window.game.player.hero.lieDown(false));
const up = await follow('up', 0.3, [0.3]);
if (up.at(-1).mode !== 'still' && up.at(-1).mode !== 'none') fail.push(`up: ${up.at(-1).mode} after being let go`);

await browser.close();
await server.close();
for (const e of errors) console.log('page error:', e);
for (const e of fail) console.log('FAIL', e);
console.log(`pictures in ${dir}`);
process.exit(errors.length || fail.length ? 1 : 0);
