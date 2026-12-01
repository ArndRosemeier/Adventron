import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boneIndex, forward } from '@futuremagic/motion';
import { Forged, PersonBody, SlideMeter, SnapMeter, WORK_TOP, actOf, anvilTools, bodyRig, dataTurnRate, hammerHead } from '../src/people/body';
import { fitted, synthForge } from './bodySynth';

const DT = 1 / 60;
const EAST = -Math.PI / 2;
/** An anvil spot (facing −z) and the middle of the anvil's face, 0.55 m before it and 0.8 m up. */
const ANVIL = { id: 'hammer', posture: 'stand' as const, x: 3, y: 0, z: 0.5, yaw: 0, work: { x: 3, y: 0.8, z: -0.05 } };

test('the smith\'s captured hammering plays where the build has its clips, the fitted blows where it has not', () => {
  const has = (c: string) => c.startsWith('forge');
  assert.equal(actOf('hammer', 'stand', has).def.loop[0].clip, 'forge hammer');
  assert.notEqual(actOf('hammer', 'stand', () => false).def.loop[0].clip, 'forge hammer');
  assert.notEqual(actOf('hammer', 'stand', (c) => c === 'forge hammer').def.loop[0].clip, 'forge hammer', 'all three clips or none');
});

test('a smith with captured blows takes up the tools, lands each blow on the work, lays them down and walks off', () => {
  const shared = synthForge(), rig = bodyRig(fitted(1));
  const body = new PersonBody(shared, rig, { seed: 5 });
  const sk = rig.skeleton, wr = new Float64Array(sk.names.length * 4), wp = new Float64Array(sk.names.length * 3), hand = boneIndex(sk, 'hand_r');
  const held = new SlideMeter(sk), snap = new SnapMeter(sk);
  let captured = false, low = Infinity, high = -Infinity, strikes = 0, took = Infinity, laid = Infinity, held0 = false;
  const tools = anvilTools(ANVIL, ANVIL.work);
  for (let t = 0; t < 16; t += DT) {
    const at = t < 11;
    body.update(DT, { x: at ? 2.4 : body.place.x + 0.02, y: 0, z: 0.5, yaw: EAST, act: at ? ANVIL : null, hold: 'hammer', want: at ? null : { vx: 1.2, vz: 0, yaw: EAST } });
    held.see(body.pose, body.place, [body.footLocked(0), body.footLocked(1)]);
    snap.see(body.pose, DT);
    const b = body.blows;
    if (b instanceof Forged) { captured = true; strikes = Math.max(strikes, b.strikes); }
    forward(sk, body.pose.rotations, 0, body.pose.root, 0, wr, wp);
    // The hand at the tools as it takes them up and lays them down (world).
    if (!!body.holding !== held0) {
      const c = Math.cos(body.place.yaw), s = Math.sin(body.place.yaw), x = wp[hand * 3], z = wp[hand * 3 + 2], p = tools.hammer.hand;
      const d = Math.hypot(body.place.x + c * x + s * z - p.x, body.place.y + wp[hand * 3 + 1] - rig.soles - p.y, body.place.z - s * x + c * z - p.z);
      if (body.holding) took = Math.min(took, d); else laid = Math.min(laid, d);
      held0 = !!body.holding;
    }
    if (b instanceof Forged && body.working > 0.99 && !b.resting) {
      const face = hammerHead(wr, wp, hand, [0, 0, 0], true), y = face[1] - rig.soles;
      low = Math.min(low, y); high = Math.max(high, y);
    }
  }
  held.close();
  assert.ok(captured, 'plays the captured blows');
  assert.ok(strikes >= 4, `blows land: ${strikes}`);
  assert.ok(low > 0.8 + WORK_TOP - 0.01 && low < 0.8 + WORK_TOP + 0.03, `the face comes down onto the work: ${low.toFixed(3)} m, its top at ${0.8 + WORK_TOP}`);
  assert.ok(high - low > 0.2, `and is raised for each blow: ${low.toFixed(2)}..${high.toFixed(2)}`);
  assert.ok(took < 0.06 && laid < 0.06, `the hand at the hammer on the anvil as it takes it (${took.toFixed(3)} m) and lays it down (${laid.toFixed(3)} m)`);
  assert.equal(body.mode, 'walk', 'walks off');
  assert.equal(body.holding, null, 'without the hammer');
  assert.ok(held.worst < 0.02, `a held foot slid ${held.worst.toFixed(3)} m`);
  assert.ok(snap.worst < dataTurnRate(shared.db) * 1.5, `snap ${snap.worst.toFixed(1)} rad/s (${snap.where})`);
});
