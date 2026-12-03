/**
 * What a settlement's people know of the land about them before anyone sets foot in it (the start of the world, not
 * of the player): where foes keep, from living near them, from working out of doors, or from where word gathers.
 * Ground truth is the land's camps (world/wilds.ts); who knows which is their home, their trade, their nature and the
 * seed. Nothing here is placed for the player. Pure.
 */
import { deriveSeed, hashToFloat } from '@futuremagic/core';
import { campRisk, type Wild } from '../world/wilds';

/** Camps this near a settlement are talked of in it (m); the nearest few at most. */
export const LORE_REACH = 1600;
export const LORE_MOST = 6;
/** Everyone living this near a camp knows it (m): its foes are seen from the fields, and neighbours talk. */
const NEAR_HOME = 700;
/** Those whose work is out of doors (they see the land), and those where word gathers (they hear it all). */
const ABROAD = ['hunter', 'woodcutter', 'shepherd', 'carter', 'guard', 'farmer', 'fisher', 'herbalist'];
const HEARS_ALL = ['innkeeper', 'reeve', 'elder'];

/** A person as the lore reads them: where they live, their trade's tags, how outgoing they are (0..1). */
export interface LoreReader {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly tags: readonly string[];
  readonly extraversion: number;
}

/** Does `p` know of `camp`? Near it, out on the land for their work, where word gathers, or told it over the years. */
export function knowsCamp(seed: number, p: LoreReader, camp: Wild): boolean {
  if (p.tags.includes('child')) return Math.hypot(camp.x - p.x, camp.z - p.z) <= NEAR_HOME / 2;
  const far = Math.hypot(camp.x - p.x, camp.z - p.z);
  if (far <= NEAR_HOME) return true;
  if (p.tags.some((t) => HEARS_ALL.includes(t) || ABROAD.includes(t))) return true;
  // Everyone else: the nearer and the more they talk with others, the likelier they have heard.
  const chance = (0.25 + 0.45 * p.extraversion) * Math.max(0, 1 - (far - NEAR_HOME) / LORE_REACH);
  return hashToFloat(deriveSeed(seed, 'knows camp', p.id, camp.place)) < chance;
}

/**
 * Word from farther off (m): of each band of strength (HEARD_BAND levels, size counted in), the nearest camp within this
 * is heard of too, by those it reaches (knowsCamp: those out on the land, and where word gathers). A settlement knows its
 * own dangers, and of the worse and the lesser ones further out, the nearest: so from anywhere there is word of where
 * to go on to, whatever one's strength (tools/audit/ladder.ts reads the whole land for it).
 */
export const HEARD_REACH = 6000;
const HEARD_BAND = 2;

/** The camps a settlement at (x, z) talks of: those within reach, nearest first; then the nearest of each strength further off. */
export function campsTalkedOf(camps: (x: number, z: number, reach: number) => Wild[], x: number, z: number): Wild[] {
  const near = camps(x, z, LORE_REACH).slice(0, LORE_MOST);
  const band = (c: Wild) => Math.floor((campRisk(c, 0) - 1) / HEARD_BAND);
  const bands = new Set(near.map(band)), out = [...near];
  for (const c of camps(x, z, HEARD_REACH)) {
    if (bands.has(band(c))) continue;
    bands.add(band(c));
    out.push(c);
  }
  return out;
}
