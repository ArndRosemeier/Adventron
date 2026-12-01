/**
 * A small person with Actors' bone names and synthetic "motion capture" for the body tests (the real clips are in
 * public/packs, which CI does not fetch): a planned path of the body's place, hips over it, each foot planted exactly
 * where it lands and swung to its next place on a gait clock, legs reached with the motion package's two-bone solve.
 * Activity clips are simple held stances (standing at work, sitting, sitting down and up).
 */
import {
  type MotionClip, buildDatabase, bipedSchema, clipFromPoses, cpuSearch, createPose, forward, qAxisAngle, qInvMul, qMul, twoBoneIk,
} from '@futuremagic/motion';
import { BODY_FPS, type FittedLike, type SharedMotion, bodyRig, FEET, TOES } from '../src/people/body';

const B: [string, string, number[]][] = [
  ['Root', '', [0, 0, 0]],
  ['pelvis', 'Root', [0, 0.95, 0]],
  ['thigh_l', 'pelvis', [0.1, -0.05, 0]], ['calf_l', 'thigh_l', [0, -0.42, 0]], ['foot_l', 'calf_l', [0, -0.38, 0]], ['ball_l', 'foot_l', [0, -0.08, 0.12]],
  ['thigh_r', 'pelvis', [-0.1, -0.05, 0]], ['calf_r', 'thigh_r', [0, -0.42, 0]], ['foot_r', 'calf_r', [0, -0.38, 0]], ['ball_r', 'foot_r', [0, -0.08, 0.12]],
  ['spine_01', 'pelvis', [0, 0.1, 0]], ['spine_02', 'spine_01', [0, 0.12, 0]], ['spine_03', 'spine_02', [0, 0.14, 0]],
  ['clavicle_l', 'spine_03', [0.04, 0.12, 0]], ['clavicle_r', 'spine_03', [-0.04, 0.12, 0]],
  ['upperarm_l', 'clavicle_l', [0.14, 0, 0]], ['lowerarm_l', 'upperarm_l', [0, -0.28, 0]], ['hand_l', 'lowerarm_l', [0, -0.25, 0]],
  ['upperarm_r', 'clavicle_r', [-0.14, 0, 0]], ['lowerarm_r', 'upperarm_r', [0, -0.28, 0]], ['hand_r', 'lowerarm_r', [0, -0.25, 0]],
  ['neck_01', 'spine_03', [0, 0.16, 0]], ['head', 'neck_01', [0, 0.1, 0]],
  ['index_01_l', 'hand_l', [0, -0.08, 0]], ['index_01_r', 'hand_r', [0, -0.08, 0]],
];

/** The person's skeleton as Actors fits it (`scale` its size). */
export function fitted(scale = 1): FittedLike {
  const names = B.map((b) => b[0]);
  return {
    names, parents: B.map((b) => names.indexOf(b[1])),
    localPositions: B.map((b) => b[2].map((v) => v * scale)), localRotations: B.map(() => [0, 0, 0, 1]),
  };
}

const RIG = bodyRig(fitted());
const SK = RIG.skeleton;
const bi = (n: string) => SK.names.indexOf(n);
const ANKLE = 0.1;
const sm = (a: number, b: number, t: number) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };

interface Plan { name: string; seconds: number; speed(t: number): number; turn(t: number): number; loop?: boolean; tags?: string[] }

/** A walking clip along a plan (speed along the facing, turn rate). */
function walkClip(plan: Plan, fps = 30): MotionClip {
  const cycle = 1, dt = 1 / fps, pre = plan.loop ? 2 * fps : 0, n = Math.round(plan.seconds * fps) + pre;
  let x = 0, z = 0, yaw = 0, phase = 0.05;
  const feet = [0.1, -0.1].map((side) => ({ side, x: side, z: 0, lift: 0, swinging: false, fx: 0, fz: 0, tx: 0, tz: 0 }));
  const poses = [];
  const pose = createPose(SK), wr = new Float64Array(SK.names.length * 4), wp = new Float64Array(SK.names.length * 3);
  for (let f = 0; f < n; f++) {
    const t = Math.min(Math.max(0, f - pre) * dt, plan.seconds), v = plan.speed(t), w = plan.turn(t);
    if (f > 0) { yaw += w * dt; x += Math.sin(yaw) * v * dt; z += Math.cos(yaw) * v * dt; }
    const moving = v > 0.05 || Math.abs(w) > 0.15;
    if (moving) phase = (phase + dt / cycle) % 1;
    feet.forEach((ft, k) => {
      const lp = k === 0 ? phase : (phase + 0.5) % 1, ideal = (ahead: number): [number, number] => {
        const ax = x + Math.sin(yaw) * v * ahead, az = z + Math.cos(yaw) * v * ahead;
        return [ax + Math.cos(yaw) * ft.side, az - Math.sin(yaw) * ft.side];
      };
      if (lp >= 0.6 && !ft.swinging && moving) { ft.swinging = true; ft.fx = ft.x; ft.fz = ft.z; [ft.tx, ft.tz] = ideal((1 - lp + 0.3) * cycle); }
      if (ft.swinging) {
        if (lp < 0.6) { ft.swinging = false; ft.x = ft.tx; ft.z = ft.tz; ft.lift = 0; }
        else { const e = sm(0, 1, (lp - 0.6) / 0.4); ft.x = ft.fx + (ft.tx - ft.fx) * e; ft.z = ft.fz + (ft.tz - ft.fz) * e; ft.lift = 0.09 * Math.sin(Math.PI * (lp - 0.6) / 0.4); }
      }
    });
    pose.rotations.fill(0);
    for (let i = 0; i < SK.names.length; i++) pose.rotations[i * 4 + 3] = 1;
    pose.root[0] = x; pose.root[1] = 0.87 + (moving ? 0.012 * Math.cos(4 * Math.PI * phase) : 0); pose.root[2] = z;
    qAxisAngle(0, 1, 0, yaw, pose.rotations, bi('pelvis') * 4);
    const swing = moving ? Math.sin(2 * Math.PI * phase) : 0;
    qAxisAngle(1, 0, 0, 0.35 * swing, pose.rotations, bi('upperarm_l') * 4);
    qAxisAngle(1, 0, 0, -0.35 * swing, pose.rotations, bi('upperarm_r') * 4);
    forward(SK, pose.rotations, 0, pose.root, 0, wr, wp);
    feet.forEach((ft, k) => {
      const s = k === 0 ? 'l' : 'r', [hip, knee, foot] = [`thigh_${s}`, `calf_${s}`, `foot_${s}`].map(bi);
      const nh = new Float64Array(4), nk = new Float64Array(4);
      twoBoneIk(wp.subarray(hip * 3, hip * 3 + 3), wp.subarray(knee * 3, knee * 3 + 3), wp.subarray(foot * 3, foot * 3 + 3), [ft.x, ANKLE + ft.lift, ft.z],
        wr.subarray(hip * 4, hip * 4 + 4), wr.subarray(knee * 4, knee * 4 + 4), pose.rotations.subarray(hip * 4, hip * 4 + 4), pose.rotations.subarray(knee * 4, knee * 4 + 4), nh, nk, [Math.sin(yaw), 0, Math.cos(yaw)]);
      pose.rotations.set(nh, hip * 4); pose.rotations.set(nk, knee * 4);
      const hw = new Float64Array(4), kw = new Float64Array(4), fw = new Float64Array(4), fl = new Float64Array(4);
      qMul(wr, bi('pelvis') * 4, nh, 0, hw, 0); qMul(hw, 0, nk, 0, kw, 0); qAxisAngle(0, 1, 0, yaw, fw, 0); qInvMul(kw, 0, fw, 0, fl, 0);
      pose.rotations.set(fl, foot * 4);
    });
    if (f >= pre) poses.push({ rotations: pose.rotations.slice(), root: pose.root.slice() });
  }
  return clipFromPoses(plan.name, fps, poses, { loop: plan.loop, tags: plan.tags });
}

/**
 * A held stance: hips at `hips` (m), bent forward `lean`, `seconds` long, the hips back by `back`; not a loop: from `from`
 * (hips, back, lean) to it. `arm`: the right upper arm's, forearm's and hand's turn about the body's side axis at frame f (rad).
 */
function stance(name: string, seconds: number, hips: number, lean: number, back = 0, loop = true, from = [0.87, 0, 0], arm = (_f: number) => [-0.6, -0.9]): MotionClip {
  const poses = [], n = Math.round(seconds * 30);
  const pose = createPose(SK), wr = new Float64Array(SK.names.length * 4), wp = new Float64Array(SK.names.length * 3);
  for (let f = 0; f < n; f++) {
    const t = f / n, k = loop ? 1 : sm(0, 1, t);
    pose.rotations.fill(0);
    for (let i = 0; i < SK.names.length; i++) pose.rotations[i * 4 + 3] = 1;
    pose.root[0] = 0; pose.root[1] = from[0] + (hips - from[0]) * k + 0.004 * Math.sin(2 * Math.PI * t); pose.root[2] = -(from[1] + (back - from[1]) * k);
    qAxisAngle(1, 0, 0, from[2] + (lean - from[2]) * k, pose.rotations, bi('spine_02') * 4);
    const [ua, la, hand = 0] = arm(f);
    qAxisAngle(1, 0, 0, ua, pose.rotations, bi('upperarm_r') * 4);
    qAxisAngle(1, 0, 0, la, pose.rotations, bi('lowerarm_r') * 4);
    qAxisAngle(1, 0, 0, hand, pose.rotations, bi('hand_r') * 4);
    forward(SK, pose.rotations, 0, pose.root, 0, wr, wp);
    for (const s of ['l', 'r']) {
      const [hip, knee, foot] = [`thigh_${s}`, `calf_${s}`, `foot_${s}`].map(bi), nh = new Float64Array(4), nk = new Float64Array(4);
      twoBoneIk(wp.subarray(hip * 3, hip * 3 + 3), wp.subarray(knee * 3, knee * 3 + 3), wp.subarray(foot * 3, foot * 3 + 3), [s === 'l' ? 0.1 : -0.1, ANKLE, 0.05],
        wr.subarray(hip * 4, hip * 4 + 4), wr.subarray(knee * 4, knee * 4 + 4), pose.rotations.subarray(hip * 4, hip * 4 + 4), pose.rotations.subarray(knee * 4, knee * 4 + 4), nh, nk, [0, 0, 1]);
      pose.rotations.set(nh, hip * 4); pose.rotations.set(nk, knee * 4);
    }
    poses.push({ rotations: pose.rotations.slice(), root: pose.root.slice() });
  }
  return clipFromPoses(name, 30, poses, { loop, tags: ['act'] });
}

let shared: SharedMotion | undefined;
let forged: SharedMotion | undefined;

/** The synthetic smith's blows: the arm raised over 0.7 s and brought down in 0.3 s, landing at frames 15, 45 and 75. */
const SWING = (f: number) => {
  const p = ((f + 15) % 30) / 30, up = p < 0.7 ? sm(0, 0.7, p) : 1 - sm(0.7, 1, p);
  return [-0.9 - 1.6 * up, -0.3 - 0.6 * up, 1.6];
};

/**
 * The test person's motion with a smith's "motion capture" at the anvil, as tools/packs/forge.mjs writes it (the clips
 * acts.ts `captured` names, the loop's blows marked): into the stance, a loop of three blows, out of it.
 */
export function synthForge(): SharedMotion {
  if (forged) return forged;
  const all = [
    ...synthClips(),
    stance('forge hammer in', 2, 0.86, 0.35, 0, false),
    stance('forge hammer', 3, 0.86, 0.35, 0, true, undefined, SWING),
    stance('forge hammer out', 2, 0.87, 0, 0, false, [0.86, 0, 0.35]),
  ];
  const db = buildDatabase(SK, all, { schema: bipedSchema(['foot_l', 'foot_r'], 'pelvis'), fps: BODY_FPS, feet: FEET, toes: TOES });
  forged = { db, search: cpuSearch(db), rig: RIG, marks: { 'forge hammer': { blows: [15, 45, 75], seams: [0] } } };
  return forged;
}

/** The shared motion of the test person: walks, starts, stops, turns and a few activity clips. */
export function synthMotion(): SharedMotion {
  if (shared) return shared;
  const db = buildDatabase(SK, synthClips(), { schema: bipedSchema(['foot_l', 'foot_r'], 'pelvis'), fps: BODY_FPS, feet: FEET, toes: TOES });
  shared = { db, search: cpuSearch(db), rig: RIG };
  return shared;
}

/** The test person's clips: walks, starts, stops, turns and a few activity clips. */
function synthClips(): MotionClip[] {
  return [
    walkClip({ name: 'idle walk', seconds: 3, speed: () => 0, turn: () => 0, loop: true }),
    walkClip({ name: 'walk', seconds: 2, speed: () => 1.3, turn: () => 0, loop: true }),
    walkClip({ name: 'start', seconds: 3.5, speed: (t) => 1.3 * sm(0.7, 1.7, t), turn: () => 0 }),
    walkClip({ name: 'stop', seconds: 3, speed: (t) => 1.3 * (1 - sm(1, 1.8, t)), turn: () => 0 }),
    walkClip({ name: 'turn on the spot', seconds: 3, speed: () => 0, turn: (t) => (t > 0.6 && t < 2.4 ? Math.PI / 1.8 : 0) }),
    walkClip({ name: 'curve', seconds: 4, speed: () => 1.2, turn: () => 0.6 }),
    stance('idle', 3, 0.87, 0),
    stance('smith', 3, 0.86, 0.35),
    stance('strike', 26 / 30, 0.86, 0.35),
    stance('sit down', 1.3, 0.55, 0.1, 0.25, false),
    stance('sit', 2, 0.55, 0.1, 0.25),
    stance('stand up', 1.1, 0.87, 0, 0, false, [0.55, 0.25, 0.1]),
    stance('get up from lying', 2, 0.55, 0.1, 0.25, false, [0.15, 0.3, -1.4]),
  ];
}
