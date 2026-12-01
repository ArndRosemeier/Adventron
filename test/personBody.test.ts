import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boneIndex, forward } from '@futuremagic/motion';
import { ACTS, HEAD_ROOM, SKULL, WORK_TOP, actClips, bodyRig, hammerHead, type BodyState, PersonBody, SlideMeter, SnapMeter, bodyYaw, dataTurnRate, toFullPose } from '../src/people/body';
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

/** An anvil spot (facing −z) and the middle of the anvil's face, 0.55 m before it and 0.8 m up. */
const ANVIL = { id: 'hammer', posture: 'stand' as const, x: 3, y: 0, z: 0.5, yaw: 0, work: { x: 3, y: 0.8, z: -0.05 } };

/** The hammer's face (its head's lowest point, near enough) and the head's middle against the skull, model frame. */
function hammerNow(b: PersonBody): { head: number[]; face: number[]; room: number } {
  const sk = b.rig.skeleton, wr = new Float64Array(sk.names.length * 4), wp = new Float64Array(sk.names.length * 3);
  forward(sk, b.pose.rotations, 0, b.pose.root, 0, wr, wp);
  const h = hammerHead(wr, wp, boneIndex(sk, 'hand_r')), head = boneIndex(sk, 'head') * 3;
  return { head: h, face: hammerHead(wr, wp, boneIndex(sk, 'hand_r'), [0, 0, 0], true), room: Math.hypot(h[0] - wp[head], h[1] - wp[head + 1] - SKULL * b.size, h[2] - wp[head + 2]) };
}

test('a body walks onto the anvil spot, faces it, hammers onto the anvil with the hammer in hand, and walks off again', () => {
  const spot = ANVIL;
  let low = Infinity, carried = false;
  const { frames, slide, held, snap, data } = run(14, (t, b) => {
    const at = t < 9;
    if (b.mode === 'act' && b.strike && b.holding) low = Math.min(low, hammerNow(b).face[1] - b.rig.soles);
    if (b.mode === 'walk' && b.holding && t > 0.1 && Math.hypot(b.place.x - 3, b.place.z - 0.5) > 0.3) carried = true;
    return { x: at ? 2.4 : b.place.x + 0.02, y: 0, z: 0.5, yaw: EAST, act: at ? spot : null, hold: 'hammer', want: at ? null : { vx: 1.2, vz: 0, yaw: EAST }, look: { x: 3, y: 0.8, z: -0.3 } };
  });
  const acting = frames.filter((f) => f.mode === 'act');
  assert.ok(acting.length > 120, `goes into the act: ${acting.length} frames`);
  const on = acting[Math.floor(acting.length / 2)];
  assert.ok(Math.hypot(on.x - 3, on.z - 0.5) < 0.05, `on the spot: ${on.x}, ${on.z}`);
  assert.ok(Math.abs(Math.sin((on.yaw - bodyYaw(0)) / 2)) < 0.1, `facing the anvil: ${on.yaw}`);
  const hands = acting.map((f) => f.hand);
  assert.ok(Math.max(...hands) - Math.min(...hands) > 0.15, `the hammer is raised and brought down: ${Math.min(...hands)}..${Math.max(...hands)}`);
  // The face lands on the work on the anvil (its top WORK_TOP over the anvil's face), not in the air over it nor
  // into it.
  assert.ok(low > 0.8 + WORK_TOP - 0.01 && low < 0.8 + WORK_TOP + 0.04, `the hammer's face comes down to ${low.toFixed(3)} m, the work's top is at ${0.8 + WORK_TOP}`);
  assert.ok(!carried, 'the hammer is not carried about');
  assert.equal(frames.at(-1)!.mode, 'walk', 'walks off');
  assert.ok(held.worst < HELD && slide.worst < DOWN, `a planted foot slid ${held.worst.toFixed(3)} m held, ${slide.worst.toFixed(3)} m down`);
  assert.ok(snap.worst < data * 1.5, `snap ${snap.worst.toFixed(1)} rad/s (${snap.where}) against the data's ${data.toFixed(1)}`);
});

test('a short smith\'s raised hammer keeps clear of their head', () => {
  let room = Infinity, lo = Infinity, hi = -Infinity;
  run(9, (_t, b) => {
    if (b.mode === 'act' && b.strike && b.holding) {
      const h = hammerNow(b);
      room = Math.min(room, h.room); lo = Math.min(lo, h.head[1]); hi = Math.max(hi, h.head[1]);
    }
    return { x: 3, y: 0, z: 0.5, yaw: 0, act: ANVIL, hold: 'hammer' };
  }, 0.85);
  assert.ok(hi - lo > 0.4, `raises the hammer: ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  assert.ok(room > HEAD_ROOM - 0.02, `the hammer's head came within ${room.toFixed(2)} m of the head`);
});

test('a body far from its spot keeps to where the game holds it, and never steps into something solid', () => {
  const far = { id: 'sit', posture: 'sit' as const, x: 4, y: 0, z: 0, yaw: EAST };
  const { frames } = run(3, () => ({ x: 0, y: 0, z: 0, yaw: EAST, act: far }));
  assert.ok(frames.every((f) => f.mode === 'walk' && Math.hypot(f.x, f.z) < 0.3), 'stays where the game holds it');
  // A bench across the way from x 0.8 to 1.4: the body walks up to it and stops.
  const shared = synthMotion(), rig = bodyRig(fitted(1));
  const blocked = (x: number, _z: number, r: number) => x + r > 0.8 && x - r < 1.4;
  const body = new PersonBody(shared, rig, { seed: 3, blocked });
  let x = 0;
  for (let t = 0; t < 4; t += DT) {
    x = Math.min(2.5, x + 1.2 * DT);
    body.update(DT, { x, y: 0, z: 0, yaw: EAST, want: { vx: 1.2, vz: 0, yaw: EAST } });
    assert.ok(!blocked(body.place.x, body.place.z, 0.17), `stepped into the bench at ${body.place.x.toFixed(2)}`);
  }
});

test('a body sits down onto a seat and stands up again', () => {
  const seat = { id: 'sit', posture: 'sit' as const, x: 2, y: 0, z: 0, yaw: EAST };
  const { frames, snap, data } = run(12, (t) => ({ x: 1.3, y: 0, z: 0, yaw: EAST, act: t < 8 ? seat : null }));
  const seated = frames.filter((f) => f.mode === 'act');
  assert.ok(seated.length > 60, 'sits');
  const mid = seated[Math.floor(seated.length * 0.6)];
  assert.ok(Math.hypot(mid.x - 2, mid.z) < 0.04, `on the seat: ${mid.x}, ${mid.z}`);
  assert.equal(frames.at(-1)!.mode, 'walk', 'up again');
  assert.ok(snap.worst < data * 1.5, `snap ${snap.worst.toFixed(1)} rad/s (${snap.where}) against the data's ${data.toFixed(1)}`);
});

test('a body the game has gone on without (still getting up) walks after it, never jumping there', () => {
  const seat = { id: 'sit', posture: 'sit' as const, x: 2, y: 0, z: 0, yaw: EAST };
  // Seated, then the game's place is 4 m on at once while the body still stands up; seen, so never put there.
  const { frames } = run(12, (t) => (t < 6 ? { x: 1.3, y: 0, z: 0, yaw: EAST, act: seat } : { x: 6, y: 0, z: 0, yaw: EAST, seen: true }));
  let jump = 0;
  for (let i = 1; i < frames.length; i++) jump = Math.max(jump, Math.hypot(frames[i].x - frames[i - 1].x, frames[i].z - frames[i - 1].z));
  assert.ok(jump < 0.15, `moved ${jump.toFixed(3)} m in a frame`);
  const last = frames.at(-1)!;
  assert.ok(Math.hypot(last.x - 6, last.z) < 0.5, `caught up: ${last.x.toFixed(2)}, ${last.z.toFixed(2)}`);
  // Unseen and far: put there.
  const { frames: put } = run(1, (t) => ({ x: t < 0.5 ? 0 : 20, y: 0, z: 0, yaw: EAST }));
  assert.ok(Math.abs(put.at(-1)!.x - 20) < 0.3, 'put where the game has it');
});

test('getting up from bed is one way out (sitting up, standing, walking off), not back down onto it', () => {
  const bed = { id: 'sleep', posture: 'lie' as const, x: 2, y: 0, z: 0, yaw: EAST, surface: 0.55 };
  // The game holds its place on the bed till the body walks, then goes on its way (as the body scene does).
  let along = 0;
  const modes: string[] = [];
  const { held } = run(22, (t, b) => {
    if (t < 10) return { x: 2, y: 0, z: 0, yaw: EAST, act: bed };
    if (b.mode === 'walk') along += 1.2 * DT;
    if (modes.at(-1) !== b.mode) modes.push(b.mode);
    return { x: 2 - along, y: 0, z: 0, yaw: -EAST, want: { vx: -1.2, vz: 0, yaw: -EAST }, seen: true };
  });
  assert.deepEqual(modes, ['act', 'walk'], `out of bed and away once: ${modes.join(' > ')}`);
  assert.ok(held.worst < HELD, `a held foot slid ${held.worst.toFixed(3)} m`);
});

test('up the steps to a door the body climbs with its own feet, never jumping to the height of the game\'s place', () => {
  // Two steps of 25 cm from x = 2 and x = 2.3 (the game's place leads the body, already up them before it).
  const ground = (x: number) => (x > 2.3 ? 0.5 : x > 2 ? 0.25 : 0);
  const body = new PersonBody(synthMotion(), bodyRig(fitted(1)), { seed: 7, ground: (x) => ground(x) });
  let x = 0, worst = 0, was = 0;
  for (let t = 0; t < 5; t += DT) {
    x = Math.min(4, x + 1.2 * DT);
    body.update(DT, { x, y: ground(x), z: 0, yaw: EAST, want: x < 4 ? { vx: 1.2, vz: 0, yaw: EAST } : null });
    if (t > 0) worst = Math.max(worst, Math.abs(body.place.y - was));
    was = body.place.y;
  }
  assert.ok(worst < 0.04, `rose ${worst.toFixed(3)} m in a frame`);
  assert.ok(Math.abs(body.place.y - 0.5) < 0.01, `up on the top: ${body.place.y.toFixed(3)}`);
});

test('a body gets into bed from the side it comes from, and out on that side again', () => {
  const bed = { id: 'sleep', posture: 'lie' as const, x: 2, y: 0, z: 0, yaw: EAST, surface: 0.55 };
  for (const side of [1, -1]) {
    const { frames } = run(16, (t) => (t < 0.2 ? { x: 2, y: 0, z: 1.2 * side, yaw: EAST } : { x: 2, y: 0, z: 0, yaw: EAST, act: t < 10 ? bed : null }));
    const edge = frames.filter((f) => f.mode === 'act' && f.y > 0.05);
    assert.ok(edge.length > 0, 'up on the bed');
    assert.ok(edge[0].z * side > 0.1, `in from its own side: ${edge[0].z.toFixed(2)}`);
    assert.ok(frames.at(-1)!.z * side > 0.1, `out on that side: ${frames.at(-1)!.z.toFixed(2)}`);
  }
});

test('a body sits on a high seat at its height, and stands back down onto the floor', () => {
  const seat = { id: 'sit', posture: 'sit' as const, x: 2, y: 0, z: 0, yaw: EAST, surface: 0.6 };
  const { frames } = run(12, (t) => ({ x: 1.3, y: 0, z: 0, yaw: EAST, act: t < 8 ? seat : null }));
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
