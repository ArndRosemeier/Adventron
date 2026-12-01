/**
 * Parties (plan 4c, A7): adventurers who go out together, by their own choosing, and leave by their own reasons. Two
 * who like each other well enough throw in together, a third and more join the one they like best; out together they
 * fare better. One leaves for a wound, for a quarrel after a day out (over the takings, by a sour nature and little
 * liking), or for word from home (someone of their house taken or gone missing). Nothing here names a person; the same
 * rules hold for everyone. Pure.
 */
import { deriveSeed, hashToFloat } from '@futuremagic/core';

/** At most this many in a party. */
export const PARTY_MOST = 5;

/** A party: its members (the first leads: where they go, the rest go), and since when. */
export interface Party {
  readonly id: string;
  readonly members: string[];
  readonly since: number;
}

/** Why someone leaves a party (said aloud as `left`'s `why`). */
export type Leaving = 'hurt' | 'quarrel' | 'home';

/** What these rules read of two people, each towards the other. */
export interface Pair {
  /** How much `a` likes `b`, and `b` likes `a` (-1..1). */
  readonly liking: readonly [number, number];
  /** How well they know each other (0..1, the lesser). */
  readonly familiarity: number;
  /** `a`'s extraversion and agreeableness (0..1): the outgoing and the kindly ask and agree sooner. */
  readonly extraversion: number;
  readonly agreeableness: number;
}

/** Does `a` throw in with `b` this morning (day `d`)? Both must like the other at least a little. Seeded by both and the day. */
export function throwsIn(seed: number, a: string, b: string, p: Pair, d: number): boolean {
  if (p.liking[0] < 0 || p.liking[1] < 0) return false;
  const chance = Math.max(0, Math.min(0.8, 0.1 + 0.25 * p.extraversion + 0.15 * p.agreeableness + 0.4 * Math.min(p.liking[0], p.liking[1]) + 0.2 * p.familiarity));
  return hashToFloat(deriveSeed(seed, 'throw in', a, b, d)) < chance;
}

/** After a day out won together: do `a` and `b` fall out over the takings? Seeded by both and when. */
export function fallOut(seed: number, a: string, b: string, t: number, sour: { readonly agreeableness: [number, number]; readonly liking: [number, number] }): boolean {
  const kind = Math.min(sour.agreeableness[0], sour.agreeableness[1]), like = Math.min(sour.liking[0], sour.liking[1]);
  const chance = Math.max(0.01, Math.min(0.5, 0.06 + 0.3 * (0.5 - kind) - 0.25 * like));
  return hashToFloat(deriveSeed(seed, 'fall out', a < b ? a : b, a < b ? b : a, Math.round(t * 60))) < chance;
}
