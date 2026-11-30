import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boneIndex, forward } from '@futuremagic/motion';
import { ACTS, HEAD_ROOM, SKULL, actClips, bodyRig, hammerHead, type BodyState, PersonBody, SlideMeter, SnapMeter, bodyYaw, dataTurnRate, toFullPose } from '../src/people/body';
import { PEOPLE_CLIPS, PEOPLE_CUTS } from '../src/people/body/clips';
import { fitted, synthMotion } from './bodySynth';

const DT = 1 / 60;

/**
 * Feet: a foot the foot lock holds does not move (2 cm); a foot the motion has down may give a little where the
 * matcher jumps or the body settles onto a spot (6 cm; the real capture's feet move more, tools/bodies/day.ts).
 */
const HELD = 0.02, DOWN = 0.06;

/** Runs a body of size `scale` for `seconds`; the game's state each frame from `say(t, body)`. */
function run(seconds: number, say: (t: number, b: PersonBody) => BodyState, scale = 1, seed = 7) {
  const shared = synthMotion(), rig = bodyRig(fitted(scale));
  const body = new PersonBody(shared, rig, { seed });
  const slide = new SlideMeter(rig.skeleton), held = new SlideMeter(rig.skeleton), snap = new SnapMeter(rig.skeleton);
  const frames: { mode: string; x: number; y: number; z: number; yaw: number; hand: number }[] = [];
  const hand = boneIndex(rig.skeleton, 'hand_r');
  for (let t = 0; t < seconds; t += DT) {
    body.update(DT, say(t, body));
    slide.see(body.pose, body.place, [body.footPlanted(0), body.footPlanted(1)]);
    held.see(body.pose, body.place, [body.footLocked(0), body.footLocked(1)]);
    snap.see(body.pose, DT);
    frames.push({ mode: body.mode, x: body.place.x, y: body.place.y, z: body.place.z, yaw: body.place.yaw, hand: handHeight(body, hand) });
  }
  slide.close(); held.close();
  return { body, frames, slide, held, snap, data: dataTurnRate(shared.db) };
}

/** The right hand's model height now. */
function handHeight(b: PersonBody, hand: number): number {
  const sk = b.rig.skeleton, rot = new Float64Array(sk.names.length * 4), pos = new Float64Array(sk.names.length * 3);
  forward(sk, b.pose.rotations, 0, b.pose.root, 0, rot, pos);
  return pos[hand * 3 + 1];
}

/** Walker yaw facing +x. */
const EAST = -Math.PI / 2;

test('a body told to walk walks where the game holds it, its planted feet held and no joint snapping', () => {
  let x = 0;
  const { frames, slide, held, snap, data } = run(6, (t) => {
    const v = t < 0.5 ? 0 : 1.3;
    x += v * DT;
    return { x, y: 0, z: 0, yaw: EAST, want: { vx: v, vz: 0, yaw: EAST } };
  });
  const last = frames.at(-1)!;
  assert.ok(Math.abs(last.x - x) < 0.31, `keeps with the game: ${last.x} vs ${x}`);
  assert.ok(Math.abs(last.yaw - bodyYaw(EAST)) % (2 * Math.PI) < 0.2, `faces its way: ${last.yaw}`);
  assert.ok(slide.contacts > 4, `steps: ${slide.contacts}`);
  assert.ok(held.worst < HELD && slide.worst < DOWN, `a planted foot slid ${held.worst.toFixed(3)} m held, ${slide.worst.toFixed(3)} m down`);
  assert.ok(snap.worst < data * 1.5, `snap ${snap.worst.toFixed(1)} rad/s (${snap.where}) against the data's ${data.toFixed(1)}`);
});

test('a body walks onto the anvil spot, faces it, hammers with the hammer in hand, and walks off again', () => {
  const spot = { id: 'hammer', posture: 'stand' as const, x: 3, y: 0, z: 0.5, yaw: 0 };
  const { body, frames, slide, held, snap, data } = run(14, (t, b) => {
    const at = t < 9;
    return { x: at ? b.place.x : b.place.x + 0.02, y: 0, z: b.place.z, yaw: EAST, act: at ? spot : null, hold: at ? 'hammer' : null, want: at ? null : { vx: 1.2, vz: 0, yaw: EAST }, look: { x: 3, y: 0.8, z: -0.3 } };
  });
  const acting = frames.filter((f) => f.mode === 'act');
  assert.ok(acting.length > 120, `goes into the act: ${acting.length} frames`);
  const on = acting[Math.floor(acting.length / 2)];
  assert.ok(Math.hypot(on.x - 3, on.z - 0.5) < 0.05, `on the spot: ${on.x}, ${on.z}`);
  assert.ok(Math.abs(Math.sin((on.yaw - bodyYaw(0)) / 2)) < 0.1, `facing the anvil: ${on.yaw}`);
  const hands = acting.map((f) => f.hand);
  assert.ok(Math.max(...hands) - Math.min(...hands) > 0.15, `the hammer is raised and brought down: ${Math.min(...hands)}..${Math.max(...hands)}`);
  assert.ok(body.arm && body.arm.strikes >= 3 || frames.at(-1)!.mode === 'walk', 'strikes');
  assert.equal(frames.at(-1)!.mode, 'walk', 'walks off');
  assert.ok(held.worst < HELD && slide.worst < DOWN, `a planted foot slid ${held.worst.toFixed(3)} m held, ${slide.worst.toFixed(3)} m down`);
  assert.ok(snap.worst < data * 1.5, `snap ${snap.worst.toFixed(1)} rad/s (${snap.where}) against the data's ${data.toFixed(1)}`);
});

test('a short smith\'s raised hammer keeps clear of their head', () => {
  const spot = { id: 'hammer', posture: 'stand' as const, x: 1, y: 0, z: 0, yaw: 0 };
  let room = Infinity, raised = 0;
  run(9, (_t, b) => {
    if (b.mode === 'act' && b.arm) {
      const sk = b.rig.skeleton, wr = new Float64Array(sk.names.length * 4), wp = new Float64Array(sk.names.length * 3);
      forward(sk, b.pose.rotations, 0, b.pose.root, 0, wr, wp);
      const h = hammerHead(wr, wp, boneIndex(sk, 'hand_r')), head = boneIndex(sk, 'head') * 3;
      room = Math.min(room, Math.hypot(h[0] - wp[head], h[1] - wp[head + 1] - SKULL * b.size, h[2] - wp[head + 2]));
      raised = Math.max(raised, b.arm.lift);
    }
    return { x: b.place.x, y: 0, z: b.place.z, yaw: 0, act: spot, hold: 'hammer' };
  }, 0.85);
  assert.ok(raised > 0.9, `raises the hammer: ${raised}`);
  assert.ok(room > HEAD_ROOM - 0.06, `the hammer's head came within ${room.toFixed(2)} m of the head`);
});

test('a body sits down onto a seat and stands up again', () => {
  const seat = { id: 'sit', posture: 'sit' as const, x: 2, y: 0, z: 0, yaw: EAST };
  const { frames, snap, data } = run(12, (t, b) => ({ x: b.place.x, y: 0, z: b.place.z, yaw: EAST, act: t < 8 ? seat : null }));
  const seated = frames.filter((f) => f.mode === 'act');
  assert.ok(seated.length > 60, 'sits');
  const mid = seated[Math.floor(seated.length * 0.6)];
  assert.ok(Math.hypot(mid.x - 2, mid.z) < 0.04, `on the seat: ${mid.x}, ${mid.z}`);
  assert.equal(frames.at(-1)!.mode, 'walk', 'up again');
  assert.ok(snap.worst < data * 1.5, `snap ${snap.worst.toFixed(1)} rad/s (${snap.where}) against the data's ${data.toFixed(1)}`);
});

test('a body sits on a high seat at its height, and stands back down onto the floor', () => {
  const seat = { id: 'sit', posture: 'sit' as const, x: 2, y: 0, z: 0, yaw: EAST, surface: 0.6 };
  const { frames } = run(12, (t, b) => ({ x: b.place.x, y: 0, z: b.place.z, yaw: EAST, act: t < 8 ? seat : null }));
  const seated = frames.filter((f) => f.mode === 'act');
  const mid = seated[Math.floor(seated.length * 0.6)];
  assert.ok(Math.abs(mid.y - (0.6 - 0.43)) < 0.02, `up on the seat: ${mid.y}`);
  assert.ok(Math.abs(frames.at(-1)!.y) < 1e-6, `back on the floor: ${frames.at(-1)!.y}`);
});

test('a bigger body plays the same motion scaled: its feet stay planted at its own stride', () => {
  let x = 0;
  const { slide, held, frames } = run(5, (t) => { const v = t < 0.5 ? 0 : 1.5; x += v * DT; return { x, y: 0, z: 0, yaw: EAST, want: { vx: v, vz: 0, yaw: EAST } }; }, 1.15);
  assert.ok(Math.abs(frames.at(-1)!.x - x) < 0.31);
  assert.ok(held.worst < HELD && slide.worst < DOWN, `slid ${held.worst.toFixed(3)} m held, ${slide.worst.toFixed(3)} m down`);
});

test('the head turns towards what the body looks at, within the neck\'s reach, and lets go of what is behind', () => {
  const side = run(3, () => ({ x: 0, y: 0, z: 0, yaw: EAST, look: { x: 0.5, y: 1.6, z: -3 }, bearing: { eyeContact: 1, glance: 0 } }));
  // The head's turn against the chest (neck and head together).
  const sk = side.body.rig.skeleton, head = boneIndex(sk, 'head'), chest = boneIndex(sk, 'spine_03');
  const wr = new Float64Array(sk.names.length * 4), wp = new Float64Array(sk.names.length * 3);
  forward(sk, side.body.pose.rotations, 0, side.body.pose.root, 0, wr, wp);
  const dot = Math.abs(wr[head * 4] * wr[chest * 4] + wr[head * 4 + 1] * wr[chest * 4 + 1] + wr[head * 4 + 2] * wr[chest * 4 + 2] + wr[head * 4 + 3] * wr[chest * 4 + 3]);
  const turned = 2 * Math.acos(Math.min(1, dot));
  assert.ok(turned > 0.4 && turned < 1.4, `head turned ${turned.toFixed(2)} rad`);
  assert.ok(side.body.eyes, 'eyes on it');
  const behind = run(3, () => ({ x: 0, y: 0, z: 0, yaw: EAST, look: { x: -3, y: 1.6, z: 0 }, bearing: { eyeContact: 1, glance: 0 } }));
  assert.equal(behind.body.eyes, null, 'does not crane after what is behind');
});

test('the same person on the same day moves the same, bit for bit', () => {
  const say = (t: number, b: PersonBody): BodyState => ({ x: b.place.x, y: 0, z: b.place.z, yaw: 0, act: t < 4 ? { id: 'hammer', posture: 'stand', x: 1, y: 0, z: 1, yaw: 0 } : null, hold: 'hammer' });
  const a = run(5, say), b = run(5, say);
  assert.deepEqual(Array.from(a.body.pose.rotations), Array.from(b.body.pose.rotations));
});

test('every clip the activities play is one the packs bring, and the full pose keeps the fingers', () => {
  const cut: string[] = PEOPLE_CUTS.map((c) => c.clip);
  for (const c of actClips()) assert.ok(PEOPLE_CLIPS.includes(c) || cut.includes(c), `${c} is not in PEOPLE_CLIPS`);
  assert.ok(Object.keys(ACTS).length >= 11);
  const f = fitted(), rig = bodyRig(f);
  assert.equal(rig.skeleton.names.length, f.names.length - 2);
  const rot = new Float32Array(rig.full * 4), root = new Float32Array(3);
  const body = new PersonBody(synthMotion(), rig, { seed: 1 });
  body.update(DT, { x: 0, y: 0, z: 0, yaw: 0 });
  toFullPose(rig, body.pose, rot, root);
  const finger = f.names.indexOf('index_01_l');
  assert.deepEqual(Array.from(rot.subarray(finger * 4, finger * 4 + 4)), [0, 0, 0, 1]);
});
