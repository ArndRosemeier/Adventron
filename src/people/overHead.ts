/**
 * What is written over a person's head (Arnd, 2 Dec: convenient over realistic): their name, and under it what they
 * do when the hero has dealings with it (the smith, the innkeeper, an adventurer); the rest their name alone. Pure.
 */
import type { CastDef, InhabitantDef } from '../setting/contract';
import { cap } from '../game/words';

/** A person's name, and what they do when it matters to the hero (else undefined). */
export function overHead(def: Pick<InhabitantDef, 'name' | 'known' | 'tags'>, adventures: boolean, rule: CastDef['overHead']): { readonly name: string; readonly what?: string } {
  if (!rule) return { name: def.name };
  if (adventures) return { name: def.name, what: rule.adventurer };
  // (Who follows the trade themselves is known by it, "the smith"; their kin by them, "the smith's girl".)
  const own = !def.known.includes("'s ");
  if (!own || !rule.trades.includes(def.tags[0] ?? '')) return { name: def.name };
  return { name: def.name, what: cap(def.known.replace(/^(the|a|an) /i, '')) };
}
