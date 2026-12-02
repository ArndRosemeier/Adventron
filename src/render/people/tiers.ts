/**
 * Who of a crowd is drawn how (review P6): the nearest drawn whole (PeopleBodies), those further off as plain figures
 * (farFigures.ts: Actors crowd figures, played on the GPU), nobody beyond. Pure, so the whole-town check (tools/people/town.ts) weighs a crowd the way the game does.
 */

/**
 * At most this many people drawn whole, the nearest first, none further off than DRAWN_FAR, m. Beyond, out to
 * FIGURES_FAR, they stand as plain figures; nearer than FIGURES_NEAR nobody is a figure (one near the eye would show
 * for what it is).
 */
export const MOST_DRAWN = 32, DRAWN_FAR = 90, FIGURES_NEAR = 15, FIGURES_FAR = 320;
/** Someone drawn is let go only this much further off, or this much further down the nearest, so nobody flickers at the edge. */
export const LET_GO = 10, LET_GO_RANK = 4;
/**
 * Nobody nearer than FIGURES_NEAR is left drawn as nothing while the crowd there is at most this many: in a full market
 * the nearest are drawn whole past MOST_DRAWN, and those beyond FIGURES_NEAR give way to them (they stand as figures). A full taproom at nine is about 47 near.
 */
export const MOST_NEAR = 48;

/** Where someone stands (NaN until known). */
export interface Placed { readonly x: number; readonly z: number }

/** Those of `known` to start drawing whole, and those to let go, seen from (x, z); `drawn`: whether one is whole now. */
export function weighCrowd(known: ReadonlyMap<string, Placed>, x: number, z: number, drawn: (id: string) => boolean): { start: string[]; drop: string[] } {
  const by: { id: string; d: number }[] = [];
  for (const [id, k] of known) if (Number.isFinite(k.x)) by.push({ id, d: Math.hypot(k.x - x, k.z - z) });
  by.sort((a, b) => a.d - b.d);
  const start: string[] = [], drop: string[] = [];
  // (Those within FIGURES_NEAR come first by distance, so they are the first i; past them, the rest of the cap, if any.)
  const near = Math.min(MOST_NEAR, by.filter((b) => b.d < FIGURES_NEAR).length), most = Math.max(MOST_DRAWN, near);
  by.forEach(({ id, d }, i) => {
    const is = drawn(id);
    const keep = i < near || (is ? i < most + LET_GO_RANK && d < DRAWN_FAR + LET_GO : i < most && d < DRAWN_FAR);
    if (keep && !is) start.push(id);
    else if (!keep && is) drop.push(id);
  });
  return { start, drop };
}

/** Whether someone not drawn whole at `d` m from the eye stands as a figure. */
export const figureAt = (d: number): boolean => d > FIGURES_NEAR && d < FIGURES_FAR;
