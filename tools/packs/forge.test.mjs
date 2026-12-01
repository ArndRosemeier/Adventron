// The forge clips' build (tools/packs/bvh.mjs, forge.mjs) on a tiny made-up take in the Unreal mannequin's frame
// (centimetres, Z up, facing -Y): the real takes are private (PrivateAssets) and never needed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeClip } from '@actors/core';
import { MANNEQUIN, blowFrames, joinTakes, parseBvh, retargetBvh } from './bvh.mjs';
import { FORGE_CLIPS, forgeClips } from './forge.mjs';

/** The mannequin's joints the map uses: [name, parent, offset (cm), end site]. */
const JOINTS = [
  ['pelvis', null, [0, 0, 100]],
  ['spine_01', 'pelvis', [0, 0, 10]], ['spine_02', 'spine_01', [0, 0, 10]], ['spine_03', 'spine_02', [0, 0, 10]],
  ['spine_04', 'spine_03', [0, 0, 10]], ['spine_05', 'spine_04', [0, 0, 10]], ['neck_01', 'spine_05', [0, 0, 10]], ['head', 'neck_01', [0, 0, 10], [0, 0, 15]],
  ...['l', 'r'].flatMap((s) => {
    const x = s === 'l' ? 1 : -1;
    return [
      [`clavicle_${s}`, 'spine_05', [x * 3, 0, 5]], [`upperarm_${s}`, `clavicle_${s}`, [x * 15, 0, 0]], [`lowerarm_${s}`, `upperarm_${s}`, [x * 28, 0, 0]],
      [`hand_${s}`, `lowerarm_${s}`, [x * 25, 0, 0]], [`middle_01_${s}`, `hand_${s}`, [x * 10, 0, 0], [x * 5, 0, 0]],
      [`thigh_${s}`, 'pelvis', [x * 10, 0, -5]], [`calf_${s}`, `thigh_${s}`, [0, 0, -45]], [`foot_${s}`, `calf_${s}`, [0, 0, -42]],
      [`ball_${s}`, `foot_${s}`, [0, -12, -6], [0, -5, 0]],
    ];
  }),
];

/** A take: `frames` rows of every channel, `row(f)` setting the pelvis' place (cm) and turn about Z (deg). */
function take(frames, row = () => ({ at: [0, 0, 100], turn: 0 })) {
  const kids = (p) => JOINTS.filter((j) => j[1] === p);
  const write = (j, pad) => {
    const [name, parent, off, end] = j;
    const head = parent === null ? `ROOT ${name}` : `JOINT ${name}`;
    const ch = parent === null ? 'CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation' : 'CHANNELS 3 Zrotation Xrotation Yrotation';
    const inner = [`OFFSET ${off.join(' ')}`, ch, ...kids(name).map((k) => write(k, pad + '  ')), ...(end ? [`End Site { OFFSET ${end.join(' ')} }`] : [])];
    return `${pad}${head}\n${pad}{\n${inner.map((l) => `${pad}  ${l}`).join('\n')}\n${pad}}`;
  };
  const rows = Array.from({ length: frames }, (_, f) => {
    const { at, turn } = row(f);
    return [...at, turn, 0, 0, ...Array(3 * (JOINTS.length - 1)).fill(0)].join(' ');
  });
  return `HIERARCHY\n${write(JOINTS[0], '')}\nMOTION\nFrames: ${frames}\nFrame Time: 0.0333333\n${rows.join('\n')}\n`;
}

/** A blow: the hips (and the hand with them) up 40 cm over ten frames, down in four, then slowly up again. */
const BLOW = (f) => ({ at: [0, 0, 100 + (f <= 10 ? 4 * f : f <= 14 ? 40 - 10 * (f - 10) : f - 14)], turn: 0 });

test('a mannequin take parses: its joints, rate and frames', () => {
  const b = parseBvh(take(5));
  assert.equal(b.joints.length, JOINTS.length);
  assert.equal(b.fps, 30);
  assert.equal(b.frames, 5);
  assert.deepEqual(b.joints.find((j) => j.name === 'head').end, [0, 0, 15]);
});

test('the mannequin comes onto Actors\' bones in metres, +Y up and +Z forward', () => {
  const b = parseBvh(take(3, (f) => ({ at: [0, f === 1 ? -10 : 0, 100], turn: f === 2 ? 90 : 0 })));
  const c = retargetBvh(b);
  assert.deepEqual(c.bones, MANNEQUIN.map(([bone]) => bone));
  assert.ok(Math.abs(c.hipHeight - 1) < 1e-9, `hips 1 m up: ${c.hipHeight}`);
  const dir = (bone) => c.refDirs.slice(c.bones.indexOf(bone) * 3, c.bones.indexOf(bone) * 3 + 3).map((v) => Math.round(v * 1000) / 1000 + 0);
  assert.deepEqual(dir('spine_01'), [0, 1, 0]);
  assert.deepEqual(dir('thigh_l'), [0, -1, 0]);
  assert.deepEqual(dir('upperarm_l'), [1, 0, 0]);
  // The ball's bone points forward: the mannequin's -Y is Actors' +Z.
  assert.ok(dir('ball_l')[2] > 0.9, `toes forward: ${dir('ball_l')}`);
  const stride = c.bones.length * 4 + 3, root = (f) => Array.from(c.data.subarray(f * stride + c.bones.length * 4, (f + 1) * stride));
  assert.deepEqual(root(0).map((v) => Math.abs(v)), [0, 0, 0]);
  assert.ok(Math.abs(root(1)[2] - 0.1) < 1e-6 && Math.abs(root(1)[1]) < 1e-6, `10 cm forward is +z in hip heights: ${root(1)}`);
  // A turn about the mannequin's up (Z) is one about Actors' up (Y).
  const q = Array.from(c.data.subarray(2 * stride, 2 * stride + 4));
  assert.ok(Math.abs(Math.abs(q[1]) - Math.SQRT1_2) < 1e-6 && Math.abs(q[0]) < 1e-6 && Math.abs(q[2]) < 1e-6, `a quarter turn about +Y: ${q}`);
});

test('a blow lands where the hand stops at the bottom of a fast fall', () => {
  assert.deepEqual(blowFrames(parseBvh(take(24, BLOW))), [14]);
  assert.deepEqual(blowFrames(parseBvh(take(24))), [], 'no blow in a still take');
});

test('takes joined into one clip keep their marks and give their seams', () => {
  const t = (n, marks) => ({ ...retargetBvh(parseBvh(take(n))), marks });
  const j = joinTakes([t(5, [2]), t(4, [1])]);
  assert.equal(j.frameCount, 8);
  assert.deepEqual(j.seams, [0, 4]);
  assert.deepEqual(j.marks, [2, 5]);
});

test('the forge clips build from the takes: a plain clip and a loop of blows, readable as Actors clips', () => {
  const read = (name) => (name === 'in' ? take(6) : take(24, BLOW));
  const out = forgeClips(read, [{ name: 'forge hammer in', takes: ['in'] }, { name: 'forge hammer', loop: true, blows: true, takes: ['blow a', 'Rest-b', 'blow c'] }]);
  const [plain, loop] = out;
  assert.equal(plain.def.file, 'forge-hammer-in.bin');
  assert.equal(plain.def.blows, undefined);
  assert.equal(loop.def.loop, true);
  assert.equal(loop.def.frameCount, 24 + 23 + 23);
  // The rest's own fall is no blow; the takes' seams are marked.
  assert.deepEqual(loop.def.blows, [14, 24 + 23 + 13]);
  assert.deepEqual(loop.def.seams, [0, 23, 46]);
  for (const { def, bytes } of out) {
    const data = decodeClip(def, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    assert.equal(data.length, def.frameCount * (def.bones.length * 4 + 3));
  }
});

test('the forge clips are the ones the smith\'s captured hammer and forge play', async () => {
  const { ACTS } = await import('../../src/people/body/acts.ts');
  const names = new Set([ACTS.hammer.stand.captured, ACTS.stoke.stand.captured].flatMap((c) => [...c.enter, ...c.loop, ...c.exit].map((s) => s.clip)));
  assert.deepEqual(FORGE_CLIPS.map((x) => x.name).sort(), [...names].filter((n) => n.startsWith('forge')).sort());
});

test('a loop without blows is left only at the seams of the takes it names', () => {
  const out = forgeClips(() => take(6), [{ name: 'forge heat', loop: true, leaveAt: ['a'], takes: ['a', 'b', 'a', 'c'] }]);
  assert.deepEqual(out[0].def.blows, []);
  assert.deepEqual(out[0].def.seams, [0, 10]);
});
