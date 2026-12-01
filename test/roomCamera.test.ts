import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { HeroCamera } from '../src/app/heroCamera';
import type { WalkWorld } from '../src/game/walker';

// The camera in a room (Arnd: "wacky in buildings"): a taproom 16 × 18 m, its floor at 0 and its ceiling at 3.4.
(globalThis as { window?: unknown }).window ??= { addEventListener() { /* no events in a test */ } };
const el = { addEventListener() { /* nor here */ } } as unknown as HTMLElement;
const HA = 8, HB = 9, CEIL = 3.4;

/** The room as the game gives it: how far a point is from its walls, floor and ceiling; and the room itself. */
const room: WalkWorld = {
  height: () => -1,
  rockSurface: () => null,
  waterLevel: () => null,
  sightSurface: (x, y, z) => Math.max(0, Math.min(HA - Math.abs(x), HB - Math.abs(z), y, CEIL - y)),
  roomAt: () => ({ floor: 0, ceiling: CEIL }),
};

function rig(): { cam: HeroCamera; camera: PerspectiveCamera } {
  const camera = new PerspectiveCamera(55, 16 / 9, 0.2, 1000);
  return { camera, cam: new HeroCamera(camera, el, room) };
}

test('camera in a room: looking down at the hero it slides under the ceiling, at its distance, the hero in sight', () => {
  const { cam, camera } = rig(), head = new Vector3(0, 1.7, 0);
  cam.zoom = 6; cam.pitch = -0.9; cam.yaw = 0;
  for (let i = 0; i < 30; i++) cam.trail(head, 1 / 60);
  assert.ok(camera.position.y <= CEIL - 0.35, `under the ceiling: ${camera.position.y.toFixed(2)}`);
  assert.ok(camera.position.distanceTo(head) > 3, `${camera.position.distanceTo(head).toFixed(2)} m from the head`);
  assert.ok(!cam.firstPerson);
  // It looks at the hero.
  const ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion), to = head.clone().sub(camera.position).normalize();
  assert.ok(ahead.dot(to) > 0.99);
});

test('camera in a room: with a wall a step behind the hero it rises over their head instead of coming into their eyes', () => {
  const { cam, camera } = rig(), head = new Vector3(0, 1.7, HB - 1.2);
  cam.zoom = 6; cam.pitch = -0.2; cam.yaw = 0; // looking at -z: the camera behind at +z, the wall 1.2 m behind
  for (let i = 0; i < 60; i++) cam.trail(head, 1 / 60);
  assert.ok(!cam.firstPerson, `the hero in view (${camera.position.distanceTo(head).toFixed(2)} m)`);
  assert.ok(camera.position.z < HB - 0.3 && camera.position.y < CEIL - 0.3);
});

test('camera in a room: swung round the hero a few steps from a corner, it never jumps from one frame to the next', () => {
  const { cam, camera } = rig(), head = new Vector3(4.5, 1.7, -5.5);
  cam.zoom = 6;
  for (const pitch of [-0.2, -0.6, 0.2]) {
    cam.pitch = pitch;
    let last = -1, worst = 0;
    for (let f = 0; f < 360; f++) {
      cam.yaw = (f / 360) * 2 * Math.PI; // (once round in six seconds: a brisk turn of the mouse)
      cam.trail(head, 1 / 60);
      const d = camera.position.distanceTo(head);
      if (last >= 0 && f > 5) worst = Math.max(worst, Math.abs(d - last));
      last = d;
      assert.ok(!cam.firstPerson, `pitch ${pitch}, frame ${f}: in first person`);
    }
    assert.ok(worst < 0.2, `pitch ${pitch}: jumped ${worst.toFixed(2)} m`);
  }
});
