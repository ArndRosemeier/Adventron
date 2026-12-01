/**
 * An arm's reach, for the hands' work laid over a clip (strike.ts, forged.ts): bone distances and a target kept within
 * reach. Pure.
 */
/** Distance between bones a and b (world positions `wp`). */
export function dist(wp: Float64Array, a: number, b: number): number {
  return Math.hypot(wp[a * 3] - wp[b * 3], wp[a * 3 + 1] - wp[b * 3 + 1], wp[a * 3 + 2] - wp[b * 3 + 2]);
}



/** `target` pulled in to within `reach` of the shoulder at `wp[sh..]`. */
export function clampReach(target: number[], wp: Float64Array, sh: number, reach: number): void {
  const tx = target[0] - wp[sh], ty = target[1] - wp[sh + 1], tz = target[2] - wp[sh + 2], tl = Math.hypot(tx, ty, tz);
  if (tl <= reach) return;
  const f = reach / tl;
  target[0] = wp[sh] + tx * f; target[1] = wp[sh + 1] + ty * f; target[2] = wp[sh + 2] + tz * f;
}
