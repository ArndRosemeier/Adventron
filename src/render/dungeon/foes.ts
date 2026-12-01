/**
 * How the cellar's people look and move as Actors people: goblins, smugglers, the walking dead, ghouls. Each
 * one's body and rags from the setting's creature (race, height, outfit, skin) and its seed, and the clip
 * for what the den says it does. `FOE_CLIPS`, `FOE_GARMENTS` and `FOE_HAIR` are what `npm run packs`
 * (tools/packs/actors.mjs) copies for them besides the hero's: keep them plain quoted lists.
 */
import { faceShape, LIVING } from '../living';
import { Rng, deriveSeed } from '@futuremagic/core';
import type { CharacterPatch } from '@actors/generator';
import type { RaceId } from '@actors/human';
import type { CreatureDef, WarnTurn } from '../../setting/contract';

/** Clips only the cellar's people play: the dead shamble and claw, the hurt reel, the meek kneel. */
export const FOE_CLIPS = ['zombie idle', 'zombie walk', 'zombie scratch', 'hook', 'hit to head', 'repair (kneeling)', 'sword slash C'];

type Humanoid = Extract<CreatureDef['body'], { kind: 'humanoid' }>;

/** Worn, undyed and dirty cloth; leather. */
const DRAB = ['#5a4a32', '#4e4434', '#62563e', '#3f382c', '#6a5c44'];
const GRAVE = ['#5f5c52', '#4f4c44', '#6b665a'];
const LEATHER = ['#3a2416', '#2a1d14', '#4a3020'];

/** Everything the foes wear (Actors' human pack ids). */
export const FOE_GARMENTS = [
  'briefs', 'bra', 'med-tunic', 'med-long-tunic', 'med-hose', 'med-jerkin', 'med-belt', 'leather-boots', 'hood-down', 'wool-pants',
  'med-gambeson', 'med-hauberk', 'med-coif', 'med-tabard', 'gauntlet-gloves',
];
/** The foes' hairstyles (Actors' human pack ids): the first eight a man's, the rest a woman's. */
export const FOE_HAIR = [
  'hair-short02', 'hair-short03', 'hair-short04', 'hair-short-messy', 'hair-shaggy', 'hair-short-grump', 'hair-swept-back', 'hair-short-curls',
  'hair-long01', 'hair-braid01', 'hair-ponytail01', 'hair-french-braid', 'hair-double-braid', 'hair-braid-bun', 'hair-bun', 'hair-unkempt-braid',
];
const MEN_HAIR = FOE_HAIR.slice(0, 8), WOMEN_HAIR = FOE_HAIR.slice(8);
/** Natural hair colours. */
const HAIR_COLORS = ['#2a1d14', '#3b2417', '#4a3020', '#6a4a2a', '#8a6a3a', '#b08a50', '#c8a868', '#1c1814', '#7a3a1e'];

/** A hold's wardens: steel-grey mail over quilting, a tabard in the hold's deep red, dark hose. */
const HOLD_RED = ['#6e2222', '#64201f', '#742a24'];
const HOSE = ['#3b3a33', '#33302a'];

/** Grey, white and dead-straw hair of the dead that walk. */
const GRAVE_HAIR = ['#8a8580', '#b0aca4', '#6e6a5e', '#a89a78'];

/** Hair and beard: the living rough and unkempt, goblins a few shaggy tufts, ghouls lank grey, bones none. */
function hairOf(b: Humanoid, female: boolean, r: Rng): CharacterPatch {
  if (b.bones) return { hair: null, beard: 'none', stubble: 0 };
  if (b.gaunt) return { hair: r.chance(0.7) ? r.pick(['hair-long01', 'hair-shaggy']) : null, hairColor: r.pick(GRAVE_HAIR), beard: 'none', stubble: 0 };
  // Dwarves: long, braided or forked beards (and under a mail coif no hair to poke through).
  if (b.race === 'dwarf') return { hair: b.outfit === 'guard' ? null : r.pick(female ? WOMEN_HAIR : MEN_HAIR), hairColor: r.pick(HAIR_COLORS), beard: female ? 'none' : r.pick(['long', 'braided', 'forked', 'full'] as const), stubble: female ? 0 : r.range(0.3, 0.7) };
  if (b.race === 'goblin') return { hair: r.chance(0.5) ? r.pick(['hair-shaggy', 'hair-short-messy']) : null, hairColor: r.pick(['#1c1814', '#2a1d14', '#3b2417']), beard: 'none', stubble: 0 };
  return {
    hair: r.pick(female ? WOMEN_HAIR : MEN_HAIR), hairColor: r.pick(HAIR_COLORS),
    beard: female ? 'none' : r.chance(0.5) ? r.pick(['short', 'full', 'mustache', 'goatee'] as const) : 'none',
    stubble: female ? 0 : r.range(0.3, 0.8),
  };
}

/** The look of creature `id` of kind `def` (seeded: the same cellar shows the same people). */
export function foeLook(def: CreatureDef, seed: number, id: number): CharacterPatch {
  const b = def.body as Humanoid;
  const r = new Rng(deriveSeed(seed, 'foe look', def.id, id));
  const female = !b.bones && r.chance(0.25);
  const colors: Record<string, string> = {};
  const wear = (garment: string, c: string): string => { colors[garment] = c; return garment; };
  const under = ['briefs', ...(female ? ['bra'] : [])];
  const outfit = b.outfit === 'bandit'
    ? [...under, wear('med-tunic', r.pick(DRAB)), wear('med-hose', r.pick(DRAB)), wear('med-jerkin', r.pick(LEATHER)), wear('med-belt', r.pick(LEATHER)),
      wear('leather-boots', r.pick(LEATHER)), ...(r.chance(0.6) ? [wear('hood-down', r.pick(DRAB))] : [])]
    : b.outfit === 'guard'
      ? [...under, wear('med-hose', r.pick(HOSE)), 'med-gambeson', 'med-hauberk', 'med-coif', wear('med-tabard', r.pick(HOLD_RED)), wear('med-belt', r.pick(LEATHER)),
        wear('gauntlet-gloves', r.pick(LEATHER)), wear('leather-boots', r.pick(LEATHER))]
    : b.outfit === 'grave'
      ? [...under, wear('med-long-tunic', r.pick(GRAVE))]
      : [...under, wear('med-tunic', r.pick(DRAB)), wear('wool-pants', r.pick(DRAB))];
  return {
    race: b.race as RaceId, race2: null, raceMix: 0, raceSize: 0.5,
    body: { gender: female ? 0 : 1, ageYears: r.range(22, 55), ...(b.gaunt ? { weight: 0.1, muscle: 0.2 } : {}) },
    ...(b.skin && !b.bones ? { skinColor: b.skin } : {}),
    ...(b.bones ? { skeletal: true, skeletalLook: { bone: b.skin ?? '#d8ccb4', glow: '#4dc8ff', glowStrength: 0.6, dryness: 0.7 } } : {}),
    outfit, garmentColors: colors, anatomy: false, animation: 'idle', seed: r.float(),
    ...hairOf(b, female, r),
    ...LIVING, shape: faceShape(r),
  };
}

/** What a foe does this frame, as the den and the fight say. */
export interface FoeDoing {
  readonly dead: boolean;
  readonly speed: number;
  /** In a fight or on guard (weapon drawn, fight stance). */
  readonly fighting: boolean;
  /** Kneeling (begging) or bent over (rummaging). */
  readonly low: 'beg' | 'rummage' | null;
  /** The blow under way (its kind), or a flinch. */
  readonly action: 'stab' | 'swing_1h' | 'slam' | 'flinch' | null;
  /** Which of two blows (alternates). */
  readonly variant: number;
  /** What a hold's warden shows now (game/hold.ts), standing still: the gesture of the turn. */
  readonly signal?: WarnTurn | null;
}

/**
 * The gesture of each turn of a hold's wardens (plan 11.6), motion-capture takes cut into clips : a
 * raised hand (the free one) for a warning, a wave for a friend; a shaken head settles it. A last warning has no clip of its own: the
 * weapons are drawn (`armed`, the grip changes) and they stand in their fighting stance (null here).
 */
export const SIGNAL_CLIPS: Readonly<Record<WarnTurn, string | null>> = { warn: 'raised hand', last: null, settle: 'shake head', greet: 'wave hello' };

/** The clip for it; the dead and the gaunt (ghouls) shamble and claw. */
export function foeClip(def: CreatureDef, d: FoeDoing): string {
  const b = def.body as Humanoid;
  const dead = !!(b.bones || b.gaunt);
  if (d.dead) return 'death';
  if (d.action === 'flinch') return d.variant % 2 ? 'hit to head' : 'hit to chest';
  if (d.action === 'stab') return 'sword slash C';
  if (d.action === 'swing_1h') return d.variant % 2 ? 'sword slash B' : 'sword slash A';
  if (d.action === 'slam') return dead ? 'zombie scratch' : 'hook';
  const gesture = d.signal && d.speed < 0.2 && !dead && !d.low ? SIGNAL_CLIPS[d.signal] : null;
  if (gesture) return gesture;
  if (d.speed > 2.6) return 'run loop';
  if (d.speed > 0.2) return dead ? 'zombie walk' : 'walk';
  if (d.low === 'beg') return 'repair (kneeling)';
  if (d.low === 'rummage') return 'crouch';
  if (dead) return 'zombie idle';
  return d.fighting ? (b.held ? 'sword idle' : 'fight stance') : 'idle';
}
