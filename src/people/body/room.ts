/**
 * Room between people standing about: how far one standing at `at` should step aside from those near it and from the
 * hero, so that no two stand in one another however their days put them. Pure.
 */

export interface Near { readonly x: number; readonly z: number; readonly y: number; readonly room: number; readonly share: number }

/**
 * The step (x, z, m) that takes `at` clear of each of `near` (each kept `room` away, `share` of the overlap taken by
 * this one: a half when the other steps aside too). One right on top of another goes `apart` (rad) from it.
 */
export function roomFrom(at: { readonly x: number; readonly y: number; readonly z: number }, near: Iterable<Near>, apart: number): { x: number; z: number } {
  let x = 0, z = 0;
  for (const n of near) {
    if (Math.abs(n.y - at.y) > 1.5) continue;
    const dx = at.x - n.x, dz = at.z - n.z, d = Math.hypot(dx, dz);
    if (d >= n.room) continue;
    const a = d > 1e-3 ? Math.atan2(dz, dx) : apart;
    x += Math.cos(a) * (n.room - d) * n.share; z += Math.sin(a) * (n.room - d) * n.share;
  }
  return { x, z };
}
