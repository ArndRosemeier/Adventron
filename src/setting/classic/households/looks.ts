/**
 * How the start town's hand-made people look (src/setting/classic/households), by id, in the form of
 * src/setting/classic/looks.ts: each written to fit who they are (their trade's clothes, their years, their build),
 * and no two alike (test/cast.test.ts).
 */
import type { PersonLook, Worn } from '../looks';

/** Skins, fair to dark. */
const FAIR = '#e8c4a8', PALE = '#dcb093', ROSY = '#d6a98a', RUDDY = '#c99a7c', OLIVE = '#b98a66', TAN = '#a87653', BROWN = '#8a5a3c', DARK = '#5e3a25';
/** Hair. */
const BLACK = '#1e1a17', DARKBROWN = '#3b2a1e', BROWNHAIR = '#5a3c22', CHESTNUT = '#7a4a2a', AUBURN = '#8b3f22', RED = '#a0461f', BLOND = '#c9a36a', FLAXEN = '#d8c08c', GREY = '#8b8680', WHITE = '#d8d4cc', PEPPER = '#5c5752';
/** Dyes: undyed linen and wool, madder, woad, weld, walnut, oak-gall, and the dear ones. */
const LINEN = '#b3a68a', WOOL = '#8f8571', MADDER = '#7a3b2e', ROSE = '#a35a52', WOAD = '#3e5670', SKY = '#6f8aa3', WELD = '#b59a3e', GREEN = '#4f6040', WALNUT = '#4a3626', GALL = '#55524c', BLACKCLOTH = '#22201e', PURPLE = '#4a2f4f', SAFFRON = '#c08a2a', CREAM = '#d9cfb4', RUST = '#8a4a2a', TEAL = '#2f5a58';
const LEATHER = '#3a281a', TAN_LEATHER = '#6a4a2c';

const MAN: readonly Worn[] = [{ garment: 'briefs' }];
const WOMAN: readonly Worn[] = [{ garment: 'briefs' }, { garment: 'bra' }];
const w = (garment: string, color?: string): Worn => (color ? { garment, color } : { garment });

/** A look: sex, years, height (m), muscle and weight (0..1), skin, eyes, hair and its colour, beard, stubble, clothes. */
function look(sex: 'man' | 'woman', age: number, height: number, muscle: number, weight: number, skin: string, eyes: string, hair: string | null, hairColor: string, beard: PersonLook['beard'], stubble: number, wear: readonly Worn[]): PersonLook {
  return { sex, age, height, muscle, weight, skin, eyes, hair, hairColor, beard, stubble, wear: [...(sex === 'man' ? MAN : WOMAN), ...wear], vary: { years: age > 60 ? 3 : 1, colors: 0.15 } };
}

const BLUE = '#4c6a80', GREYEYE = '#6a7378', HAZEL = '#6a5a3a', BROWNEYE = '#4a3424', GREENEYE = '#5a6a4c', DARKEYE = '#2e2420';

export const castLooks: Readonly<Record<string, PersonLook>> = {
  // The quay.
  osric: look('man', 62, 1.78, 0.6, 0.62, TAN, GREYEYE, 'hair-short-grump', WHITE, 'full', 0.4,
    [w('med-long-tunic', WOAD), w('wool-pants', GALL), w('med-mantle', BLACKCLOTH), w('med-belt', LEATHER), w('pirate-boots', LEATHER)]),
  nell: look('woman', 23, 1.6, 0.35, 0.3, FAIR, GREENEYE, 'hair-bun', RED, 'none', 0,
    [w('square-neck-gown', TEAL), w('medieval-boots', WALNUT)]),
  selwyn: look('man', 54, 1.74, 0.35, 0.35, PALE, HAZEL, 'hair-short-swept', PEPPER, 'short', 0.2,
    [w('embroidered-tunic', PURPLE), w('med-hose', BLACKCLOTH), w('med-mantle', '#2a2a40'), w('med-belt', '#2b1d12'), w('pointed-shoes', BLACKCLOTH)]),
  rosamund: look('woman', 44, 1.66, 0.3, 0.5, FAIR, BLUE, 'hair-braid-bun', BLOND, 'none', 0,
    [w('long-gown', '#5a2a4a'), w('veil', CREAM), w('pointed-shoes', '#3a2030')]),
  bram: look('man', 29, 1.9, 0.95, 0.7, RUDDY, BROWNEYE, 'hair-short02', CHESTNUT, 'short', 0.6,
    [w('med-tunic', WOOL), w('wool-pants', WALNUT), w('med-belt', LEATHER), w('leather-boots', LEATHER)]),
  cade: look('man', 21, 1.76, 0.7, 0.4, RUDDY, BROWNEYE, 'hair-shaggy', CHESTNUT, 'none', 0.5,
    [w('viking-tunic', RUST), w('viking-pants', WOOL), w('med-belt', TAN_LEATHER), w('viking-boots', LEATHER)]),
  ewan: look('man', 46, 1.72, 0.65, 0.5, TAN, BLUE, 'hair-short-messy', DARKBROWN, 'long', 0.3,
    [w('med-tunic', SKY), w('wool-pants', GALL), w('med-jerkin', '#4a3a2a'), w('pirate-boots', '#2a2018')]),
  morwen: look('woman', 43, 1.6, 0.55, 0.75, TAN, HAZEL, 'hair-curly-long', DARKBROWN, 'none', 0,
    [w('peasant-blouse', LINEN), w('skirt-tiered', WOAD), w('bodice', WALNUT), w('medieval-boots', LEATHER)]),
  kit: look('man', 18, 1.74, 0.5, 0.3, TAN, BLUE, 'hair-short-curls', BROWNHAIR, 'none', 0.1,
    [w('med-tunic', CREAM), w('med-hose', SKY), w('cloth-shoes', WOOL)]),
  agathe: look('woman', 59, 1.58, 0.35, 0.3, RUDDY, GREENEYE, 'hair-unkempt-braid', GREY, 'none', 0,
    [w('medieval-dress', GREEN), w('hood-down', '#3a4030'), w('medieval-boots', WALNUT)]),
  leofric: look('man', 33, 1.8, 0.7, 0.45, BROWN, DARKEYE, 'hair-long01', BLACK, 'braided', 0.4,
    [w('med-tunic', '#7a6a4a'), w('wool-pants', WOAD), w('med-belt', TAN_LEATHER), w('pirate-boots', LEATHER)]),

  // Round the market.
  isolde: look('woman', 73, 1.62, 0.25, 0.35, PALE, GREYEYE, null, WHITE, 'none', 0,
    [w('priestess-robe', CREAM), w('veil', '#efe8d8'), w('cloth-shoes', LINEN)]),
  fenn: look('man', 19, 1.82, 0.3, 0.2, FAIR, BLUE, 'hair-short04', FLAXEN, 'none', 0.05,
    [w('monk-robe', '#8a7a5a'), w('med-belt', '#5a4a3a'), w('cloth-shoes', WOOL)]),
  garrick: look('man', 48, 1.76, 0.5, 0.85, ROSY, BROWNEYE, 'hair-short-slick', BROWNHAIR, 'forked', 0.2,
    [w('med-long-tunic', '#3a4a2a'), w('med-hose', BLACKCLOTH), w('med-tabard', MADDER), w('med-belt', '#2b1d12'), w('cuffed-boots', LEATHER)]),
  maud: look('woman', 45, 1.62, 0.35, 0.65, ROSY, BROWNEYE, 'hair-braid01', CHESTNUT, 'none', 0,
    [w('square-neck-gown', '#5a6a3a'), w('veil', LINEN), w('medieval-boots', WALNUT)]),
  edwin: look('man', 20, 1.8, 0.45, 0.35, ROSY, BROWNEYE, 'hair-long-side-part', BROWNHAIR, 'none', 0.3,
    [w('embroidered-tunic', '#7a2a2a'), w('med-hose', '#3a3a3a'), w('med-belt', '#2b1d12'), w('cuffed-knee-boots', '#2a2018')]),
  hob: look('man', 41, 1.7, 0.55, 0.9, ROSY, BLUE, null, '#8a6a4a', 'short', 0.4,
    [w('med-tunic', '#e0d8c4'), w('wool-pants', LINEN), w('med-belt', TAN_LEATHER), w('cloth-shoes', '#8a7a6a')]),
  elspeth: look('woman', 38, 1.64, 0.4, 0.4, PALE, GREYEYE, 'hair-ponytail01', DARKBROWN, 'none', 0,
    [w('laced-chemise', CREAM), w('gored-skirt', MADDER), w('medieval-boots', LEATHER)]),
  pip: look('woman', 18, 1.55, 0.4, 0.45, ROSY, HAZEL, 'hair-double-braid', FLAXEN, 'none', 0,
    [w('peasant-blouse', CREAM), w('skirt', WELD), w('cloth-shoes', LINEN)]),
  linnet: look('woman', 36, 1.68, 0.35, 0.25, PALE, BLUE, 'hair-french-braid', BLACK, 'none', 0,
    [w('medieval-dress', BLACKCLOTH), w('hood-down', GALL), w('medieval-boots', LEATHER)]),
  tilda: look('woman', 19, 1.63, 0.3, 0.35, PALE, BLUE, 'hair-long-waves', BLACK, 'none', 0,
    [w('medieval-dress', SKY), w('cloth-shoes', CREAM)]),
  piers: look('man', 52, 1.66, 0.35, 0.3, OLIVE, DARKEYE, 'hair-short03', GREY, 'none', 0.7,
    [w('med-tunic', WELD), w('med-hose', WALNUT), w('med-jerkin', TAN_LEATHER), w('pointed-shoes', TAN_LEATHER)]),
  tobin: look('man', 39, 1.86, 0.85, 0.6, OLIVE, BROWNEYE, 'hair-short-messy', BLACK, 'full', 0.5,
    [w('med-tunic', GREEN), w('wool-pants', WOOL), w('med-jerkin', '#5a4632'), w('leather-boots', TAN_LEATHER)]),
  wat: look('man', 19, 1.7, 0.55, 0.7, RUDDY, BLUE, 'hair-shaggy', RED, 'none', 0.2,
    [w('med-tunic', ROSE), w('wool-pants', WALNUT), w('cloth-shoes', WOOL)]),
  dunstan: look('man', 58, 1.72, 0.7, 0.8, RUDDY, GREYEYE, null, GREY, 'long', 0.5,
    [w('med-gambeson', '#7a6a50'), w('wool-pants', GALL), w('leather-boots', LEATHER)]),
  odo: look('man', 67, 1.72, 0.2, 0.2, FAIR, BLUE, 'hair-long-shag', WHITE, 'long', 0.3,
    [w('monk-robe', BLACKCLOTH), w('wide-brim-hat', '#2a2420'), w('cloth-shoes', GALL)]),

  // The streets and the edges.
  jory: look('man', 34, 1.78, 0.8, 0.55, TAN, HAZEL, 'hair-short02', BLOND, 'short', 0.4,
    [w('med-tunic', SAFFRON), w('wool-pants', WOOL), w('med-jerkin', LEATHER), w('riding-boots', LEATHER)]),
  agna: look('woman', 75, 1.52, 0.2, 0.3, RUDDY, HAZEL, 'hair-bun', WHITE, 'none', 0,
    [w('medieval-dress', WALNUT), w('veil', WOOL), w('cloth-shoes', WALNUT)]),
  aldric: look('man', 42, 1.8, 0.8, 0.55, TAN, BLUE, 'hair-short03', FLAXEN, 'full', 0.4,
    [w('med-tunic', LINEN), w('wool-pants', '#6a5a3a'), w('med-belt', LEATHER), w('wide-brim-hat', '#9a8a5a'), w('leather-boots', '#4a3220')]),
  gwen: look('woman', 40, 1.6, 0.5, 0.7, RUDDY, BLUE, 'hair-braid01', AUBURN, 'none', 0,
    [w('laced-chemise', LINEN), w('skirt-tiered', GREEN), w('bodice', '#5a3a2a'), w('cloth-shoes', WALNUT)]),
  sorrel: look('woman', 20, 1.7, 0.6, 0.35, RUDDY, BLUE, 'hair-ponytail01', AUBURN, 'none', 0,
    [w('med-tunic', '#7a6a3a'), w('wool-pants', WALNUT), w('med-belt', TAN_LEATHER), w('leather-boots', TAN_LEATHER)]),
  bertram: look('man', 72, 1.7, 0.45, 0.35, TAN, GREYEYE, null, WHITE, 'short', 0.6,
    [w('med-tunic', WOOL), w('wool-pants', '#5a5040'), w('hood-down', WALNUT), w('leather-boots', '#4a3a2a')]),
  col: look('man', 30, 1.74, 0.6, 0.45, BROWN, DARKEYE, 'hair-short-messy', DARKBROWN, 'none', 0.8,
    [w('med-tunic', '#6a5a4a'), w('wool-pants', '#4a4030'), w('cloth-shoes', '#4a3a2a')]),
  rowan: look('woman', 37, 1.74, 0.75, 0.4, OLIVE, GREYEYE, 'hair-braid01', DARKBROWN, 'none', 0,
    [w('med-gambeson', '#4a4a3a'), w('med-hose', BLACKCLOTH), w('med-tabard', WOAD), w('med-belt', LEATHER), w('cuffed-knee-boots', LEATHER)]),
  hale: look('man', 64, 1.76, 0.6, 0.8, OLIVE, DARKEYE, 'hair-short-grump', PEPPER, 'full', 0.6,
    [w('med-jerkin', '#4a3a2a'), w('med-tunic', '#5a2a2a'), w('wool-pants', GALL), w('leather-boots', LEATHER)]),
  mabyn: look('woman', 47, 1.66, 0.6, 0.85, ROSY, BROWNEYE, 'hair-curly-wild', CHESTNUT, 'none', 0,
    [w('peasant-blouse', '#e8e0d0'), w('gored-skirt', WOOL), w('cloth-shoes', GALL)]),
  greta: look('woman', 18, 1.6, 0.35, 0.25, ROSY, BROWNEYE, 'hair-long01', CHESTNUT, 'none', 0,
    [w('peasant-blouse', '#c8b8a0'), w('skirt', ROSE), w('cloth-shoes', WOOL)]),
  finch: look('man', 29, 1.72, 0.35, 0.25, DARK, DARKEYE, 'hair-short-curls', BLACK, 'none', 0.3,
    [w('embroidered-tunic', SAFFRON), w('med-hose', '#4a2a4a'), w('wide-brim-hat', '#5a2a2a'), w('pointed-shoes', '#4a2a2a')]),
  ida: look('woman', 70, 1.54, 0.3, 0.7, RUDDY, BLUE, 'hair-bun', GREY, 'none', 0,
    [w('medieval-dress', ROSE), w('hood-down', CREAM), w('cloth-shoes', LINEN)]),
  hugh: look('man', 44, 1.88, 0.9, 0.6, PALE, GREENEYE, 'hair-long01', BROWNHAIR, 'long', 0.5,
    [w('viking-tunic', GREEN), w('viking-pants', WALNUT), w('med-belt', LEATHER), w('viking-boots', '#3a2a1a')]),
  wren: look('woman', 31, 1.7, 0.6, 0.25, BROWN, HAZEL, 'hair-unkempt-braid', BLACK, 'none', 0,
    [w('med-jerkin', '#4a5a3a'), w('med-tunic', '#5a5a3a'), w('wool-pants', '#3a3a2a'), w('cuffed-knee-boots', TAN_LEATHER)]),
  dag: look('man', 22, 1.76, 0.5, 0.3, FAIR, GREYEYE, 'hair-long-layered', FLAXEN, 'none', 0.3,
    [w('viking-tunic', WOOL), w('wool-pants', LINEN), w('hood-down', '#7a6a4a'), w('viking-boots', TAN_LEATHER)]),
};
