/**
 * The default setting module: classic fantasy, a small town start (D14). Dramatic land (D18), temperate
 * heartland, cold north, dry south.
 */
import { CONTRACT_VERSION, type SettingModule } from '../contract';
import { backgrounds } from './backgrounds';
import { barrow } from './barrow';
import { cave } from './cave';
import { seaCave, sunkenRuin } from './seaCave';

import { hideout } from './hideout';
import { cellar } from './cellar';
import { factions } from './factions';
import { peoples } from './peoples';
import { growth } from './growth';
import { aggro } from './aggro';
import { creatures } from './creatures';
import { hero } from './hero';
import { wild } from './wild';
import { encounters } from './encounters';
import { smallLife } from './smallLife';
import { tower } from './tower';
import { items, upkeep } from './items';
import { landformMix, landforms, landscapeKinds } from './landforms';
import { caves } from './formedCaves';
import { structures } from './structures';
import { camps } from './camps';
import { homes } from './homes';
import { inn } from './inn';
import { market } from './market';
import { inhabitants } from './inhabitants';
import { cast } from './cast';
import { talk } from './talk';
import { abilities, effects, schools } from './abilities';

export const classic: SettingModule = {
  contractVersion: CONTRACT_VERSION,
  id: 'classic',
  version: 1,
  title: 'Classic fantasy',
  world: {
    continentSpacing: 900_000,
    landFraction: 0.45,
    seaDepth: 3500,
    // Islands out at sea (S7): one in every few 5 km squares of open sea, 0.3-1 km of land each.
    islands: { cell: 5000, chance: 0.4, radius: [600, 1400], off: 2500 },
    // The first land (A10): 8 by 8 km, the coast a little past the middle, a cliff of 160-420 m all round the rest.
    basin: { size: 8000, coast: 0.62, inland: 900, wall: [160, 420], steep: 3.2, massif: 900, relief: [0.12, 0.5],
      // Three doors for later, each shut: a landslide over the old road, the Wardens' gate, and a col deep in snow.
      passes: [
        { seal: 'landslide', length: 1300, climb: 260, half: 45, step: 34, steep: 3 },
        { seal: 'gate', length: 1000, climb: 140, half: 38, step: 0, steep: 0 },
        { seal: 'snow', length: 3400, climb: 1750, half: 110, step: 30, steep: 3 },
      ] },
    mountainHeight: 3600,
    rangeSpacing: 70_000,
    drama: 0.75,
    baseTemperature: 11,
    northCooling: 0.012,
    biomes: [
      { id: 'alpine', name: 'Bare rock and snow', ground: 0x8a8a86, surface: 'scree', temperature: [-40, 2], moisture: [0, 1], elevation: [1800, 9000], grass: { cover: 0.5, height: 0.1, dry: 0.35 } },
      { id: 'tundra', name: 'Tundra', ground: 0x8c8f6e, surface: 'grass', temperature: [-30, -2], moisture: [0, 1], flora: { trees: 4, cover: -0.8, mix: { birch: 2, pine: 1 }, shrubs: 30 }, grass: { cover: 0.6, height: 0.12, dry: 0.5 }, landforms: landformMix.tundra },
      { id: 'taiga', name: 'Pine forest', ground: 0x3f5a33, surface: 'forest', temperature: [-2, 5], moisture: [0.35, 1], flora: { trees: 180, cover: 0.6, mix: { pine: 6, birch: 1 }, shrubs: 25 }, grass: { cover: 0.35, height: 0.3, dry: 0.25 }, landforms: landformMix.taiga },
      { id: 'steppe', name: 'Steppe', ground: 0xa39a5c, surface: 'grass', temperature: [-2, 14], moisture: [0, 0.35], flora: { trees: 6, cover: -0.7, mix: { pine: 2, birch: 1, oak: 1 }, shrubs: 40 }, grass: { cover: 0.9, height: 0.55, dry: 0.8 }, landforms: landformMix.steppe },
      { id: 'meadow', name: 'Meadows', ground: 0x6f9a3e, surface: 'grass', temperature: [5, 16], moisture: [0.35, 0.6], flora: { trees: 60, cover: -0.45, mix: { oak: 4, linden: 2, maple: 2, birch: 1, chestnut: 1 }, shrubs: 35 }, grass: { cover: 1, height: 0.42, dry: 0.1 }, landforms: landformMix.meadow },
      { id: 'forest', name: 'Broadleaf forest', ground: 0x41692c, surface: 'forest', temperature: [5, 16], moisture: [0.6, 1], flora: { trees: 160, cover: 0.55, mix: { oak: 4, linden: 2, maple: 2, birch: 1, chestnut: 1, pine: 1 }, shrubs: 40 }, grass: { cover: 0.65, height: 0.32, dry: 0.05 }, landforms: landformMix.forest },
      { id: 'heath', name: 'Heath', ground: 0x8a7a4a, surface: 'grass', temperature: [14, 22], moisture: [0.2, 0.5], flora: { trees: 15, cover: -0.6, mix: { pine: 3, birch: 2, oak: 1 }, shrubs: 60 }, grass: { cover: 0.55, height: 0.28, dry: 0.5 }, landforms: landformMix.heath },
      { id: 'desert', name: 'Desert', ground: 0xd2b47a, surface: 'sand', temperature: [16, 40], moisture: [0, 0.2], landforms: landformMix.desert },
      { id: 'jungle', name: 'Jungle', ground: 0x2f6a2a, surface: 'forest', temperature: [20, 40], moisture: [0.6, 1], flora: { trees: 220, cover: 0.7, mix: { plane: 3, chestnut: 2, linden: 2, cypress: 1 }, shrubs: 120 }, grass: { cover: 0.7, height: 0.6, dry: 0 }, landforms: landformMix.jungle },
    ],
    // Temperate: fronts a few tens of km across pass over in half a day; showers, the odd thunderstorm,
    // misty mornings in the valleys.
    weather: { frontSize: 70_000, frontSpeed: 3_500, change: 14, rainfall: 0.5, storms: 0.45, mist: 0.55, windiness: 0.45, drying: 3 },
    // Cattle graze the paddocks.
    livestock: 'cow',
    // Hens in every farmyard and in a third of the town's back yards; the cock crows from first light to mid-morning.
    poultry: { farmHens: [4, 7], yardShare: 0.35, yardArea: 40, yardHens: [2, 4], yardCock: 0.3, awake: [5.5, 20.5], crowUntil: 9 },
    landforms,
    kinds: landscapeKinds,
  },
  start: {
    biomes: ['meadow', 'forest'],
    elevation: [15, 400],
    maxSlope: 0.12,
    vista: 220,
    kind: 'mesa',
  },
  dungeons: { cellar, barrow, cave, tower, hideout, 'sea-cave': seaCave, 'sunken-ruin': sunkenRuin },
  peoples,
  factions,
  growth,
  aggro,
  schools,
  creatures,
  items,
  upkeep,
  abilities,
  effects,
  hero,
  backgrounds,
  caves,
  structures,
  camps,
  homes,
  inn,
  market,
  inhabitants,
  cast,
  talk,
  // Golden late light, a cooler blue dusk, a blue night; neutral by day (the sun's own colour does the rest).
  look: {
    grade: [
      { at: -0.3, slope: [0.9, 0.96, 1.12], saturation: 0.95 },
      { at: -0.08, slope: [0.96, 0.97, 1.08], saturation: 1.15 },
      { at: 0.04, slope: [1.06, 1.0, 0.94], saturation: 1.35 },
      { at: 0.25, slope: [1.03, 1.0, 0.97], saturation: 1.32 },
      { at: 0.6, slope: [1, 1, 1], saturation: 1.3 },
    ],
  },
  wild,
  encounters,
  smallLife,
};
