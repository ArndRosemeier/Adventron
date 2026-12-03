/**
 * The one scale of danger (D58, D69): how strong a foe is against a hero of a level, read the same by the fight's ward,
 * by the experience a foe gives, by the camps' foes scaled to their levels, and by what people make of a camp when the
 * hero asks about it. Pure.
 */
import type { GrowthDef } from './contract';

/** The foe danger that is an even fight for a hero of `level`. */
export const evenDanger = (g: GrowthDef, level: number): number => g.even.base + g.even.step * (level - 1);

/**
 * How many even fights' worth a lone hero takes on at once and comes through (their flasks at hand, foes not all at
 * them at once): fit to the play-throughs of rounds 10 to 22, where two goblins of the hero's level were won against
 * time and again, and three were held off only barely or not at all.
 */
export const SOLO = 2.5;

/**
 * The level a band of foes of total `danger` is an even fight for, for one alone (not rounded): a hero of that level
 * comes through, one a level below hardly, two below not at all.
 */
export const levelAlone = (g: GrowthDef, danger: number): number => (danger / SOLO - g.even.base) / g.even.step + 1;
