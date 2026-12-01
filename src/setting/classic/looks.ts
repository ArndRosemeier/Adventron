/**
 * How the land's hand-made people look (src/setting/classic/inhabitants.ts), by inhabitant id: their body, hair and
 * what they wear, in Actors' human pack ids (src/render/people/looks.ts puts a look on a character). A look is
 * configurable here and seeded where it says `vary`: the seed picks the fine detail (the face's shape, a shade of a
 * colour, a year or two), so the same person looks the same in every game of one world, and a little different in
 * another. Pure data.
 */

/** What a person wears: a garment of the pack and its colour. */
export interface Worn {
  readonly garment: string;
  readonly color?: string;
}

export interface PersonLook {
  readonly sex: 'man' | 'woman';
  /** Years (the pack's people are 18 or older). */
  readonly age: number;
  /** Standing height (m). */
  readonly height: number;
  /** Build, 0..1 each (0.5 ordinary). */
  readonly muscle: number;
  readonly weight: number;
  readonly skin: string;
  /** A hairstyle of the pack, or none. */
  readonly hair: string | null;
  readonly hairColor: string;
  readonly beard: 'none' | 'full' | 'long' | 'short' | 'braided' | 'forked';
  /** Painted stubble, 0..1. */
  readonly stubble: number;
  readonly eyes: string;
  readonly wear: readonly Worn[];
  /** How much the seed may vary it: years either way, and how far a colour's shade may move (0..1). */
  readonly vary: { readonly years: number; readonly colors: number };
}

import { castLooks } from './households/looks';

/** Worn leather, sooty and dark. */
const LEATHER = '#3a281a';
/** Undyed linen, and wool dyed with madder. */
const OATMEAL = '#b3a68a', MADDER = '#7a3b2e';

export const looks: Readonly<Record<string, PersonLook>> = {
  // A burly smith in his fifties, his beard gone grey and cut short of the sparks, in work clothes: a linen shirt,
  // hose and a heavy leather jerkin over them that keeps the sparks off like a smith's apron (the pack has no apron).
  brannoc: {
    sex: 'man', age: 53, height: 1.8, muscle: 0.85, weight: 0.68, skin: '#c99a7c', eyes: '#4c5a5e',
    hair: 'hair-short-messy', hairColor: '#8b8680', beard: 'full', stubble: 0.5,
    wear: [
      { garment: 'briefs' }, { garment: 'med-tunic', color: OATMEAL }, { garment: 'med-hose', color: '#4a4036' },
      { garment: 'med-jerkin', color: LEATHER }, { garment: 'med-belt', color: '#2b1d12' }, { garment: 'leather-boots', color: '#2e2219' },
    ],
    vary: { years: 2, colors: 0.15 },
  },
  // His daughter, the youngest the pack makes: a plain madder-dyed dress, closed to the ground (the gored skirt's
  // open front showed a pale panel), her brown hair in a braid.
  wenna: {
    sex: 'woman', age: 18, height: 1.64, muscle: 0.45, weight: 0.42, skin: '#d6a98a', eyes: '#5a6a4c',
    hair: 'hair-french-braid', hairColor: '#5a3c22', beard: 'none', stubble: 0,
    wear: [
      { garment: 'briefs' }, { garment: 'bra' }, { garment: 'medieval-dress', color: MADDER },
      { garment: 'medieval-boots', color: '#3a2a1c' },
    ],
    vary: { years: 0, colors: 0.2 },
  },
  // The rest of the start town's people (src/setting/classic/households/looks.ts).
  ...castLooks,
};
