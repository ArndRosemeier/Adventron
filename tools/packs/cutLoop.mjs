/**
 * Cuts a seamless walking loop out of a long motion-capture take (the CMU library in the Actors pack): the
 * straightest, steadiest stretch where the body comes back to the same pose one gait cycle (two steps) later.
 * The loop is turned to face +z, walks on the spot (the travel taken out, as the pack's own walks do), closes
 * exactly at its seam, and reports its pace. Clip data as Actors stores it (@actors/core ClipDef, decoded): per
 * frame each bone's world rotation change (xyzw) relative to the reference pose, then the root position in hip
 * heights. Pure: numbers in, numbers out (tools/packs/actors.mjs reads and writes the files).
 */

import { quatAxisAngle, quatConjugate as inv, quatMul as mul, quatSlerp as slerp } from '@actors/core';

/** Rotates v by unit quaternion q (xyzw). */
const rotate = (q, v) => mul(mul(q, [v[0], v[1], v[2], 0]), inv(q)).slice(0, 3);
const yawQuat = (a) => quatAxisAngle([0, 1, 0], a);

/** The take as frames: each frame's bone rotations, root, and heading (yaw of the pelvis, radians, unwrapped). */
export function framesOf(def, data) {
  const nb = def.bones.length, stride = nb * 4 + 3, n = def.frameCount, pelvis = def.bones.indexOf(def.rootBone);
  const frames = [];
  let last = 0;
  for (let f = 0; f < n; f++) {
    const o = f * stride;
    const q = [];
    for (let b = 0; b < nb; b++) q.push([data[o + b * 4], data[o + b * 4 + 1], data[o + b * 4 + 2], data[o + b * 4 + 3]]);
    const fw = rotate(q[pelvis], [0, 0, 1]);
    let yaw = Math.atan2(fw[0], fw[2]);
    while (yaw - last > Math.PI) yaw -= 2 * Math.PI;
    while (yaw - last < -Math.PI) yaw += 2 * Math.PI;
    last = yaw;
    frames.push({ q, root: [data[o + nb * 4], data[o + nb * 4 + 1], data[o + nb * 4 + 2]], yaw });
  }
  return frames;
}

/**
 * The take as played by its mirror image: left and right swapped (a wave with the right hand becomes a wave with the left, so a hand
 * that holds a weapon stays free). Each bone's world rotation is reflected across the x = 0 plane (axis (x, y, z) becomes (x, -y, -z))
 * and handed to its opposite bone, the root's sideways travel and the heading flipped. The rig's rest pose is symmetric, so the
 * reference directions the rotations are measured from mirror each other.
 */
export function mirrorFrames(def, frames) {
  const swap = def.bones.map((name) => {
    const other = name.endsWith('_l') ? `${name.slice(0, -2)}_r` : name.endsWith('_r') ? `${name.slice(0, -2)}_l` : name;
    const i = def.bones.indexOf(other);
    if (i < 0) throw new Error(`mirror: no ${other} beside ${name}`);
    return i;
  });
  return frames.map((f) => ({ q: swap.map((from) => { const [x, y, z, w] = f.q[from]; return [x, -y, -z, w]; }), root: [-f.root[0], f.root[1], f.root[2]], yaw: -f.yaw }));
}

/** How unlike two frames are once each is turned to face +z (0: the same pose). */
function unlike(a, b, flat) {
  const ta = yawQuat(-a.yaw), tb = yawQuat(-b.yaw);
  let d = 0;
  for (let i = 0; i < a.q.length; i++) {
    const p = mul(ta, a.q[i]), r = mul(tb, b.q[i]);
    const dot = Math.abs(p[0] * r[0] + p[1] * r[1] + p[2] * r[2] + p[3] * r[3]);
    d += 1 - Math.min(1, dot);
  }
  if (flat) return d;
  return d + 4 * Math.abs(a.root[1] - b.root[1]);
}

/**
 * Finds the loop: the window [start, start + len] (len one gait cycle, `cycle` seconds at most) whose ends are most
 * alike, on a stretch that walks forward (at least `minPace` hip heights a second, along the facing) and keeps
 * its heading (under `maxTurn` radians over the cycle).
 */
export function findLoop(def, frames, { cycle = [0.8, 1.9], minPace = 0.25, maxTurn = 0.12 } = {}) {
  const fps = def.fps, n = frames.length;
  const lo = Math.round(cycle[0] * fps), hi = Math.round(cycle[1] * fps);
  let best = null;
  for (let a = 0; a + lo < n; a++) {
    for (let len = lo; len <= hi && a + len < n; len++) {
      const b = a + len, A = frames[a], B = frames[b];
      if (Math.abs(B.yaw - A.yaw) > maxTurn) continue;
      // Travel along the mean facing, and across it.
      const mid = (A.yaw + B.yaw) / 2, dx = B.root[0] - A.root[0], dz = B.root[2] - A.root[2];
      const along = dx * Math.sin(mid) + dz * Math.cos(mid), across = -dx * Math.cos(mid) + dz * Math.sin(mid);
      const secs = len / fps;
      if (along / secs < minPace || Math.abs(across) > 0.25 * along) continue;
      // The heading must hold all the way, not only at the ends.
      let bent = false;
      for (let f = a + 1; f < b && !bent; f += 2) if (Math.abs(frames[f].yaw - (A.yaw + ((B.yaw - A.yaw) * (f - a)) / len)) > 0.35) bent = true;
      if (bent) continue;
      const score = unlike(A, B);
      if (!best || score < best.score) best = { start: a, len, score, pace: along / secs };
    }
  }
  return best;
}

/**
 * Finds one step of a climb: the window [start, start + len] on the stretch where the body rises, whose end is the
 * mirror image of its start (the other foot and hand now lead, one rung higher), so the step and its mirror
 * (`climbLoop`) make a seamless cycle of two steps. `rise` is the root's rise over the step, in hip heights;
 * only steps rising at least `minRise` a second (hip heights) count.
 */
export function findClimb(def, frames, mirrored, { secs = [0.8, 2.6], minRise = 0.2 } = {}) {
  const fps = def.fps, n = frames.length;
  const lo = Math.round(secs[0] * fps), hi = Math.round(secs[1] * fps);
  let best = null;
  for (let a = 0; a + lo < n; a++) {
    for (let len = lo; len <= hi && a + len < n; len++) {
      const b = a + len, rise = frames[b].root[1] - frames[a].root[1];
      if (rise / (len / fps) < minRise) continue;
      // Steady: the rise keeps coming all the way, not all in the middle.
      const third = frames[a + Math.round(len / 3)].root[1] - frames[a].root[1], twoThirds = frames[a + Math.round((2 * len) / 3)].root[1] - frames[a].root[1];
      if (third < 0.15 * rise || twoThirds > 0.85 * rise) continue;
      const score = unlike(frames[a], mirrored[b], true);
      if (!best || score < best.score) best = { start: a, len, score, rise };
    }
  }
  return best;
}

/** The cycle from a step `win` (findClimb): the step, then its mirror image on top of it, the root's rise carried on. */
export function climbLoop(frames, mirrored, win) {
  const { start, len } = win, out = [];
  for (let f = 0; f <= len; f++) out.push(frames[start + f]);
  const lift = frames[start + len].root[1] - mirrored[start].root[1];
  // Sideways sway and travel of the mirrored half carried on from where the first half ended.
  const end = frames[start + len].root, m0 = mirrored[start].root;
  for (let f = 1; f <= len; f++) {
    const m = mirrored[start + f];
    out.push({ q: m.q, root: [end[0] + m.root[0] - m0[0], m.root[1] + lift, end[2] + m.root[2] - m0[2]], yaw: frames[start + len].yaw + m.yaw - mirrored[start].yaw });
  }
  return out;
}

/**
 * Whether frames a..b keep upright: the hips never more than `hips` hip heights below where the take stands (its 90th percentile),
 * the chest never leaning more than `tilt` radians off upright. Not a squat, a sit or a tumble.
 */
function uprightIn(frames, a, b, { hips, tilt, stand, chest }) {
  for (let f = a; f <= b; f++) {
    if (frames[f].root[1] < stand - hips) return false;
    if (rotate(frames[f].q[chest], [0, 1, 0])[1] < Math.cos(tilt)) return false;
  }
  return true;
}

/**
 * Finds a loop done on the spot (a dance, a laugh, a cheer): of the windows `secs` long whose ends match within
 * `seam` and that keep within `travel` hip heights of where they began, the one with the most going on (so not a
 * stretch of standing still before or after the act). With `upright` ({ hips, tilt }), only stretches that keep upright.
 */
export function findStill(def, frames, { secs = [2, 4], seam = 0.08, travel = 0.4, upright = null } = {}) {
  const fps = def.fps, n = frames.length;
  const lo = Math.round(secs[0] * fps), hi = Math.round(secs[1] * fps);
  // How much the body moves from each frame to the next (summed, so a window's motion is one difference).
  const moved = new Float64Array(n);
  for (let f = 1; f < n; f++) moved[f] = moved[f - 1] + unlike(frames[f - 1], frames[f], true);
  if (upright) {
    const ys = frames.map((f) => f.root[1]).sort((x, y) => x - y);
    upright = { ...upright, stand: ys[Math.floor(ys.length * 0.9)], chest: def.bones.indexOf('spine_03') };
  }
  let best = null;
  for (let a = 0; a + lo < n; a++) {
    for (let len = lo; len <= hi && a + len < n; len += 2) {
      const b = a + len, A = frames[a], B = frames[b];
      const score = unlike(A, B);
      if (score > seam) continue;
      let far = false;
      for (let f = a; f <= b && !far; f += 3) if (Math.hypot(frames[f].root[0] - A.root[0], frames[f].root[2] - A.root[2]) > travel) far = true;
      if (far) continue;
      if (upright && !uprightIn(frames, a, b, upright)) continue;
      const busy = (moved[b] - moved[a]) / len;
      if (!best || busy > best.busy) best = { start: a, len, score, pace: 0, busy };
    }
  }
  return best;
}

/**
 * The loop as clip data (frameCount len + 1, the last frame the first again): facing +z, on the spot (or, `travel`,
 * walking on along +z as the take walks: a loop for the people's motion matching, which learns where a body goes from
 * it), the seam closed by spreading the ends' difference over the loop, the root lifted by `lift` hip heights.
 */
export function cutLoop(def, frames, loop, lift = 0, travel = false) {
  const { start, len } = loop, nb = def.bones.length, stride = nb * 4 + 3;
  const A = frames[start], B = frames[start + len];
  const turn = (f) => A.yaw + ((B.yaw - A.yaw) * (f - start)) / len;
  // Each frame turned to face +z (the heading eased from end to end, so the hips' own sway stays).
  const out = [];
  for (let f = start; f <= start + len; f++) {
    const t = yawQuat(-turn(f)), fr = frames[f];
    const r = rotate(t, [fr.root[0] - A.root[0], 0, fr.root[2] - A.root[2]]);
    out.push({ q: fr.q.map((q) => mul(t, q)), root: [r[0], fr.root[1], r[2]] });
  }
  // On the spot: the travel taken out evenly (what is left is the body's own surge and sway).
  // (Walking on: only the sideways drift taken out, the way forward kept.)
  const end = out[len].root;
  out.forEach((fr, i) => { fr.root[0] -= (end[0] * i) / len; if (!travel) fr.root[2] -= (end[2] * i) / len; });
  // The seam: the last frame's difference to the first, undone a share a frame.
  const fix = out[len].q.map((q, b) => mul(out[0].q[b], inv(q)));
  const dy = out[0].root[1] - out[len].root[1];
  out.forEach((fr, i) => {
    const k = i / len;
    fr.q = fr.q.map((q, b) => {
      const d = slerp([0, 0, 0, 1], fix[b], k);
      return mul(d, q);
    });
    fr.root[1] += dy * k + lift;
  });
  const data = new Float32Array((len + 1) * stride);
  out.forEach((fr, i) => {
    fr.q.forEach((q, b) => data.set(q, i * stride + b * 4));
    data.set(fr.root, i * stride + nb * 4);
  });
  return data;
}

/** Unit cross product. */
const cross = (a, b) => { const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], n = Math.hypot(...c) || 1; return c.map((v) => v / n); };
/** A direction's angle in the body's side view (facing +z, y up): from straight down, forward positive (degrees). */
const sideAngle = (v) => (Math.atan2(v[2], -v[1]) * 180) / Math.PI;
/** The value at share p of the sorted values. */
const share = (vals, p) => { const s = [...vals].sort((a, b) => a - b); return s[Math.round(p * (s.length - 1))]; };

/**
 * The arms of a loop (cutLoop's data, facing +z) fitted to a reference seen from the side (`ref`, degrees): each
 * upper arm's swing fore and aft against the trunk (`flex`, forward positive, the 5th and 95th percentiles over the
 * cycle) mapped from the loop's own range onto the reference's, in step with the loop (the arm keeps its timing); the
 * elbow bent as the reference bends it at that point of the swing (`elbow`: with the arm back, with it forward; 0
 * straight); the arm `out` further out to the side. A run captured with the arms carried high and close (CMU runs on
 * a body of other proportions) swings them back past the hips as a runner does. Returns the loop's ranges before and
 * after.
 */
export function fitArms(def, data, frameCount, ref) {
  const nb = def.bones.length, stride = nb * 4 + 3, at = (n) => def.bones.indexOf(n);
  const get = (f, b) => [data[f * stride + b * 4], data[f * stride + b * 4 + 1], data[f * stride + b * 4 + 2], data[f * stride + b * 4 + 3]];
  const dir = (f, b) => rotate(get(f, b), def.refDirs.slice(b * 3, b * 3 + 3));
  const chest = at('spine_03'), report = {};
  const measure = (f, u, l) => {
    const ud = dir(f, u), ld = dir(f, l), t = dir(f, chest);
    const flex = ((sideAngle(ud) - sideAngle(t.map((v) => -v)) + 540) % 360) - 180;
    const elbow = (Math.acos(Math.max(-1, Math.min(1, ud[0] * ld[0] + ud[1] * ld[1] + ud[2] * ld[2]))) * 180) / Math.PI;
    return { ud, ld, flex, elbow };
  };
  for (const side of ['l', 'r']) {
    const [u, l, h] = [`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`].map(at);
    if (Math.min(u, l, h, chest) < 0) throw new Error(`fitArms: no arm bones on side ${side}`);
    const was = Array.from({ length: frameCount }, (_, f) => measure(f, u, l));
    const range = (k) => [share(was.map((m) => m[k]), 0.05), share(was.map((m) => m[k]), 0.95)];
    const [f0, f1] = range('flex'), [e0, e1] = range('elbow');
    const map = (v, a0, a1, [r0, r1]) => r0 + ((v - a0) * (r1 - r0)) / Math.max(1e-3, a1 - a0);
    for (let f = 0; f < frameCount; f++) {
      const m = was[f];
      // The upper arm (the forearm and hand with it) swung about the body's side-to-side axis (+x turns down to back).
      // (And `out` degrees further out to the side, about the body's fore-and-aft axis: the hands clear of the waist.)
      const away = quatAxisAngle([0, 0, 1], (((side === 'l' ? 1 : -1) * (ref.out ?? 0)) * Math.PI) / 180);
      const swing = mul(away, quatAxisAngle([1, 0, 0], (-(map(m.flex, f0, f1, ref.flex) - m.flex) * Math.PI) / 180));
      for (const b of [u, l, h]) data.set(mul(swing, get(f, b)), f * stride + b * 4);
      // The elbow bent about its hinge (the forearm and hand with it; turning about upper × fore bends it further).
      const ud = dir(f, u), ld = dir(f, l), hinge = cross(ud, ld);
      // (Bent as the reference runner bends it at this point of the swing: `elbow` [arm back, arm forward].)
      const swung = (map(m.flex, f0, f1, ref.flex) - ref.flex[0]) / (ref.flex[1] - ref.flex[0]);
      const bend = quatAxisAngle(hinge, ((ref.elbow[0] + (ref.elbow[1] - ref.elbow[0]) * swung - measure(f, u, l).elbow) * Math.PI) / 180);
      for (const b of [l, h]) data.set(mul(bend, get(f, b)), f * stride + b * 4);
    }
    const now = Array.from({ length: frameCount }, (_, f) => measure(f, u, l));
    report[side] = { flex: [f0, f1], elbow: [e0, e1], fitted: { flex: [share(now.map((m) => m.flex), 0.05), share(now.map((m) => m.flex), 0.95)], elbow: [share(now.map((m) => m.elbow), 0.05), share(now.map((m) => m.elbow), 0.95)] } };
  }
  return report;
}
