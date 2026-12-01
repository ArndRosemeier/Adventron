/**
 * The clothes and colourings of the land's people, to draw a look from for anyone without one written by hand
 * (looks.ts `lookOf`; @futuremagic/body `generateLook`): Actors' human pack ids, medieval pieces only (the pack ships
 * every garment and hairstyle of the setting's themes: tools/packs/actors.mjs). Outfits by trade, each in the plant
 * dyes of a small town (madder, woad, weld, walnut) and undyed wool and linen; work that builds the body says so.
 * Pure data.
 */
import type { Outfit, Wardrobe } from '@futuremagic/body';

/** Undyed linen and wool, and the town's dyes. */
const LINEN = ['#b3a68a', '#c4b89a', '#a89a7c'], WOOL = ['#6b5d4c', '#4a4036', '#7a6e5c'];
const MADDER = ['#7a3b2e', '#8c4a36'], WOAD = ['#3d5068', '#4a5a6e'], WELD = ['#a08a3c', '#8a7a40'], WALNUT = ['#4a3424', '#5a4030'];
const DYED = [...MADDER, ...WOAD, ...WELD, ...WALNUT], LEATHER = ['#3a281a', '#4a3020', '#2e2219'];
const BOOTS = { garment: 'medieval-boots', colors: LEATHER }, BELT = { garment: 'med-belt', colors: LEATHER };

/** An outfit: its first garments (the colours `colors` going to the `dyed`th, the rest linen or wool as `plain`
 * says), what the trade adds, then a belt and boots (`belted`), and how the work builds the body. */
const outfit = (first: readonly string[], dyed: number, plain: readonly string[], belted: boolean) => (colors: readonly string[], more: Outfit['wear'] = [], build: Partial<Outfit> = {}): Outfit => ({
  wear: [...first.map((garment, i) => ({ garment, colors: i === dyed ? colors : plain })), ...more, ...(belted ? [BELT] : []), BOOTS], ...build,
});
/** A man's working clothes: tunic and hose, belt and boots. */
const tunic = outfit(['med-tunic', 'med-hose'], 0, WOOL, true);
/** A woman's: a plain dress, or a skirt over a chemise with a belt. */
const dress = outfit(['medieval-dress'], 0, [], false);
const skirt = outfit(['laced-chemise', 'gored-skirt'], 1, LINEN, true);
const HOOD = { garment: 'hood-down', colors: [...WOOL, ...WALNUT], chance: 0.3 };
const JERKIN = { garment: 'med-jerkin', colors: LEATHER };
const MANTLE = { garment: 'med-mantle', colors: DYED, chance: 0.4 };

export const WARDROBE: Wardrobe = {
  skins: ['#e3bfa3', '#d6a98a', '#c99a7c', '#b98a6c', '#a3755a', '#8d5f45'],
  eyes: ['#4c5a5e', '#5a6a4c', '#5c4632', '#3e3226', '#6a7a88', '#4a5a3a'],
  hairColors: ['#2a1d14', '#3e2a1a', '#5a3c22', '#7a5230', '#a0703a', '#c49a5a', '#8a3a1e', '#1c1612'],
  grey: { color: '#a29d96', from: 38, to: 72 },
  hair: {
    man: ['hair-short-messy', 'hair-short02', 'hair-short03', 'hair-shaggy', 'hair-short-curls', 'hair-short-swept', 'hair-long01', 'hair-unkempt-braid', null],
    woman: ['hair-french-braid', 'hair-braid01', 'hair-double-braid', 'hair-bun', 'hair-braid-bun', 'hair-long01', 'hair-long-waves', 'hair-ponytail01', 'hair-unkempt-braid'],
  },
  beards: ['none', 'none', 'full', 'short', 'short', 'long', 'braided', 'forked'],
  under: { man: ['briefs'], woman: ['briefs', 'bra'] },
  outfits: {
    common: { man: [tunic([...LINEN, ...WOOL]), tunic(DYED, [HOOD])], woman: [dress(DYED), skirt([...WOOL, ...DYED])] },
    smith: { man: [tunic(LINEN, [JERKIN], { muscle: 0.85, weight: 0.65 })], woman: [skirt(WOOL, [JERKIN], { muscle: 0.7 })] },
    farmer: { man: [tunic([...LINEN, ...WOOL], [HOOD], { muscle: 0.65 })], woman: [skirt([...WOOL, ...WALNUT], [], { muscle: 0.6 })] },
    shepherd: { man: [tunic(WOOL, [{ garment: 'hood-down', colors: WOOL }], { muscle: 0.55, weight: 0.4 })], woman: [skirt(WOOL, [{ garment: 'hood-down', colors: WOOL }])] },
    woodcutter: { man: [tunic(WOOL, [JERKIN], { muscle: 0.8 })], woman: [skirt(WALNUT, [JERKIN], { muscle: 0.7 })] },
    carpenter: { man: [tunic([...LINEN, ...WELD], [JERKIN], { muscle: 0.7 })], woman: [skirt(WELD, [JERKIN])] },
    cooper: { man: [tunic(LINEN, [JERKIN], { muscle: 0.7 })], woman: [skirt(WALNUT, [JERKIN])] },
    cobbler: { man: [tunic(WALNUT, [JERKIN])], woman: [skirt(WALNUT, [JERKIN])] },
    carter: { man: [tunic(WOOL, [JERKIN, HOOD], { muscle: 0.7 })], woman: [skirt(WOOL, [HOOD])] },
    porter: { man: [tunic(LINEN, [], { muscle: 0.75 })], woman: [skirt(WOOL, [], { muscle: 0.65 })] },
    miller: { man: [tunic(LINEN, [], { muscle: 0.6, weight: 0.6 })], woman: [dress(LINEN, [], { weight: 0.6 })] },
    baker: { man: [tunic(LINEN, [], { weight: 0.65 })], woman: [dress(LINEN, [], { weight: 0.6 }), skirt(LINEN)] },
    innkeeper: { man: [tunic(DYED, [], { weight: 0.68 })], woman: [dress(DYED, [], { weight: 0.62 })] },
    servant: { man: [tunic(LINEN)], woman: [skirt(LINEN), dress(WOOL)] },
    washer: { man: [tunic(LINEN)], woman: [skirt(LINEN, [], { muscle: 0.6 })] },
    weaver: { man: [tunic([...WOAD, ...MADDER])], woman: [dress([...WOAD, ...MADDER, ...WELD])] },
    fisher: { man: [tunic(WOOL, [HOOD], { muscle: 0.65, weight: 0.4 })], woman: [skirt(WOOL, [HOOD])] },
    sailor: { man: [tunic([...LINEN, ...WOAD], [], { muscle: 0.7, weight: 0.4 })], woman: [skirt(WOAD)] },
    hunter: { man: [tunic(['#4a5230', '#5a5a3a', ...WALNUT], [JERKIN, { garment: 'hood-down', colors: ['#3f4a2c', '#4a4030'] }], { muscle: 0.65, weight: 0.38 })], woman: [skirt(['#4a5230'], [JERKIN])] },
    herbalist: { man: [tunic(['#5a6a40', ...WELD], [HOOD])], woman: [dress(['#5a6a40', '#6a6a4a', ...WELD], [MANTLE])] },
    midwife: { woman: [dress([...WOOL, ...MADDER], [MANTLE])] },
    guard: { man: [tunic(WOOL, [{ garment: 'med-gambeson', colors: ['#a89270', '#8a7a5a'] }], { muscle: 0.75 })], woman: [skirt(WOOL, [{ garment: 'med-gambeson', colors: ['#a89270'] }], { muscle: 0.65 })] },
    merchant: { man: [{ wear: [{ garment: 'med-long-tunic', colors: [...WOAD, ...MADDER] }, BELT, { garment: 'buckled-shoes', colors: LEATHER }, MANTLE], weight: 0.62 }], woman: [{ wear: [{ garment: 'long-gown', colors: [...WOAD, ...MADDER, '#2f6b45'] }, MANTLE, { garment: 'pointed-shoes', colors: LEATHER }], weight: 0.55 }] },
    reeve: { man: [{ wear: [{ garment: 'embroidered-tunic' }, { garment: 'med-hose', colors: WOAD }, BELT, { garment: 'leather-boots', colors: LEATHER }, MANTLE], weight: 0.6 }], woman: [{ wear: [{ garment: 'long-gown', colors: WOAD }, MANTLE, { garment: 'pointed-shoes', colors: LEATHER }] }] },
    scribe: { man: [{ wear: [{ garment: 'med-long-tunic', colors: [...WOOL, ...WOAD] }, BELT, { garment: 'buckled-shoes', colors: LEATHER }], muscle: 0.35, weight: 0.42 }], woman: [dress([...WOOL, ...WOAD], [], { muscle: 0.35 })] },
    potter: { man: [tunic(LINEN, [JERKIN])], woman: [skirt(WALNUT)] },
    tailor: { man: [tunic([...WOAD, ...MADDER, ...WELD])], woman: [dress([...WOAD, ...MADDER, ...WELD], [MANTLE])] },
    chandler: { man: [tunic(WOOL, [], { weight: 0.6 })], woman: [skirt(WOOL)] },
    butcher: { man: [tunic(LINEN, [JERKIN], { muscle: 0.75, weight: 0.7 })], woman: [skirt(LINEN, [JERKIN], { weight: 0.62 })] },
    tanner: { man: [tunic(WALNUT, [JERKIN], { muscle: 0.7 })], woman: [skirt(WALNUT, [JERKIN])] },
    dyer: { man: [tunic([...WOAD, ...MADDER])], woman: [skirt([...WOAD, ...MADDER, ...WELD])] },
    glazier: { man: [tunic(LINEN, [JERKIN])], woman: [skirt(LINEN, [JERKIN])] },
    fletcher: { man: [tunic(['#4a5230', ...WALNUT], [JERKIN])], woman: [skirt(['#4a5230', ...WALNUT])] },
    bowyer: { man: [tunic(['#4a5230', ...WALNUT], [JERKIN], { muscle: 0.65 })], woman: [skirt(WALNUT, [JERKIN])] },
    armourer: { man: [tunic(LINEN, [{ garment: 'med-gambeson', colors: ['#a89270'] }, JERKIN], { muscle: 0.85, weight: 0.65 })], woman: [skirt(WOOL, [JERKIN], { muscle: 0.7 })] },
    jeweller: { man: [{ wear: [{ garment: 'embroidered-tunic' }, { garment: 'med-hose', colors: MADDER }, BELT, { garment: 'buckled-shoes', colors: LEATHER }, MANTLE] }], woman: [{ wear: [{ garment: 'long-gown', colors: [...MADDER, '#2f6b45'] }, MANTLE, { garment: 'pointed-shoes', colors: LEATHER }] }] },
    bookbinder: { man: [tunic([...WOOL, ...WOAD], [JERKIN], { muscle: 0.4 })], woman: [dress([...WOOL, ...WOAD])] },
    minstrel: { man: [tunic([...MADDER, ...WELD, ...WOAD], [{ garment: 'hood-down', colors: [...MADDER, ...WELD] }], { weight: 0.42 })], woman: [dress([...MADDER, ...WELD, ...WOAD], [MANTLE])] },
    priest: { man: [{ wear: [{ garment: 'monk-robe', colors: ['#3a3026', '#4a4036', '#d8d0bc'] }, { garment: 'cloth-shoes', colors: LEATHER }], muscle: 0.35 }], woman: [{ wear: [{ garment: 'square-neck-gown', colors: ['#2a2620', '#d8d0bc'] }, { garment: 'veil', colors: ['#2a2620', '#d8d0bc'] }, { garment: 'pointed-shoes', colors: LEATHER }] }] },
  },
  height: { man: 1.73, woman: 1.61 }, heightSpread: 0.06,
  ages: { min: 18, max: 90 },
};

/** The trades the wardrobe has clothes for (an inhabitant's first tag among these is their trade). */
export const TRADES: readonly string[] = Object.keys(WARDROBE.outfits).filter((t) => t !== 'common');
