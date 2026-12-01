/**
 * Shorthand for the hand-made people's writing (src/setting/classic/households): who someone already knows, and how.
 */
import type { InhabitantDef } from '../../contract';

export type Known = InhabitantDef['knows'][number];

/** Someone they know: the ties between them, then liking, trust and respect (-1..1), and how well they know them (0..1). */
export const knows = (other: string, ties: readonly string[], liking: number, trust: number, respect: number, familiarity: number): Known =>
  ({ other, ties, liking, trust, respect, familiarity });
