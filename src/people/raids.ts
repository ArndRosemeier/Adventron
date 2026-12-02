/**
 * Raids (plan 5a): the land's raiders (goblins, bandits) now and then come down on a settlement near their camp by
 * night and carry someone off, and hold them at their camp until someone frees them or, days later, they get away.
 * All of it falls on fixed days and minutes from the seed, so the world is the same whether anyone watches or not:
 * which nights a settlement is raided, from which camp, whom they take (one of the households nearest that camp) and
 * when the one taken would get away by themselves. Nothing here is placed for the player. Pure.
 */
import { deriveSeed, hashToFloat } from '@futuremagic/core';
import type { Wild } from '../world/wilds';

/** The kinds of foe that carry people off. */
export const RAIDERS: ReadonlySet<string> = new Set(['goblin', 'bandit']);
/** Raiders' camps this near a settlement (m) raid it; the nearer, the oftener. */
export const RAID_REACH = 1200;
/** On average a settlement within reach of raiders is raided once in this many days. */
const RAID_EVERY = 6;
/** Raids are by night, between these hours. */
const RAID_FROM = 20.5, RAID_HOURS = 3;
/** One taken gets away by themselves after this many days (from, plus up to `HELD_MORE`), if nobody frees them first. */
const HELD_FROM = 5, HELD_MORE = 5;
/** Raids this many days before the world's people are first laid out are part of its past (those held then still are). */
export const RAID_PAST = HELD_FROM + HELD_MORE;
/** Whom raiders take: someone of one of this many households nearest their camp. */
const NEAREST_HOUSES = 3;

const DAY = 1440;

export interface Raid {
  /** Game minute it falls on. */
  readonly t: number;
  readonly camp: Wild;
  /** When the one taken gets away by themselves (game minute). */
  readonly free: number;
}

/** A settlement's raids from game minute `from` (inclusive) to `to` (exclusive), soonest first. `camps`: raiders' camps near it. */
export function raidsBetween(seed: number, settlement: string, camps: readonly Wild[], from: number, to: number): Raid[] {
  const raiders = camps.filter((c) => RAIDERS.has(c.foe) && c.far <= RAID_REACH);
  if (!raiders.length) return [];
  const out: Raid[] = [];
  for (let d = Math.floor(from / DAY) - 1; d * DAY < to; d++) {
    if (hashToFloat(deriveSeed(seed, 'raid', settlement, d)) >= 1 / RAID_EVERY) continue;
    const t = d * DAY + Math.round((RAID_FROM + RAID_HOURS * hashToFloat(deriveSeed(seed, 'raid hour', settlement, d))) * 60);
    if (t < from || t >= to) continue;
    // The camp: the nearer, the likelier.
    const weights = raiders.map((c) => 1 / Math.max(100, c.far));
    let pick = hashToFloat(deriveSeed(seed, 'raid camp', settlement, d)) * weights.reduce((a, b) => a + b, 0), camp = raiders[0];
    for (let i = 0; i < raiders.length; i++) { pick -= weights[i]; if (pick <= 0) { camp = raiders[i]; break; } }
    const free = t + Math.round((HELD_FROM + HELD_MORE * hashToFloat(deriveSeed(seed, 'raid held', settlement, d))) * DAY);
    out.push({ t, camp, free });
  }
  return out;
}

/** Someone a raid may take: where they live, and whether they can be taken now (not away, not already held). */
export interface Takeable {
  readonly id: string;
  readonly household: string;
  readonly x: number;
  readonly z: number;
}

/** Whom `raid` takes, of `people`: someone of the households nearest its camp, by the seed. Null: nobody to take. */
export function takenBy(seed: number, settlement: string, raid: Raid, people: readonly Takeable[]): string | null {
  if (!people.length) return null;
  const houses = new Map<string, number>();
  for (const p of people) houses.set(p.household, Math.min(houses.get(p.household) ?? Infinity, Math.hypot(p.x - raid.camp.x, p.z - raid.camp.z)));
  const nearest = new Set([...houses].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).slice(0, NEAREST_HOUSES).map(([h]) => h));
  const pool = people.filter((p) => nearest.has(p.household)).map((p) => p.id).sort();
  return pool[Math.floor(hashToFloat(deriveSeed(seed, 'raid whom', settlement, raid.t)) * pool.length)] ?? null;
}
