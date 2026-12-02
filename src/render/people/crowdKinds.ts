/**
 * What the crowd's far tier (farFigures.ts) is baked from, and which of it each person is drawn as: Actors' crowd
 * figures (one merged mesh per kind, its clips baked into a pose atlas and played on the GPU) in a few kinds that
 * between them cover how the land's people dress (a man in tunic and hose, a woman in chemise and skirt, a woman in a
 * dress), each man of a kind in his own colours, skin, hair, height and build. Pure data and pure functions.
 */
import type { PersonLook } from '../../setting/classic/looks';

/** The body shapes the kinds are baked on (Actors' sliders), and the clips every build bakes. */
export const CROWD_BUILDS = {
  man: { gender: 1, ageYears: 35, muscle: 0.55, weight: 0.5, height: 0.5 },
  woman: { gender: 0, ageYears: 32, muscle: 0.4, weight: 0.45, height: 0.45 },
} as const;
export type CrowdBuildId = keyof typeof CROWD_BUILDS;
export const CROWD_CLIPS = ['idle', 'walk', 'sit'] as const;
export type CrowdClip = (typeof CROWD_CLIPS)[number];

/** One kind: its build, what it wears baked in, the pieces a man may show or not, and the garments he colours (in order). */
export interface CrowdKindDef {
  readonly id: string;
  readonly build: CrowdBuildId;
  readonly outfit: readonly string[];
  /** Baked colours of what nobody recolours (belts, boots, hoods). */
  readonly colors: Readonly<Record<string, string>>;
  readonly options: readonly string[];
  readonly tints: readonly (readonly string[])[];
  readonly max: number;
}

/** The hairstyles a kind keeps (Actors cuts at most four hair textures into one kind), each other one drawn as the nearest. */
const MEN_HAIR: Readonly<Record<string, string>> = {
  'hair-short02': 'hair-short02', 'hair-short03': 'hair-short02', 'hair-short-swept': 'hair-short02', 'hair-short-messy': 'hair-short02',
  'hair-short-curls': 'hair-short02', 'hair-shaggy': 'hair-shaggy', 'hair-unkempt-braid': 'hair-shaggy', 'hair-long01': 'hair-long01',
};
const WOMEN_HAIR: Readonly<Record<string, string>> = {
  'hair-braid01': 'hair-braid01', 'hair-double-braid': 'hair-braid01', 'hair-french-braid': 'hair-braid01', 'hair-unkempt-braid': 'hair-braid01',
  'hair-bun': 'hair-bun', 'hair-braid-bun': 'hair-bun', 'hair-long01': 'hair-long01', 'hair-long-waves': 'hair-long01', 'hair-ponytail01': 'hair-ponytail01',
};
const uniq = (m: Readonly<Record<string, string>>): string[] => [...new Set(Object.values(m))];

const LEATHER = { 'med-belt': '#2b1d12', 'medieval-boots': '#3a2a1c', 'hood-down': '#5a4a3a' };
export const CROWD_KINDS: readonly CrowdKindDef[] = [
  { id: 'man', build: 'man', outfit: ['briefs', 'med-tunic', 'med-hose', 'med-belt', 'medieval-boots'], colors: LEATHER, options: [...uniq(MEN_HAIR), 'hood-down', 'med-jerkin'], tints: [['med-tunic'], ['med-hose'], ['med-jerkin']], max: 160 },
  { id: 'woman', build: 'woman', outfit: ['briefs', 'bra', 'laced-chemise', 'gored-skirt', 'med-belt', 'medieval-boots'], colors: LEATHER, options: [...uniq(WOMEN_HAIR), 'hood-down', 'med-jerkin'], tints: [['laced-chemise'], ['gored-skirt'], ['med-jerkin']], max: 128 },
  { id: 'woman-dress', build: 'woman', outfit: ['briefs', 'bra', 'medieval-dress', 'medieval-boots'], colors: LEATHER, options: [...uniq(WOMEN_HAIR), 'hood-down', 'med-mantle'], tints: [['medieval-dress'], ['med-mantle']], max: 96 },
];

/** Garments over the body's upper half, those that hang to the feet, those of the legs, and those worn over the rest. */
const UPPER = /tunic|gambeson|gown|dress|robe|shirt|chemise|blouse|coat/;
const TO_FEET = /gown|dress|robe|long-tunic/;
const LOWER = /hose|trouser|pants|skirt|breeches/;
const OVER = /jerkin|mantle|bodice|tabard|surcoat/;

/** How one person is drawn as a crowd figure: kind, colours (sRGB hex), the pieces shown, and size against the build. */
export interface CrowdFigureLook {
  readonly kind: string;
  readonly build: CrowdBuildId;
  readonly skin: string;
  readonly hair: string;
  readonly tints: string[];
  readonly show: string[];
  /** Broader or slimmer than the build (x and z scale, 1 the build's). */
  readonly girth: number;
}

/** Person `look` as a crowd figure. */
export function crowdFigureOf(look: PersonLook): CrowdFigureLook {
  const worn = look.wear.map((w) => w.garment);
  const long = worn.some((g) => TO_FEET.test(g)), woman = look.sex !== 'man';
  const kind = !woman ? 'man' : long && !worn.some((g) => /skirt/.test(g)) ? 'woman-dress' : 'woman';
  let upper: string | null = null, lower: string | null = null, over: string | null = null;
  for (const w of look.wear) {
    if (!w.color) continue;
    if (OVER.test(w.garment)) over = w.color;
    else if (UPPER.test(w.garment)) { upper = w.color; if (TO_FEET.test(w.garment)) lower ??= w.color; }
    else if (LOWER.test(w.garment)) lower = w.color;
  }
  upper ??= '#7a6a55';
  const hairs = woman ? WOMEN_HAIR : MEN_HAIR, hair = look.hair ? hairs[look.hair] ?? null : null;
  const show: string[] = [];
  if (hair) show.push(hair);
  if (worn.includes('hood-down')) show.push('hood-down');
  // (A dress kind's second colour is its mantle; the others' third their jerkin or whatever is worn over.)
  if (over) show.push(kind === 'woman-dress' ? 'med-mantle' : 'med-jerkin');
  const tints = kind === 'woman-dress' ? [lower ?? upper, over ?? upper] : [upper, lower ?? upper, over ?? upper];
  return { kind, build: woman ? 'woman' : 'man', skin: look.skin, hair: look.hair ? look.hairColor : look.skin, tints, show, girth: 1 + (look.weight - 0.5) * 0.35 + (look.muscle - 0.5) * 0.15 };
}

/** The walk clip's own pace for a body 1.75 m tall, m/s (the hero's PACE.walk). */
export const CROWD_WALK_PACE = 1.4;
/** Moving at least this fast (m/s) a figure walks; else it stands (or sits). */
export const CROWD_WALKING = 0.25;

/** The clip a figure plays and how fast: walking at `speed` m/s (eased), `tall` m tall, sitting or not. */
export function crowdClipFor(speed: number, tall: number, sitting: boolean): { clip: CrowdClip; speed: number } {
  if (speed > CROWD_WALKING) return { clip: 'walk', speed: Math.min(1.8, Math.max(0.5, speed / (CROWD_WALK_PACE * tall / 1.75))) };
  return { clip: sitting ? 'sit' : 'idle', speed: 1 };
}
