/**
 * Motion capture in BVH onto the Actors human skeleton, for `npm run packs` (tools/packs/forge.mjs): a take read,
 * its joints' world turns taken from their rest (every channel at zero, which is how a BVH's offsets are laid out),
 * brought into Actors' frame (metres, +Y up, +Z forward) and written as an Actors clip (`ClipDef` bones, refDirs, the
 * hips' place in hip heights: what @actors/core's Retargeter plays and src/people/body/pack.ts loads). Which joint
 * drives which Actors bone is a map; the Unreal mannequin's is `MANNEQUIN`. Pure (no files).
 *
 * (Actors' own importer reads BVH for the CMU library: tools/import-makehuman/src/bvh.ts and cmu.ts, a tool, not a
 * package; a general "BVH with a bone map" belongs in @actors/core, and this one goes when it is there.)
 */
import { normalize, quatAxisAngle, quatConjugate, quatMul } from '@actors/core';

/** A take: its joints (parent before child), frames per second, frames and every channel's value, frame after frame. */
export function parseBvh(text) {
  const t = text.split(/\s+/).filter(Boolean), joints = [], stack = [];
  let i = 0, channels = 0;
  while (t[i] !== 'MOTION') {
    if (i >= t.length) throw new Error('bvh: no MOTION section');
    const k = t[i++];
    if (k === 'ROOT' || k === 'JOINT') joints.push({ name: t[i++], parent: stack.length ? stack[stack.length - 1] : -1, offset: [0, 0, 0], channels: [], start: 0, end: null });
    else if (k === '{') stack.push(joints.length - 1);
    else if (k === '}') stack.pop();
    else if (k === 'OFFSET') joints[joints.length - 1].offset = [+t[i++], +t[i++], +t[i++]];
    else if (k === 'CHANNELS') {
      const n = +t[i++], j = joints[joints.length - 1];
      j.start = channels; j.channels = t.slice(i, i + n); i += n; channels += n;
    } else if (k === 'End') {
      // "End Site { OFFSET x y z }": the joint on top of the stack owns it.
      i += 3;
      joints[stack[stack.length - 1]].end = [+t[i++], +t[i++], +t[i++]];
      i++;
    }
  }
  i += 2;
  const declared = +t[i++];
  i += 2;
  const frameTime = +t[i++];
  const frames = Math.min(declared, Math.floor((t.length - i) / Math.max(1, channels)));
  const values = new Float64Array(frames * channels);
  for (let k = 0; k < values.length; k++) values[k] = +t[i + k];
  return { joints, fps: Math.round(1 / frameTime), frames, values, channels };
}

const AXIS = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };

export function rotate(q, v) {
  const p = quatMul(quatMul(q, [v[0], v[1], v[2], 0]), quatConjugate(q));
  return [p[0], p[1], p[2]];
}

/**
 * Every joint's world turn and place in frame `f` (-1: the rest, every channel at zero). A joint's own position
 * channels place it under its parent when it has them (the mannequin's takes move a bone's length a little), its
 * offset otherwise.
 */
export function posed(bvh, f) {
  const rot = [], pos = [];
  for (const j of bvh.joints) {
    let local = [0, 0, 0, 1];
    const at = [...j.offset];
    if (f >= 0) {
      const row = f * bvh.channels + j.start;
      j.channels.forEach((ch, k) => {
        const v = bvh.values[row + k];
        if (ch.endsWith('rotation')) local = quatMul(local, quatAxisAngle(AXIS[ch[0]], (v * Math.PI) / 180));
        else at['XYZ'.indexOf(ch[0])] = v;
      });
    }
    if (j.parent < 0) { rot.push(local); pos.push(at); continue; }
    const o = rotate(rot[j.parent], at), pp = pos[j.parent];
    rot.push(quatMul(rot[j.parent], local));
    pos.push([pp[0] + o[0], pp[1] + o[1], pp[2] + o[2]]);
  }
  return { rot, pos };
}

/**
 * The Unreal mannequin (UE5's SK_Mannequin: five spine bones, two neck bones, twist bones) onto Actors' human:
 * [Actors bone, mannequin joint, the joint its bone points to]. Actors' spine has three bones over the same length:
 * each takes the mannequin's bone over the same stretch of the back (spine_03, the chest, the one the collarbones hang
 * from). The twist bones and the fingers are left out (the body's skeleton has no fingers: src/people/body/rig.ts).
 */
export const MANNEQUIN = [
  ['pelvis', 'pelvis', 'spine_01'], ['spine_01', 'spine_02', 'spine_03'], ['spine_02', 'spine_03', 'spine_04'],
  ['spine_03', 'spine_05', 'neck_01'], ['neck_01', 'neck_01', 'head'], ['head', 'head', null],
  ...['l', 'r'].flatMap((s) => [
    [`clavicle_${s}`, `clavicle_${s}`, `upperarm_${s}`], [`upperarm_${s}`, `upperarm_${s}`, `lowerarm_${s}`],
    [`lowerarm_${s}`, `lowerarm_${s}`, `hand_${s}`], [`hand_${s}`, `hand_${s}`, `middle_01_${s}`],
    [`thigh_${s}`, `thigh_${s}`, `calf_${s}`], [`calf_${s}`, `calf_${s}`, `foot_${s}`],
    [`foot_${s}`, `foot_${s}`, `ball_${s}`], [`ball_${s}`, `ball_${s}`, null],
  ]),
];

/** The mannequin's frame (centimetres, Z up, facing -Y, its left +X) turned into Actors' (+Y up, +Z forward, left +X). */
export const MANNEQUIN_AXES = { turn: quatAxisAngle([1, 0, 0], -Math.PI / 2), unit: 0.01 };

/**
 * A take on Actors' bones by `map` ([Actors bone, joint, the joint its bone points to or null for its end site]),
 * its frame turned by `axes.turn` and scaled by `axes.unit` (to metres): per frame each bone's world turn from its rest
 * (in Actors' frame), and the hips' place from their rest in hip heights (the hips' rest height over the floor, which
 * is at 0). `refDirs`: each bone's rest direction, as the Retargeter lines Actors' limbs up with them.
 */
export function retargetBvh(bvh, map = MANNEQUIN, axes = MANNEQUIN_AXES) {
  const index = new Map(bvh.joints.map((j, i) => [j.name, i]));
  const at = (n) => { const i = index.get(n); if (i === undefined) throw new Error(`bvh: no joint ${n}`); return i; };
  const used = map.filter(([, j]) => index.has(j));
  const src = used.map(([, j]) => at(j));
  const C = axes.turn, Ci = quatConjugate(C), u = axes.unit;
  const conv = (v) => rotate(C, v).map((x) => x * u);
  const rest = posed(bvh, -1);
  const refDirs = used.flatMap(([, j, tip], k) => {
    const a = rest.pos[src[k]];
    const b = tip ? rest.pos[at(tip)] : (() => { const e = bvh.joints[src[k]].end ?? [0, 0, 1]; return [a[0] + e[0], a[1] + e[1], a[2] + e[2]]; })();
    return normalize(conv([b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
  });
  const hips = src[used.findIndex(([b]) => b === 'pelvis')];
  if (hips === undefined) throw new Error('bvh: the map has no pelvis');
  const hipRest = conv(rest.pos[hips]), hipHeight = hipRest[1];
  const stride = used.length * 4 + 3, data = new Float32Array(bvh.frames * stride);
  for (let f = 0; f < bvh.frames; f++) {
    const p = posed(bvh, f);
    src.forEach((j, k) => {
      const q = quatMul(quatMul(C, p.rot[j]), Ci), o = f * stride + k * 4;
      // Each quaternion on the side of the last frame's (no flip between frames).
      if (f > 0 && q[0] * data[o - stride] + q[1] * data[o - stride + 1] + q[2] * data[o - stride + 2] + q[3] * data[o - stride + 3] < 0) for (let c = 0; c < 4; c++) q[c] = -q[c];
      data.set(q, o);
    });
    const h = conv(p.pos[hips]);
    data.set([(h[0] - hipRest[0]) / hipHeight, (h[1] - hipRest[1]) / hipHeight, (h[2] - hipRest[2]) / hipHeight], f * stride + used.length * 4);
  }
  return { bones: used.map(([b]) => b), refDirs, rootBone: 'pelvis', fps: bvh.fps, frameCount: bvh.frames, data, hipHeight };
}

/**
 * Takes played one after the other as one clip (they share their bones, and each starts in the pose the last ends in:
 * the frame where they meet is kept once). Each take's `marks` (frames of it) come out as frames of the whole, and
 * `seams` are the frames where one take gives way to the next (the first frame too).
 */
export function joinTakes(takes) {
  const first = takes[0], stride = first.bones.length * 4 + 3;
  for (const t of takes) if (t.bones.join() !== first.bones.join()) throw new Error('joinTakes: takes on other bones');
  const total = takes.reduce((n, t, i) => n + t.frameCount - (i > 0 ? 1 : 0), 0);
  const data = new Float32Array(total * stride), marks = [], seams = [];
  let at = 0;
  takes.forEach((t, i) => {
    const skip = i > 0 ? 1 : 0;
    const part = t.data.subarray(skip * stride, t.frameCount * stride);
    // Quaternions on the side of the frame before (each take was kept continuous within itself only).
    if (at > 0) {
      for (let k = 0; k < t.bones.length; k++) {
        const o = (at - 1) * stride + k * 4, n = k * 4;
        if (data[o] * part[n] + data[o + 1] * part[n + 1] + data[o + 2] * part[n + 2] + data[o + 3] * part[n + 3] < 0) {
          for (let f = 0; f < part.length / stride; f++) for (let c = 0; c < 4; c++) part[f * stride + n + c] = -part[f * stride + n + c];
        }
      }
    }
    data.set(part, at * stride);
    seams.push(Math.max(0, at - skip));
    for (const m of t.marks ?? []) if (m >= skip) marks.push(at + m - skip);
    at += t.frameCount - skip;
  });
  return { ...first, frameCount: total, data, marks, seams };
}

/**
 * The frames a blow lands in a take: where the hand (`hand`'s world place, Actors' frame) is lowest after coming
 * down at least `drop` (m) within the `within` seconds before, fast (`speed` m/s down at the most).
 */
export function blowFrames(bvh, hand = 'hand_r', axes = MANNEQUIN_AXES, drop = 0.2, within = 0.45, speed = 1.2) {
  const j = bvh.joints.findIndex((x) => x.name === hand);
  const y = Array.from({ length: bvh.frames }, (_, f) => rotate(axes.turn, posed(bvh, f).pos[j])[1] * axes.unit);
  const back = Math.round(within * bvh.fps), out = [];
  for (let f = 1; f < bvh.frames - 1; f++) {
    if (!(y[f] <= y[f - 1] && y[f] < y[f + 1])) continue;
    let top = -Infinity, fastest = 0;
    for (let k = Math.max(1, f - back); k <= f; k++) { top = Math.max(top, y[k - 1]); fastest = Math.max(fastest, (y[k - 1] - y[k]) * bvh.fps); }
    if (top - y[f] >= drop && fastest >= speed) out.push(f);
  }
  return out;
}
