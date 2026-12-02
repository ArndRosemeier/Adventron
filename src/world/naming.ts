/**
 * What a settlement is called (plan 3d): a first part and a last from the setting's words, drawn from the world's seed
 * and the settlement's id, so everyone (its people, the map) names it the same. A settlement by the sea ends in a
 * harbour's word. Pure.
 */
import { deriveSeed, Rng } from '@futuremagic/core';

export interface SettlementWords {
  readonly starts: readonly string[];
  readonly ends: readonly string[];
  readonly bySea: readonly string[];
}

/** The name of settlement `id` (by the sea or not) in the world of `seed`. */
export function settlementName(seed: number, id: string, bySea: boolean, words: SettlementWords): string {
  const r = new Rng(deriveSeed(seed, 'settlement-name', id));
  const start = r.pick(words.starts);
  const ends = (bySea && words.bySea.length ? words.bySea : words.ends).filter((e) => !start.toLowerCase().endsWith(e.slice(0, 2)));
  return start + r.pick(ends.length ? ends : words.ends);
}
