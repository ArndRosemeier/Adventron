/**
 * The setting module contract: everything world-related
 * that the engine must not hard-code. One module per game; a save records its id and version.
 *
 * Adventron phase 0: the land, creatures, camps, items, magic and dungeon lore. Towns, people and their talk
 * are added by the phases that build them (docs/design/implementation-plan.md).
 */

import type { Rule } from '@futuremagic/barks';
import type { GradeKey } from '@futuremagic/stage';
import type { DressItem, KindSpec } from '@futuremagic/things';
import type { BuildingKind } from '@futuremagic/settlement';

export const CONTRACT_VERSION = 18;

/**
 * The ground surfaces the engine can draw on open land (each is a tileable material layer). Rock on steep
 * ground, snow up high and sand at the shore are added by the terrain itself.
 */
export const SURFACES = ['grass', 'forest', 'sand', 'scree'] as const;
export type Surface = (typeof SURFACES)[number];

/** The tree species the engine can grow (procedural models from @futuremagic/vegetation). */
export const TREES = ['oak', 'linden', 'maple', 'birch', 'chestnut', 'pine', 'cypress', 'plane'] as const;
export type TreeName = (typeof TREES)[number];

/** What grows wild in a biome. */
export interface FloraDef {
  /** Trees per hectare where the woods are thickest (a forest: 100-250; open country: a few). */
  readonly trees: number;
  /** How much of the land the woods cover, -1 (copses here and there) .. 1 (unbroken, a clearing now and then). */
  readonly cover: number;
  /** Relative share of each species. */
  readonly mix: Readonly<Partial<Record<TreeName, number>>>;
  /** Shrubs per hectare (under trees and in the open). */
  readonly shrubs: number;
}

/** The grass on open ground (drawn blade by blade near the camera). */
export interface GrassDef {
  /** Share of open ground covered, 0..1 (patchy below 1). Fewer under thick woods. */
  readonly cover: number;
  /** Typical blade height, metres (0.05 .. 1.5). */
  readonly height: number;
  /** 0 lush green .. 1 dry straw. */
  readonly dry: number;
}

export interface BiomeDef {
  readonly id: string;
  readonly name: string;
  /** Mean annual temperature range in °C where this biome grows. */
  readonly temperature: readonly [number, number];
  /** Moisture range, 0 (desert) to 1 (rainforest). */
  readonly moisture: readonly [number, number];
  /** Ground colour (sRGB hex) of open land in this biome; rock, snow and sand come from the terrain material. */
  readonly ground: number;
  /** What open ground in this biome is made of; `ground` tints it. */
  readonly surface: Surface;
  /** Optional elevation range in metres above the sea. */
  readonly elevation?: readonly [number, number];
  /** Wild trees and shrubs; none if absent. */
  readonly flora?: FloraDef;
  /** Grass; none if absent. */
  readonly grass?: GrassDef;
  /** The small shapes of the land here (D55, plan 5.9); none if absent. */
  readonly landforms?: LandformMix;
}

/**
 * The shapes a landform can take (D55, plan 5.9): each is a rule in world/landforms.ts that bends the height
 * field over 30-500 m. Round ones: knoll, tor (a knoll with rock breaking through its crown), dell, sinkhole, cone (a
 * cinder cone: steep sides to a rim round a crater).
 * Long ones run along an axis: gully and ravine (cut downhill), ridge, scarp (a step in the land), dry valley,
 * bank and sunken lane (old work of hands). Boulders and erratics leave the ground as it is; their rock is all.
 */
export const LANDFORM_SHAPES = ['knoll', 'tor', 'dell', 'sinkhole', 'gully', 'ravine', 'ridge', 'scarp', 'dryValley', 'bank', 'sunkenLane', 'boulders', 'erratic', 'cone'] as const;
export type LandformShape = (typeof LANDFORM_SHAPES)[number];

/** One kind of landform: its shape and how big it comes. */
export interface LandformDef {
  readonly id: string;
  readonly shape: LandformShape;
  /** Length (long shapes) or width (round ones), metres: at most 500. */
  readonly size: readonly [number, number];
  /** Width of a long shape, metres (round ones are as wide as long). */
  readonly width?: readonly [number, number];
  /** Rise (or depth, for hollows and cuts), metres. */
  readonly height: readonly [number, number];
  /** Share of dells that hold a pond, 0..1 (on level ground only). */
  readonly pond?: number;
  /** How much bare rock it shows, 0 (none) .. 1 (a crown of rock): where the rock meshes stand (L2). */
  readonly rock?: number;
}

/** A biome's landforms: how many and which. */
export interface LandformMix {
  /** Landforms per square kilometre. */
  readonly perKm2: number;
  /** Height of the middle band of relief (waves 200-600 m across), metres. */
  readonly relief: number;
  /** Relative share of each landform (by id in `WorldShape.landforms`). */
  readonly mix: Readonly<Record<string, number>>;
}

/**
 * The weather's climate (world/weather.ts): how big and fast its fronts are and how often it rains,
 * storms and mists. Local moisture and temperature (the skeleton) shift it from place to place.
 */
export interface WeatherDef {
  /** Typical size of a weather system (a rain area, a clear spell), metres. */
  readonly frontSize: number;
  /** How fast the weather drifts with the prevailing wind, metres per game hour. */
  readonly frontSpeed: number;
  /** Game hours over which a weather system grows or dies away as it drifts. */
  readonly change: number;
  /** 0 dry (rain is rare) .. 1 wet (rain is common); 0.5 is a temperate climate. */
  readonly rainfall: number;
  /** 0 .. 1: how often rain turns to thunderstorms. */
  readonly storms: number;
  /** 0 .. 1: how often calm mornings bring mist. */
  readonly mist: number;
  /** 0 .. 1: how windy it is in general. */
  readonly windiness: number;
  /** Game hours for wet ground to dry to a third. */
  readonly drying: number;
}

/** The shape of the land: the skeleton's parameters (section 5.2). All lengths in metres. */
export interface WorldShape {
  /** Typical distance between continents' centres. */
  readonly continentSpacing: number;
  /** Share of the surface that is land, 0..1. */
  readonly landFraction: number;
  /** Deepest sea. */
  readonly seaDepth: number;
  /** Highest peaks above the sea. */
  readonly mountainHeight: number;
  /** Typical distance between mountain ranges. */
  readonly rangeSpacing: number;
  /** 0 = gentle and realistic, 1 = dramatic: steeper ranges, terraces, sharper cliffs (D18). */
  readonly drama: number;
  /** Mean temperature at sea level at the latitude of z = 0, °C. */
  readonly baseTemperature: number;
  /** Temperature change per kilometre northwards (negative z), °C. */
  readonly northCooling: number;
  /** Every biome. The skeleton takes the first whose ranges all hold, else the closest fit. */
  readonly biomes: readonly BiomeDef[];
  /** The weather's climate. */
  readonly weather: WeatherDef;
  /** What grazes the farms' paddocks (the game draws each kind its own way). */
  readonly livestock: LivestockKind;
  /** The hens and cocks scratching in the farmyards and the town's back yards (none if absent). */
  readonly poultry?: PoultryDef;
  /** The landforms the biomes' mixes name (D55); none if absent. */
  readonly landforms?: readonly LandformDef[];
  /** The kinds of country (D55, plan 5.9), each stretch of 5-20 km one of them; all open country if absent. */
  readonly kinds?: readonly LandscapeKindDef[];
  /** Islands out at sea (S7); none if absent. */
  readonly islands?: IslandsDef;
  /** The bounded basin the game is played in (plan A10, world/basin.ts); the land runs on without end if absent. */
  readonly basin?: BasinDef;
}

/** The bounded basin (plan A10): a square of land ringed by mountains on three sides and open to the sea on the fourth. */
export interface BasinDef {
  /** Side of the square, metres. */
  readonly size: number;
  /** Where the coast runs across it, as a share of the half side out from the middle towards the sea. */
  readonly coast: number;
  /** How far inland of the coast (m) the game begins, on the square's middle line. */
  readonly inland: number;
  /** Height of the cliff along the inside of the ring, metres: least and most, varied over kilometres. */
  readonly wall: readonly [number, number];
  /** Rise of the cliff's face per metre (the hero walks up no more than 1.25, and not at all, however slanting, up ground steeper than twice that). */
  readonly steep: number;
  /** How high the massif behind the cliff stands over its foot, metres (the range's peaks rise on it). */
  readonly massif: number;
  /** The floor's relief (0 gentle … 1 rugged): in the middle and towards the mountains. */
  readonly relief: readonly [number, number];
  /** The passes through the ring, each closed (A10: doors for later); one to a wall of the ring, at most three. */
  readonly passes: readonly PassDef[];
}

/** What closes a pass: a landslide's heap of rock, a fortified gate, or a wall of snow high up. */
export type PassSeal = 'landslide' | 'gate' | 'snow';

/** A pass through the basin's ring (world/basin.ts): a valley cut into the mountains, climbing to its seal. */
export interface PassDef {
  readonly seal: PassSeal;
  /** How long the valley runs into the mountains to its seal (m), and how far it climbs on the way. */
  readonly length: number;
  readonly climb: number;
  /** Half the valley floor's width, m. */
  readonly half: number;
  /** The seal's step (m) and the rise of its face per metre (none for a gate: its wall closes it). */
  readonly step: number;
  readonly steep: number;
}

/**
 * Caves that form (D63, phase K, docs/design/caves.md): every size, share and rock setting of a formed cave is a
 * number here, so it is changed in one place. A cave is a block of rock (geology from the land's kind), a former
 * that lets the water, the lava or the miners open it, and a carver that turns what formed into the rock field.
 */
export interface CavesDef {
  /** Which rocks the land's kinds hold (by landscape kind id); a kind not listed holds no formed cave. */
  readonly geology: readonly CaveGeologyDef[];
  /** The rock settings: how the rock is bedded and jointed, where the water comes in and how it opens the rock. */
  readonly rocks: readonly CaveRockDef[];
  /** How big a cave is; the big one is about 300 m across and 60 m deep. */
  readonly sizes: readonly CaveSizeDef[];
  /** How the built, water and lava shares of a cave mix (Arnd: pure caves are the norm, a mixed one has two shares). */
  readonly shares: CaveSharesDef;
  /** What a way must allow: no squeezing, every way is at least the hero's standing size. */
  readonly way: CaveWayDef;
  /** The carved walls. */
  readonly walls: CaveWallsDef;
  /** What lies in the cave: silt, fallen rock, water, drips and formations (K3). */
  readonly dress: CaveDressDef;
  /** The ore in the rock (it only shows in the walls: no mining, D63). */
  readonly ore: CaveOreDef;
}

/** The rocks a kind of country holds (`kind` '*': any other kind), by weight. */
export interface CaveGeologyDef {
  readonly kind: string;
  /** Rock setting id to weight. */
  readonly rocks: Readonly<Record<string, number>>;
}

/** A lava tube's making (K7, docs/design/caves.md 3.2): a flow runs from a vent down the old land, a few metres under its crust, and drains. Metres, as the block's frame. */
export interface CaveLavaDef {
  /** A tube's half-width and half-height, metres, least and most (a tube 5 to 15 m wide). */
  readonly halfWidth: readonly [number, number];
  readonly halfHeight: readonly [number, number];
  /** How much the floor falls per metre along a tube, least and most (a tube is gently sloped). */
  readonly gradient: readonly [number, number];
  /** How far the main tube runs under the crust before it may come out, as a share of the block's width (least and most). */
  readonly length: readonly [number, number];
  /** Rock over a tube's roof, metres; a tube reaches the land (a mouth) where the land comes down to it. */
  readonly roof: number;
  /** Side tubes (distributaries) off the main one, least and most, and how long they run, metres. */
  readonly branches: readonly [number, number];
  readonly branchLength: readonly [number, number];
  /** How much the course wanders (radians of turn per step, 0..1). */
  readonly wander: number;
  /** Skylights (the roof fell in) most, how far apart, and the roof thickness under which one may stand, metres. */
  readonly skylights: { readonly most: number; readonly apart: number; readonly thin: number };
  /** Flow ledges: rings on the walls where the lava stood, how far each juts (m), how many levels, and the first one's and each next one's rise above the floor (m). */
  readonly ledges: { readonly lip: number; readonly levels: number; readonly first: number; readonly rise: number };
}

/** Mines (K8): people followed the ore. A square-cut adit from the hillside to a vein, drifts along it on levels, crosscuts, stopes where the ore was taken and inclines between the levels. */
export interface CaveMineDef {
  /** A drift's half-width and half-height, metres (people cut a way as wide as a cart needs: 1.4 to 1.9 m either side). */
  readonly halfWidth: readonly [number, number];
  readonly halfHeight: readonly [number, number];
  /** How far a drift's walls are cut square: 0 an ellipse, 1 a box with rounded corners. */
  readonly square: number;
  /** Levels (floors of drifts), least and most, and the height between two of them (m). */
  readonly levels: readonly [number, number];
  readonly gap: number;
  /** How far the adit runs under the hill at least (m) and the rock left over its roof (m). */
  readonly adit: number;
  readonly roof: number;
  /** Crosscuts (side drifts off a drift to the other side of the vein), least and most per level, and their length (m). */
  readonly crosscuts: readonly [number, number];
  readonly crosscutLength: readonly [number, number];
  /** Stopes (the ore taken out as a tall chamber over a drift): most per level and their size (strike half-length, m). */
  readonly stopes: number;
  readonly stopeLength: readonly [number, number];
  /** How steeply an incline between two levels climbs (rise per metre). */
  readonly incline: number;
  /** Winzes (K8: a steep shaft with a ladder from a drift up to the level above): most between two levels, the shaft's half width (m) and how far it leans along the strike (run per metre of rise: it is climbed up its floor). */
  readonly winzes: { readonly count: readonly [number, number]; readonly half: number; readonly lean: number };
  /** What people fitted in (world/cave/fittings.ts): timber sets every `posts` m (a post's half thickness, the beam's, the share of sets that stand), rails (gauge, rail thickness, sleeper spacing) and carts (most). */
  readonly fittings: { readonly posts: number; readonly post: number; readonly beam: number; readonly timbered: number; readonly gauge: number; readonly rail: number; readonly sleeper: number; readonly carts: number };
}

/** One rock setting of a solution cave: the three patterns the water leaves (branchwork, network maze, braids) come from these numbers. */
export interface CaveRockDef {
  readonly id: string;
  readonly name: string;
  /** Beds (layers): thickness and dip, how readily they dissolve, how much the water prefers the planes between them. */
  readonly bedding: {
    /** Thickness of one bed, metres, least and most. */
    readonly thickness: readonly [number, number];
    /** Dip of the beds, degrees, least and most. */
    readonly dip: readonly [number, number];
    /** Share of the beds that dissolve readily (the rest are hard and tight). */
    readonly soluble: number;
    /** How much easier the water goes along the plane between two beds, 0 (no preference) and up. */
    readonly parting: number;
    /** Wall colours of the beds (0xRRGGBB); each bed takes one, varied in lightness. */
    readonly colors: readonly number[];
  };
  /**
   * How much the rock resists the water, patch by patch (D63, Arnd: the rock differs in what it is made of, so the water
   * does not open it evenly): hard and soft patches, `size` metres across, whose ease differs by about `contrast` (the
   * natural log of the spread: 1 is a factor of about 3 either way). The water winds round the hard and opens the soft
   * wide.
   */
  readonly resistance: { readonly size: number; readonly contrast: number };
  /** Joints: near-vertical cracks in sets at an angle to each other. */
  readonly joints: {
    readonly sets: number;
    /** Spacing between cracks of a set, metres. */
    readonly spacing: readonly [number, number];
    /** The angle between the first set and each next, degrees. */
    readonly between: readonly [number, number];
    /** How much easier the water goes along a crack, 0 and up. */
    readonly strength: number;
  };
  /** Faults: rare, long breaks. */
  readonly faults: { readonly count: readonly [number, number]; readonly strength: number };
  /** Where the water comes in and goes out, and how the water table dropped over time. */
  readonly water: {
    /** Sinks (water gets in high up), least and most. */
    readonly sinks: readonly [number, number];
    /** Springs (water comes out low, on the valley side), least and most. */
    readonly springs: readonly [number, number];
    /** Levels: stages the water table stood at, least and most (the older ones dry above the new). */
    readonly stages: readonly [number, number];
    /** How far the table dropped between two stages, metres. */
    readonly drop: readonly [number, number];
    /** How far below the table the water may loop in a tube, metres. */
    readonly loop: number;
  };
  /** How the water opens the rock (the feedback of flow and width). */
  readonly former: {
    /** Rounds of flow and widening per stage. */
    readonly rounds: number;
    /** Paths found per round, each over rock whose ease is jittered: 1 gives a tree, more give braids. */
    readonly samples: number;
    /** How strongly width draws flow (the conductance goes with width to this power): high gives one winner, low a net. */
    readonly feedback: number;
    /** How much a round of full flow widens a path (a factor per round). */
    readonly growth: number;
    /** How much of its ease an old, now dry passage keeps when the water table has dropped (0..1): low lets the new water find its own way down. */
    readonly reuse: number;
    /** How uneven the rock's ease is, 0..1 (cracks, pockets); braids need it. */
    readonly noise: number;
    /** Least share of the water a path carries to stay a passage. */
    readonly keep: number;
  };
  /** Lava tubes (K7): a rock with this is opened by a lava flow draining from under its crust (world/cave/lava.ts), not by water. */
  readonly lava?: CaveLavaDef;
  /** Mines (K8): a rock with this is dug by people following its ore (world/cave/mine.ts); it has no water and no dripstone. */
  readonly mine?: CaveMineDef;
  /** Collapse: where passages cross or span too wide, the ceiling falls (a big uneven void and a rubble heap under it). */
  readonly collapse: {
    /** Chance at a junction of big passages. */
    readonly junction: number;
    /** Half-width of a passage, metres, past which its ceiling may fall. */
    readonly span: number;
    /** Most voids in one cave. */
    readonly most: number;
  };
}

/** A size of cave: the block of rock around it. */
export interface CaveSizeDef {
  readonly id: string;
  /** Side of the block, metres. */
  readonly across: number;
  /** Depth of the block, metres. */
  readonly deep: number;
  /** Relative chance. */
  readonly weight: number;
  /** How much its passages are scaled (a big cave has broad trunks). */
  readonly scale: number;
  /** Distance between nodes of the lattice the water flows on, metres (a coarser lattice for a bigger block keeps the forming quick). */
  readonly step: number;
  /** Distance between samples of the carved field, metres (coarser for a bigger cave: the carving and the mesh cost goes with the cube of it). */
  readonly field: number;
}

/** Shares of a cave: built (people dug), water (a solution cave), lava (a lava tube). They add up to 1; one is usually 0. */
export interface CaveSharesDef {
  /** Chance of a cave with one share only (the norm), with two, with all three. They add up to 1. */
  readonly pure: number;
  readonly two: number;
  readonly three: number;
  /** How likely each share is to be among the ones present. */
  readonly weight: { readonly built: number; readonly water: number; readonly lava: number };
  /** The kinds of country lava caves need (none today: there is no volcanic country yet). */
  readonly lavaOn: readonly string[];
}

/** The least size of a way (D63: no squeezing): the standing hero fits everywhere. */
export interface CaveWayDef {
  /** Least width of a passage at the floor, metres. */
  readonly minWidth: number;
  /** Least height of a passage, metres. */
  readonly minHeight: number;
  /** Greatest half-width of a tube, metres, at a scale of 1. */
  readonly maxRadius: number;
  /** Deepest a canyon is cut into its floor, metres, at a scale of 1. */
  readonly maxCut: number;
  /** The reader's hero (K4): standing height and body radius, metres; a step up or down that is just walked; the highest face climbed (cave rock is climbable, D56); the furthest jumped or let down (one way). */
  readonly stand: number;
  readonly radius: number;
  readonly step: number;
  readonly climb: number;
  readonly drop: number;
  /**
   * Rubble ramps (K5): a face higher than `above` metres that the only way on climbs gets a slope of fallen rock at its foot, `slope` rise per metre
   * of run (up to `steep` where there is no room for that) and `half` metres either side of its line, so the hero walks it (the real climb up a tall face fails more often than not).
   */
  readonly ramp: { readonly above: number; readonly slope: number; readonly steep: number; readonly half: number };
  /**
   * Natural locks (K6): a story's shut way (a wedged boulder, a locked grate, stacked stones) is set where the cave narrows, a place of
   * the way between the two rooms that no other way goes round: at most `widest` metres across, at least `tall` metres of air over it,
   * `apart` metres from another lock and `fromEntry` metres of way from a way in.
   */
  readonly lock: { readonly widest: number; readonly tall: number; readonly apart: number; readonly fromEntry: number };
}

/** The look of the carved walls. */
export interface CaveWallsDef {
  /** How the rock's walls are roughened, metres of the biggest scallop. */
  readonly rough: number;
}

/** What the dresser puts in a solution cave (D63, K3; docs/design/caves.md 3.4). Metres, at a scale of 1. */
export interface CaveDressDef {
  /** Silt on the floor: depth least and most, and the floor's own unevenness (the highest bump). The floor is never level. */
  readonly floor: { readonly silt: readonly [number, number]; readonly relief: number };
  /** Fallen rock: stones along the walls' feet (per 100 m of way), under a collapse (per hall) and their size (half-size, least and most). */
  readonly rocks: { readonly along: number; readonly perHall: readonly [number, number]; readonly size: readonly [number, number] };
  /** The stream of the live level: its width (least, most) and how deep the bed is cut, and the most it is cut into a floor that stands higher over the water (where the floor stands higher there is no stream); pools along it (per 100 m) and their depth. */
  readonly water: { readonly width: readonly [number, number]; readonly bed: number; readonly pools: number; readonly poolDepth: number; readonly cutMost: number;
    /** A plunge pool deep enough to swim in (K6, the first water of the sump): how many in 100 m of way, their depth (m) the least half-width of the way it lies in (it fills half of it, so a bank is left) and the most the floor round its rim may vary (m: a bank higher than a step cannot be climbed out onto); a pond whose radius is `sumpWide` or more is a sump (rock over its middle down to the water, so the hero dives under it) with this chance, `sumpDepth` deep. */
    readonly ponds: { readonly chance: number; readonly per100: number; readonly depth: number; readonly wide: number; readonly bank: number; readonly sump: number; readonly sumpWide: number; readonly sumpDepth: number };
  };
  /** Drips fall along the cracks that cross a way's roof: chance at each spacing metres along the crack, the drips still running (the rest are dead), the crack's spacing; and drips from the roof away from any crack, per 100 m of way. */
  readonly drips: { readonly chance: number; readonly live: number; readonly spacing: number; readonly scatter: number };
  /** Loose stones, per 100 m of way: their half-size (least, most; most are small: a power law), how many gather in heaps, and the most in a cave. */
  readonly stones: { readonly per100: number; readonly size: readonly [number, number]; readonly heaps: number; readonly most: number };
  /** Crystals on the walls: clusters per 100 m of way, how many prisms (least, most), how long (least, most), and tries to find ore in the walls (lumps and gems show where a body reaches the wall). */
  readonly crystals: { readonly per100: number; readonly count: readonly [number, number]; readonly len: readonly [number, number]; readonly oreTries: number };
  /** Formations: stalactite length (least, most), how much longer old levels grow, a column forms where roof and floor are closer than `column`, the share of drips with a straw, at most this many in a cave. */
  readonly formations: { readonly length: readonly [number, number]; readonly age: number; readonly column: number; readonly straws: number; readonly most: number };
  /** A lava tube's own dressing (K7c): lava drips (glazed, dark) per 100 m of way, how long they hang (least, most, a power law), how many hang together (least, most) and the most in a cave. (The floor keeps its silt: it fills the dents a flat set-lava floor would have.) */
  readonly lava: { readonly drips: number; readonly length: readonly [number, number]; readonly cluster: readonly [number, number]; readonly most: number };
}

/** The ore in the rock (K8's mines follow it; in K1 to K7 it only shows). */
export interface CaveOreDef {
  /** Ore bodies in a block, least and most. */
  readonly bodies: readonly [number, number];
  /** Relative chance of a vein (steep, along a fault or joint), a seam (along a bed) and a pocket. */
  readonly kinds: { readonly vein: number; readonly seam: number; readonly pocket: number };
  readonly ores: readonly { readonly id: string; readonly name: string; readonly color: number; readonly weight: number }[];
}

/**
 * Islands out at sea (S7, plan 13): the sea is cut into square cells, and a share of them holds an island well off
 * any coast, a rise of the sea floor whose top stands above the water, with its own beaches and cliffs.
 */
export interface IslandsDef {
  /** The cells' side (m); an island stays inside its cell. */
  readonly cell: number;
  /** Share of the cells with an island (where the sea is open enough). */
  readonly chance: number;
  /** Its rise's radius (m), least and most; the land above water is some 0.4-0.7 of it. */
  readonly radius: readonly [number, number];
  /** How far from the mainland's shore its middle lies at least (m): open water between. */
  readonly off: number;
}

/**
 * A kind of country (D55, plan 5.9): the skeleton gives each stretch of 5-20 km one, by share, with a border
 * a kilometre or two wide. A kind sets the big shapes (mesa country's plateaus) and the landforms; one with
 * neither is the open country of hills, plains and the biomes' own landforms.
 */
export interface LandscapeKindDef {
  readonly id: string;
  /** Relative share of the land. */
  readonly share: number;
  /** Mesa country: flat-topped plateaus with cliff walls. */
  readonly mesa?: MesaDef;
  /** Its own landforms (instead of the biome's), on the valley floors and plateau tops alike. */
  readonly landforms?: LandformMix;
  /** Its own big shapes over the land (downs' rounded hills, badlands' knife ridges). */
  readonly swell?: SwellDef;
  /** How bare of trees and bushes it is, 0..1 (a moor, badlands): the biome's plants thinned by this much. */
  readonly bare?: number;
  /** The ground it wears over the biome's (downs' short turf, a moor's heather, badlands' bare clay). */
  readonly wears?: KindGround;
}

/**
 * A kind of country's own ground (D55), over the biome's where it holds: its colour, surface and grass (each left out:
 * the biome's stays), and a ground layer of its own (a texgen natural layer: a moor's heather, badlands' clay) laid over
 * `share` of it in drifts (1: all of it).
 */
export interface KindGround {
  readonly color?: number;
  readonly surface?: Surface;
  readonly grass?: GrassDef;
  readonly layer?: string;
  readonly share?: number;
}

/** A landscape kind's big shapes (D55): hills `height` metres high, `size` metres across; `sharp`: knife ridges with gullies between instead of rounded hills. */
export interface SwellDef {
  readonly height: number;
  readonly size: number;
  readonly sharp?: boolean;
}

/** Mesa country (D55, D56): plateaus with cliff walls, talus at their feet, valleys and canyons between. */
export interface MesaDef {
  /** Height of the plateaus over the valley floors, metres (each plateau its own). */
  readonly height: readonly [number, number];
  /** Share of the land the plateaus cover, 0..1. */
  readonly cover: number;
  /** Typical width of a plateau, metres. */
  readonly size: number;
  /** Steepness of the cliff walls, rise per metre. */
  readonly steep: readonly [number, number];
  /** Share of the cliff line that is a pass (a ramp of fallen rock or a gully up), 0..1. */
  readonly passes: number;
  /** Share of the cliff line whose rock offers holds (cracks, ledges, broken faces): climbed (D56), 0..1. */
  readonly climbable: number;
  /** How many steps the walls come in, at most (a bench between). */
  readonly tiers: number;
}

/** Farm animals the game can draw. Sheep and pigs join when Actors has them. */
export type LivestockKind = 'horse' | 'cow';

/** Hens about the yards (sim/poultry.ts): how many, where, and when the cock crows. */
export interface PoultryDef {
  /** Hens in a farm's yard, at least and at most; each farm keeps a cock too. */
  readonly farmHens: readonly [number, number];
  /** Share of the town's back yards (of at least `yardArea` m²) that keep a few hens. */
  readonly yardShare: number;
  readonly yardArea: number;
  /** Hens in such a yard, at least and at most, and the chance one has a cock too. */
  readonly yardHens: readonly [number, number];
  readonly yardCock: number;
  /** Hours awake (sunrise to dusk): outside them they sit and doze where they are. */
  readonly awake: readonly [number, number];
  /** Until this hour the cock crows now and then. */
  readonly crowUntil: number;
}

export interface StartSpec {
  /** Biome ids the start town may lie in, in order of preference. */
  readonly biomes: readonly string[];
  /** Elevation range of the start, metres above the sea. */
  readonly elevation: readonly [number, number];
  /** Steepest ground under the town, rise per metre. */
  readonly maxSlope: number;
  /** Least height difference within 6 km of the start, metres: something to look at (D18). */
  readonly vista: number;
  /**
   * The kind of country the start lies in the midst of (a landscape kind's id, D56); in mesa country on a
   * valley floor, with plateaus in view. None: any kind.
   */
  readonly kind?: string;
}

/** The props the engine can draw in a dungeon (simple kit pieces). */
export const DUNGEON_PROPS = [
  'barrel', 'cask', 'rack', 'crate', 'sack', 'shelf', 'table', 'stool', 'cot', 'straw', 'rubble', 'bones',
  'candle', 'lantern', 'ledger', 'chest', 'web', 'nest', 'vat', 'bricks', 'beam', 'puddle', 'bin', 'jar', 'ladder', 'door',
  // A hole broken through a wall where something comes through (D62: a seal's breach, walled up by the hero).
  'breach',
] as const;
export type DungeonProp = (typeof DUNGEON_PROPS)[number];

/** What a room is used for: its name and what stands in it. */
export interface RoomUseDef {
  readonly id: string;
  /** As the player would call it ("the wine store"). */
  readonly name: string;
  /** Props that stand in it, most typical first. */
  readonly props: readonly DungeonProp[];
}

/**
 * One layer of a place's past (plan 8.1, history first): who built it, what lay there before, what went
 * wrong, who lives there now. `text` is a line of history; `{house}` stands for the house above.
 */
export interface HistoryDef {
  readonly id: string;
  readonly text: string;
  /** Room uses this layer leaves behind (ids of `RoomUseDef`). */
  readonly uses: readonly string[];
  /** Cycle patterns (@futuremagic/dungeon) that fit this layer's story. */
  readonly patterns?: readonly string[];
  /** Traces it leaves anywhere (soot, silt, bones). */
  readonly traces?: readonly DungeonProp[];
  readonly weight?: number;
  /** Only together with one of these layers (ids from the other lists). */
  readonly with?: readonly string[];
}

/** Who lives in a dungeon now: the problem the player solves. */
export interface DwellerDef extends HistoryDef {
  /** Who they are: an encounter met below (its id), and its creatures (the setting's names; the encounter's, as `who` gives them). */
  readonly encounter: string;
  readonly creatures: readonly string[];
  /** Use of the goal room. */
  readonly lair: string;
  /** Most of them in one room (a few big ones, or a swarm of small). */
  readonly crowd: number;
  /** How dangerous a cellar of theirs is, on the hero's power scale (a fresh hero is about 15). */
  readonly danger: number;
  /** What the household above notices: the hint lines an NPC can say. */
  readonly signs: readonly string[];
  /** A rare surprise among them (plan 8.1: breaking expectations), if any. */
  readonly surprise?: string;
}

/** How a kind of dungeon is spoken of once it is quiet; `{place}` is what it is called (going in is seen, not told). */
export interface DungeonWords {
  /** The line when it has gone quiet. */
  readonly quiet: string;
  /** What the household says when told it is quiet (the promise kept); `{coins}` the reward, `{place}` the place. */
  readonly thanks: string;
  /** What the one of the household says who comes to the hero in the place once it has gone quiet (else `thanks`). */
  readonly came?: string;
}

/** The setting's material for a kind of dungeon (plan 8: cellars in milestone 3, barrows after). */
/**
 * How a kind of dungeon takes shape inside (plan 8: "each kind has its own space rules"): how big it may
 * grow, which way it goes (a cellar down under its house, a tower up), how its way out looks, whether its
 * rock is carved (a natural cave) or built, and how its walls look.
 */
/** How big a dungeon's grid is in metres: a built cellar's 2 m cells and 2.8 m storeys, a natural cave's wider and higher. */
export interface DungeonScale {
  /** Metres per layout cell. */
  readonly cell: number;
  /** Metres per storey. */
  readonly storey: number;
  /** Cells a stair (a cave's ramp) takes to climb one storey. */
  readonly stairRun: number;
  /** Clear height of a passage, metres (rooms reach their storeys' full height). */
  readonly passage: number;
}

export interface DungeonSpace {
  /** Its grid in metres (none: a built cellar's). */
  readonly scale?: DungeonScale;
  /** Half extent of the layout grid, cells (a tower stands on a small foot). */
  readonly radius: number;
  /** Cells across a room of each size class, fewest and most (none: a cellar's, 2 to 5). */
  readonly rooms?: Readonly<Record<'nook' | 'small' | 'medium' | 'large', readonly [number, number]>>;
  /**
   * How the ways run (none: short and straight, as people dig them): free cells between a room and the one
   * it is reached from (fewest, most), what a turn costs (cells), the longest way (cells), how long all the
   * ways are together at least (metres), and how many storeys a room may lie up or down from where the graph
   * put it (the ways climb and drop to it).
   */
  readonly ways?: { readonly gap: readonly [number, number]; readonly turn: number; readonly longest: number; readonly least: number; readonly rise?: number };
  /** One room rises into a cavern: this many storeys high, this many cells across (fewest, most). */
  readonly cavern?: { readonly height: number; readonly size: readonly [number, number] };
  /** Most rooms in all. */
  readonly maxRooms: number;
  /** Deepest storey the graph may reach: without an older layer below, and with one. */
  readonly depth: readonly [number, number];
  /** Storeys the rooms climb as the way goes on (a tower: the goal near the top); 0: they stay where the graph put them. */
  readonly rise: number;
  /** The way back out, standing in the entrance room (a ladder up to a hatch, a tower's door). */
  readonly way: DungeonProp;
  /** How far props stand in from a wall's line, metres (a cave's rock bulges into the room). */
  readonly inset: number;
  /** The entrance room's size, cells: the house's footprint above it, or fixed. */
  readonly entrance: 'footprint' | readonly [number, number];
  /** Its rock is carved (a signed distance field meshed with surface nets), not built of walls and floors. */
  readonly carved: boolean;
  /** Its rock is a formed cave (D63, phase K: the setting's `caves`), the cellar's rooms told as places of it, not carved round a room layout. */
  readonly formed?: boolean;
  /** Wall torches by its doors (a natural cave has none: the lantern is all the light there is). */
  readonly torches: boolean;
  /** The hero comes in standing in the middle of the entrance room (a tower's door, a cave's rock step), else by the way out. */
  readonly arriveMid: boolean;
  /** Its built walls: rubble and brick (a cellar), or dressed stone with boarded upper floors (a tower). */
  readonly walls: 'rubble' | 'dressed';
  /**
   * Its lowest storey stands under water this deep (m over its floor; S8, a sea cave): its ways there are dived,
   * with breath, a spell, a potion or the otter. The lair, the safe spot and the way in always stay dry, and so do
   * the dwellers; at least one room on the way to the goal lies under it.
   */
  readonly flood?: number;
}

/**
 * A kind of dungeon as the engine reads it (C6c, D51): where it stands, what stands on the land over it,
 * and its space. The code reads this, never the kind's name, so a new kind is data (and at most a new shell).
 */
export interface DungeonForm {
  /**
   * Under a house of a town; out on the land on a rise, at the foot of a slope going into its hill, at the
   * foot of a cliff going into it (a slope where there is none), on level raised ground, or in a slope by the
   * sea going into it, the water just below (a sea cave).
   */
  readonly stands: 'house' | 'rise' | 'slope' | 'cliff' | 'level' | 'shore';
  /** Metres from the town's market it lies, at least and at most (out on the land). */
  readonly ring?: readonly [number, number];
  /** What people call one out on the land, `{dir}` the way from the town ("the barrow {dir} of the town"). */
  readonly called?: string;
  /** One word for it ("this cave"). */
  readonly word: string;
  /** What one may serve as: a lead (a place to promise), a hideout, a den. */
  readonly purposes: readonly string[];
  /** What stands on the land over it, an engine builder by name: a hatch in a house, a mound, a mouth in a crag, a keep. */
  readonly shell: 'hatch' | 'mound' | 'mouth' | 'keep';
  /** Trees keep off it: the clearing's middle this far behind its door, and its radius (metres). */
  readonly clearing?: { readonly back: number; readonly r: number };
  /** Set pieces made for these other kinds fit it too. */
  readonly pieces?: readonly string[];
  readonly space: DungeonSpace;
}

export interface CellarLore {
  /** How the kind takes shape and stands (C6c). */
  readonly form: DungeonForm;
  readonly words?: DungeonWords;
  readonly uses: readonly RoomUseDef[];
  /** Who dug the cellar and why. */
  readonly builders: readonly HistoryDef[];
  /** What lay there before the house: the storey below. */
  readonly older: readonly HistoryDef[];
  /** What went wrong. */
  readonly troubles: readonly HistoryDef[];
  readonly dwellers: readonly DwellerDef[];
  /**
   * Not every one holds dwellers (D57: some caves are sights to explore): this share of fresh ones stands
   * empty, told as `def` (its lair the room at the end, its signs what people say of it). Done once its end
   * is reached and what lies there searched. None: every one is lived in.
   */
  readonly empty?: { readonly share: number; readonly def: HistoryDef & { readonly lair: string; readonly signs: readonly string[] } };
}

/**
 * A school of magic (plan 10, D59): not a skill, only a family of spells and how they look. Its spells are
 * taught by its teachers, each at a level of the hero; the first opens the hero's mana.
 */
export interface SchoolDef {
  readonly id: string;
  readonly name: string;
  /** Its colour (sRGB 0..1): its spells glow in it. */
  readonly color: readonly [number, number, number];
  /** How its spells move and shimmer (C4): one of the engine's motifs. */
  readonly motif: SpellMotif;
}

/**
 * What a piece of gear can be better at (plan 11.5, D59): an uncommon or rare find adds a little to one or two.
 * aim: blows land and bite harder; guard: blows miss the hero; armour: what armour stops; block: a shield's
 * catch; spell: spells; stealth: unseen and unheard; speech: prices; health: more of it.
 */
export const QUALITIES = ['aim', 'guard', 'armour', 'block', 'spell', 'stealth', 'speech', 'health'] as const;
export type Quality = (typeof QUALITIES)[number];

/** The spell looks the engine draws (C4): flickering tongues, glittering ice, dull grit, pulsing growth, rays, a hollow dark. */
export const SPELL_MOTIFS = ['flame', 'frost', 'stone', 'bloom', 'radiance', 'shade'] as const;
export type SpellMotif = (typeof SPELL_MOTIFS)[number];

/** How a blow lands: the engine reads it for armour, sounds and the clip. */
export const DAMAGE_KINDS = ['cut', 'pierce', 'blunt', 'bite', 'claw', 'cold', 'fire', 'radiant', 'shadow'] as const;
export type DamageKind = (typeof DAMAGE_KINDS)[number];

/** One way to hit: a creature's bite, a weapon's swing. */
export interface AttackDef {
  readonly name: string;
  /** Damage before armour, lo..hi. */
  readonly damage: readonly [number, number];
  readonly kind: DamageKind;
  /** Reach, metres from the body's edge. */
  readonly reach: number;
  /** Seconds from one blow to the next. */
  readonly time: number;
  /** How well it is aimed (0..100, on the scale of the hero's prowess). */
  readonly prowess: number;
}

/** How a creature is drawn: an Actors person (race, look) or one of the engine's small bodies. */
export type CreatureBody =
  | {
    readonly kind: 'humanoid'; readonly race: string; readonly height: number; readonly skin?: string; readonly outfit: 'rags' | 'bandit' | 'grave' | 'guard'; readonly gaunt?: boolean;
    /** What it holds (an item id). */
    readonly held?: string;
    /** Only its bones: the raised dead. */
    readonly bones?: boolean;
  }
  | { readonly kind: 'rat' | 'spider'; readonly length: number; readonly color: string }
  /**
   * An animal of the land: Actors' wolf and deer, a boar grown by @futuremagic/creatures, a giant crab of the strand (S9), the elk and
   * the turtle (M2). `length` nose to rump, as drawn. `giant`: how many times the animal's normal size it is grown (D67, phase M; Actors'
   * Deform "giant" recipe with a `size`: thicker legs and neck for the weight, an old coat, a slow gait, not just scaled up); `length` is the size
   * it ends up, so a giant's is its normal length times `giant`. `radius`: the ground it keeps clear of other bodies (m), where
   * a third of its length is not its footprint (a turtle's shell is round).
   */
  | { readonly kind: 'beast'; readonly species: 'wolf' | 'deer' | 'boar' | 'crab' | 'shark' | 'elk' | 'turtle'; readonly length: number; readonly color: string; readonly giant?: number; readonly radius?: number };

/** Where an encounter is met: in a place below, under thick trees, on open land, by a road, on the strand (S9). */
export type EncounterWhere = 'below' | 'wood' | 'open' | 'road' | 'shore' | 'water' | 'sea';

/**
 * An encounter (C6b): who the hero meets together, how many, and where. The one definition that a
 * dungeon's dwellers and the wild's groups come from.
 */
export interface EncounterDef {
  readonly id: string;
  /** Who (creature ids): the first leads, the others follow at random. */
  readonly creatures: readonly string[];
  /** How many met together, at least and at most. */
  readonly count: readonly [number, number];
  /** Where they may be met. */
  readonly where: readonly EncounterWhere[];
  /** What meeting them gives the hero (what it answers): a fight, or a sight. */
  readonly need: 'challenge' | 'discovery';
  /** The leader is one only: the others are drawn from the creatures after it (a giant wolf leading plain wolves), never the leader's kind. */
  readonly lone?: boolean;
}

/**
 * Who lives on the land around a town (plan 9.3, the world simulation): a kind of group (an encounter),
 * where its territories lie and how many there are. The layout places them from the seed.
 */
export interface WildDef {
  readonly id: string;
  /** Who they are and how many (an encounter's id; it is met in this habitat). */
  readonly encounter: string;
  /** wood: under thick trees; open: meadows and heath; road: by a road out of town; shore: on a strand by the sea; sea: out in deep water, under the surface (S9). */
  readonly habitat: 'wood' | 'open' | 'road' | 'shore' | 'water' | 'sea';
  /** Metres from the town's market where their territories lie. */
  readonly ring: readonly [number, number];
  /** Territory radius, metres. */
  readonly range: number;
  /** Territories of this kind around a town. */
  readonly groups: number;
  /** How many in a group, within the encounter's own count (none: the encounter's count). */
  readonly count?: readonly [number, number];
  /** What the people who know the land say of them (D68, N2): none: nobody speaks of them. */
  readonly lore?: WildLore;
}

/**
 * What is told of a group of the wild (D68, N2): `told` the clause as they tell it (`{dir}` where it lies from the town: "north-east"),
 * `by` who knows it first-hand from their own rounds, and everyone else hears it from them: a person who takes up one of the pursuits, works one of the
 * trades (the building's trade), or is of the town's watch.
 */
export interface WildLore {
  readonly told: string;
  readonly by: { readonly pursuits?: readonly string[]; readonly trades?: readonly string[]; readonly watch?: boolean };
}

/**
 * Small life (plan 9.3): birds and squirrels about the land, in the world simulation, never fought. They forage, flee into the trees or take wing when someone comes near, and
 * keep to their roosts by night.
 */
export interface SmallLifeDef {
  readonly birds: readonly BirdKindDef[];
  /** The squirrel's looks (Actors' squirrel presets: grey, red, fox, black), picked by seed; empty: none. */
  readonly squirrels: readonly string[];
  /** Chance of a squirrel in a 32 m square of closed wood (less where the wood is thinner). */
  readonly squirrelChance: number;
  /** Shoals under the water (S9); none: no fish. */
  readonly fish?: readonly FishKindDef[];
}

/** A kind of small fish, swimming in shoals (S9). */
export interface FishKindDef {
  readonly id: string;
  /** Length, metres (a sprat 0.12, a herring 0.3). */
  readonly size: number;
  /** Colours of the back (sRGB 0xRRGGBB), one picked per shoal; the flanks and belly are silvered. */
  readonly colours: readonly number[];
  /** sea: off the coast; fresh: in lakes. */
  readonly water: 'sea' | 'fresh';
  /** How many in a shoal, at least and at most. */
  readonly count: readonly [number, number];
  /** Chance of a shoal in a 32 m square of water deep enough. */
  readonly chance: number;
}

/** A kind of bird (plan 9.3). */
export interface BirdKindDef {
  readonly id: string;
  /** Length, metres (a sparrow 0.15, a crow 0.45). */
  readonly size: number;
  /** Colours of the back (sRGB 0xRRGGBB), one picked per bird; the belly is paler. */
  readonly colours: readonly number[];
  /**
   * wood: a few forage on the woodland floor and flee up into the crowns; open: the same on meadows and
   * at wood edges, fleeing to the nearest trees or farther over the grass; flock: many wheel over open
   * land and fields, settle to feed, and rise together; shore: a flock over the coast (S9: gulls), wheeling
   * over the strand and the water off it, settling on the strand.
   */
  readonly habitat: 'wood' | 'open' | 'flock' | 'shore';
  /** How many together, at least and at most. */
  readonly count: readonly [number, number];
  /** Chance of a group in a square where they live (32 m; flocks 128 m). */
  readonly chance: number;
  /** Wing beats per second. */
  readonly beat: number;
}

/**
 * What a hold's wardens show the hero with their bodies (plan 11.6, game/hold.ts): `warn` a raised hand as they come near, `last` the
 * weapons drawn, `settle` giving way once the hero has gone back, `greet` a wave to someone welcome. (The D64 bands that warned, robbed and
 * jeered are retired by D69: a foe now simply attacks within its aggro radius.)
 */
export const WARN_TURNS = ['warn', 'last', 'settle', 'greet'] as const;
export type WarnTurn = (typeof WARN_TURNS)[number];

/**
 * Simple aggro (D69, phase Z1): a foe hostile to the hero attacks once the hero is within its aggro radius and in its sight. The radius is
 * `even` at the hero's level (a kind may set its own, `CreatureDef.aggro`), `up` metres wider for each level the foe stands above the hero
 * to `max`, `down` metres narrower for each level below to `min`; a foe `grey` or more levels below the hero starts nothing. Pulling one
 * brings those of its group within `link` metres. A foe chased more than `leash` metres from where it was pulled, or `chase` seconds with
 * no blow either way, gives up, goes home and heals. `con`: the level differences where the name's colour changes (grey at `-grey` and
 * below, green to `-green`, blue to `-blue`, white at even, yellow below `+red`, red from it).
 */
export interface AggroDef {
  readonly even: number;
  readonly up: number;
  readonly down: number;
  readonly min: number;
  readonly max: number;
  readonly grey: number;
  readonly link: number;
  readonly leash: number;
  readonly chase: number;
  readonly con: { readonly green: number; readonly blue: number; readonly red: number };
}

/**
 * A creature (plan 9.3, 12, D29): its body, senses, temper and power. Its danger is fixed by what it is,
 * never scaled to the player; weak ones fight anyway, as they do not know the player is a champion.
 */
export interface CreatureDef {
  /** As dwellers name it ("giant rat"). */
  readonly id: string;
  readonly name: string;
  readonly plural: string;
  /** Someone known by name (one out with the hero, fighting beside them): named so, never "the ...". */
  readonly proper?: boolean;
  readonly body: CreatureBody;
  readonly health: number;
  /** Damage taken off every blow. */
  readonly armour: number;
  /** Dodging and parrying (0..100, on the scale of the hero's prowess). */
  readonly defence: number;
  /** Running speed, m/s. */
  readonly speed: number;
  /** Walks the bottom of water this deep (m), not swimming: a crab sidles into the sea along the bed. Unset: it wades only a knee deep. */
  readonly bed?: number;
  readonly attacks: readonly AttackDef[];
  /** Sees this far in the dark (m) and much farther by the hero's light; hears a running hero this far. */
  readonly senses: { readonly sight: number; readonly hearing: number };
  /**
   * skittish: keeps away unless cornered; hostile: attacks a hero hostile to its faction within its aggro radius (D69); neutral: watches
   * the hero and fights only once struck (a boar, D69); placid: takes no notice of the hero at all, afraid of nothing, and defends itself
   * only once struck (the peaceful giants, D67).
   */
  readonly temper: 'skittish' | 'hostile' | 'neutral' | 'placid';
  /** Its aggro radius at the hero's level (m, D69); none: the setting's (`AggroDef.even`). */
  readonly aggro?: number;
  /** Who it belongs to (D65): a people's id or one of `factions.others`. It never changes. */
  readonly faction: string;
  /**
   * A shy beast's flight distance, metres (deer): farther off it only lifts its head and watches the hero,
   * nearer it bolts, and it runs until twice this far before it grazes again, never back towards the hero.
   */
  readonly wary?: number;
  /**
   * How it hunts a shy beast (Arnd 2026-11-02): it creeps up unseen, then one short fast burst; if the burst does not
   * bring the beast down it gives up and rests. `from`: metres from the prey at which the burst starts if the prey has not
   * noticed it; `secs`: how long the burst lasts; `burst`: its pace then, as a multiple of the creature's speed;
   * `seen`: chance (0..1) that the prey notices it when it comes within the prey's flight distance, which starts the burst early.
   */
  readonly stalks?: { readonly from: number; readonly secs: number; readonly burst: number; readonly seen: number };
  /** 0..1: how much of its health it loses before it runs (1 never runs). */
  readonly morale: number;
  /** Calls the others of its den when it sees the hero. */
  readonly pack: boolean;
  /** Its part in a group fight. */
  readonly role: 'leader' | 'melee' | 'swarm';
  /** Power, on the scale of the hero's (a fresh hero is about 10). */
  readonly danger: number;
  /** Treasure table id (items) for what it carries. */
  readonly loot?: string;
  /** What the player notices before the fight (a sound, a smell). */
  readonly tell: string;
  /** Lines when it breaks expectations (plan 8.1): a goblin begging in broken Common. */
  readonly pleas?: readonly string[];
}

/** How a weapon is swung (the hero's clip). */
export type WeaponSwing = 'slash' | 'slam' | 'thrust' | 'punch';

export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

export const SLOTS = ['head', 'body', 'hands', 'feet', 'cloak', 'main', 'off', 'ring', 'amulet'] as const;
export type Slot = (typeof SLOTS)[number];

/** An item kind of the catalogue (plan 11.5, D31). Rarity and bonuses come when one is found. */
export interface ItemDef {
  readonly id: string;
  readonly name: string;
  readonly kind: 'weapon' | 'shield' | 'armour' | 'potion' | 'food' | 'tool' | 'valuable' | 'writing';
  readonly slot?: Slot;
  /** Weapons: how it hits, and how it is swung (`swing`: a blade or axe slashes, a mace slams, fists punch). */
  readonly weapon?: { readonly swing: WeaponSwing; readonly damage: readonly [number, number]; readonly kind: DamageKind; readonly time: number; readonly reach: number };
  /** Armour and shields: damage taken off, and a shield's chance to block (0..1). */
  readonly armour?: number;
  readonly block?: number;
  /** Potions and food: health restored. */
  readonly heal?: number;
  /** Potions: an effect the drinker wears (a draught of the deep: water breathing for minutes, S5). */
  readonly effect?: EffectApply;
  /** Potions: ability points it gives when drunk (D61: the potion of learning). */
  readonly learning?: number;
  /** Copper pieces. */
  readonly value: number;
  readonly weight: number;
  /** A line of lore on its card. */
  readonly lore?: string;
  /** Writings (tomes, scrolls; C3, D49): the taught ability read from it (a first spell brings mana). */
  readonly teaches?: string;
  /** A portal stone: one glyph marks home, the other opens a portal back to it (game/portalStone.ts). */
  readonly portal?: boolean;
}

/** A named legendary item with its place in the canon (plan 11.5). */
export interface UniqueDef {
  readonly id: string;
  readonly base: string;
  readonly name: string;
  readonly bonuses: Partial<Readonly<Record<Quality, number>>>;
  readonly lore: string;
  /** Least danger of a place that may hold it. */
  readonly danger: number;
  /** An ability only items give (D31, C5): the hero has it while wearing this. */
  readonly grants?: string;
}

/** What a place or creature of some danger holds. */
export interface TreasureDef {
  readonly id: string;
  /** Item ids with weights. */
  readonly items: readonly (readonly [string, number])[];
  /** How many items, lo..hi. */
  readonly count: readonly [number, number];
  /** Coins, copper, lo..hi. */
  readonly coins: readonly [number, number];
  /**
   * Rare finds rolled on their own, besides the items (D61: the potion of learning): each is there with
   * `chance` plus `perDanger` for each point of the danger it is found at (at most `TOP_FIND`).
   */
  readonly finds?: readonly TreasureFind[];
}

/** A rare find in a treasure table, likelier the more dangerous the place (D61). */
export interface TreasureFind {
  readonly item: string;
  readonly chance: number;
  readonly perDanger: number;
}

/** The most a rare find's chance grows to, however dangerous the place. */
export const TOP_FIND = 0.3;

/** Items: the catalogue, the legendary ones, treasure tables, and the words for rarer finds. */
export interface ItemCatalog {
  readonly items: readonly ItemDef[];
  readonly uniques: readonly UniqueDef[];
  readonly treasure: readonly TreasureDef[];
  /** Name parts for uncommon and rare finds, by the quality they add most to ("Keen" for aim). */
  readonly affixes: Readonly<Record<Quality, { readonly prefix: string; readonly suffix: string }>>;
}

/**
 * Upkeep (plan 11.5, 11.2): what a room and mending cost, and how it is said. Lines may use `{price}`
 * (coins as said), `{items}` (what was mended), `{name}` (the smith or keeper).
 */
export interface UpkeepDef {
  /** A night's room at the inn, copper. */
  readonly room: number;
  /** Mending a broken item costs this share of its worth as new (less for one only worn). */
  readonly repair: number;
  /** The hour the hero rises after a night at the inn. */
  readonly rise: number;
  readonly words: {
    /** Talk topics: the innkeeper's room, the smith's mending. */
    readonly roomTopic: string;
    readonly repairTopic: string;
    /** The keeper's answer as the room is taken (`{price}`), or when the purse is too light. */
    readonly roomGiven: string;
    readonly roomTooDear: string;
    /** The smith's answer as the bench is opened. */
    readonly repairLine: string;
    /** The note on waking after a night at the inn. */
    readonly slept: string;
    /** The smith: nothing needs mending; mended; could not mend it all (`{left}`). */
    readonly nothingToMend: string;
    readonly mended: string;
    readonly mendTooDear: string;
    /** An innkeeper asked for food or drink: supper comes with a room (`{price}`). */
    readonly supper: string;
    /** A worn thing looks so now (`{item}`). */
    readonly worn: string;
    readonly battered: string;
    readonly broken: string;
    /** Where one wakes after a fall, as in "You wake in …": one's room at the inn, the temple, the inn (no room, no temple). */
    readonly wakeRoom: string;
    readonly wakeTemple: string;
    readonly wakeInn: string;
  };
}

/** A weapon ability on the belt (plan 11.2; Norgo's recipe format comes with milestone 6). */
/**
 * An ability (plan 10): its costs, cooldown and cast time, and a recipe of steps (`ops`) the recipe runner
 * (game/recipe.ts) plays, ported from Norgo's format. Weapon abilities are recipes too: a `blow` step lands on
 * the next swing. Numbers are base values; the hero's level (and a spell's gear) scales damage, healing and effects.
 */
export interface AbilityDef {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  /** Its glyph on the action bar and in the ability book. */
  readonly icon?: string;
  /**
   * Not known at the start: a teacher opens it (D49), or the debug menu does. Absent: every hero knows it.
   */
  readonly taught?: boolean;
  /** Only an item gives it (D31, C5): known while a worn item grants it, never taught. */
  readonly item?: boolean;
  /** How its spell shows when not as its school's (an item's ability): colour (sRGB 0..1) and motif. */
  readonly glow?: { readonly color: readonly [number, number, number]; readonly motif: SpellMotif };
  /** A spell's school of magic (absent: not a spell). */
  readonly school?: string;
  /** The hero's level a teacher asks before teaching it (D59; absent: 1). */
  readonly level?: number;
  /** What it is aimed at: a foe (the target), or the hero themself. Absent: a foe when a step needs one. */
  readonly aim?: 'foe' | 'self';
  /** How far the target may be, metres (absent: the weapon's reach for a blow, else 24). */
  readonly range?: number;
  /** What it costs, paid when it goes off. */
  readonly cost?: AbilityCost;
  /** Seconds before it can be used again. */
  readonly cooldown: number;
  /** Seconds standing still to cast it (absent or 0: at once). Moving breaks the cast. */
  readonly cast?: number;
  /** How this ability grows with the hero's level, where it differs from the setting's (growth.scale; G2). */
  readonly scale?: Partial<AbilityScale>;
  readonly ops: readonly AbilityOp[];
}

export interface AbilityCost {
  readonly stamina?: number;
  readonly mana?: number;
  readonly health?: number;
}

/** Where a recipe step is centred: the caster, the target, or the point the cast (or zone) works at. */
export type OpAnchor = 'self' | 'target' | 'point';
/** Whom an area touches. */
export type OpWho = 'foes' | 'friends' | 'all';

/** A status effect put on someone (the setting's `effects`); magnitude is per second for damage and healing. */
export interface EffectApply {
  readonly id: string;
  readonly magnitude: number;
  readonly duration: number;
  /** 0..1 (absent: always). */
  readonly chance?: number;
}

/** Shapes the land may take for a terrain step (geomancy; the world decides where it can). */
export type TerrainShape = 'wall' | 'pillar' | 'mound' | 'crater' | 'bridge';

/** One step of an ability's recipe (Norgo's format, plan 10). `look` names how the game shows it. */
export type AbilityOp =
  /** A weapon blow at the target on the next swing; `again` keeps swinging (Strike). */
  | { readonly op: 'blow'; readonly power: number; readonly aim?: number; readonly stagger?: number; readonly again?: boolean }
  /** Something thrown or loosed at the target: it flies at `speed` m/s and lands on whatever it meets first. */
  | {
      readonly op: 'projectile'; readonly speed: number; readonly damage?: number; readonly kind?: DamageKind; readonly radius?: number;
      readonly effect?: EffectApply; readonly onHit?: readonly AbilityOp[]; readonly look?: string;
    }
  /** At once on everyone in a sphere. */
  | {
      readonly op: 'area'; readonly radius: number; readonly at?: OpAnchor; readonly damage?: number; readonly kind?: DamageKind; readonly heal?: number;
      readonly effect?: EffectApply; readonly who?: OpWho; readonly look?: string;
    }
  /** A lasting place that plays its own steps every `tick` seconds (at its middle) for `duration` seconds. */
  | { readonly op: 'zone'; readonly radius: number; readonly duration: number; readonly tick: number; readonly at?: OpAnchor; readonly ops: readonly AbilityOp[]; readonly look?: string }
  /** A status effect on the caster or the target. */
  | { readonly op: 'effect'; readonly to: 'self' | 'target'; readonly effect: EffectApply }
  /** Health back: `amount`, or with `share` that share of the most health. */
  | { readonly op: 'heal'; readonly to: 'self' | 'target'; readonly amount: number; readonly share?: boolean }
  /** The land reshaped (a wall, a pillar…), where the world allows it (volumes, D9). */
  | { readonly op: 'terrain'; readonly shape: TerrainShape; readonly at?: OpAnchor; readonly radius: number; readonly height?: number; readonly length?: number }
  /** A change of the hero's shape (bird form). */
  | { readonly op: 'shape'; readonly into: 'bird' | 'otter'; readonly change: number; readonly back: number; /** Breath under water lasts this many times longer in the shape (an otter's). */ readonly hold?: number }
  /** Its steps, `t` seconds later. */
  | { readonly op: 'delay'; readonly t: number; readonly ops: readonly AbilityOp[] }
  /** Only for the eye and the ear. */
  | { readonly op: 'look'; readonly look: string; readonly at?: OpAnchor };

/** A change of the hero's shape (an ability's `shape` step). */
export type ShapeDef = Extract<AbilityOp, { op: 'shape' }>;

/** A status effect (plan 10): what it does per unit of magnitude while it lasts. */
export interface EffectDef {
  readonly id: string;
  readonly name: string;
  readonly icon?: string;
  /** Good or bad for whoever has it. */
  readonly kind: 'boon' | 'bane';
  /** Damage of this kind, magnitude per second. */
  readonly dot?: DamageKind;
  /** Health back, magnitude per second. */
  readonly hot?: boolean;
  /** Slowed by magnitude (0..1, a share of the speed). */
  readonly slow?: boolean;
  /** Cannot act at all (staggered, frozen). */
  readonly hold?: boolean;
  /** Magnitude added to armour. */
  readonly ward?: boolean;
  /** Runs from whoever put it on (a creature's terror). */
  readonly fear?: boolean;
  /** Harder to see and hear, by magnitude (0..1, a share). */
  readonly veil?: boolean;
  /** Breathes under water for as long as it lasts (S5, D60). */
  readonly gills?: boolean;
}

/**
 * What the player's hero may look like (plan 11.4, D30): the shared Actors character creator offers only
 * what fits the setting. Generous, but leaving out what clearly does not fit.
 */
export interface HeroLooksDef {
  /** Actors theme tags the setting's clothes, hair and peoples fit (Actors' THEMES, e.g. "medieval"). */
  readonly themes: readonly string[];
  /** Actors flags left out whatever the themes (e.g. "real-faith": real-world religious symbols). */
  readonly without: readonly string[];
  /** The peoples a hero can be born to, by Actors' race id (each needs `names`). */
  readonly races: readonly string[];
  /** Actors outfit presets a new hero starts in, one drawn per hero (each must fit the themes). */
  readonly outfits: readonly string[];
  /**
   * The build a random hero is drawn in (the first hero and every roll of the dice): heroes start young and
   * fit, not as anyone at all. Values outside a range are drawn again inside it. By hand the player may still
   * pick any look. None: Actors' whole range.
   */
  readonly build?: HeroBuildDef;
  /**
   * The tallest a hero stands (m): doors, ceilings, stairs and ways are built for it. A taller look (Actors'
   * height slider reaches 2.4 m for an elf) is brought down to it.
   */
  readonly maxHeightM?: number;
}

/** Ranges a random hero's body is drawn in, as Actors' body values ([low, high]). */
export interface HeroBuildDef {
  /** Age in years (Actors: 18..90). */
  readonly ageYears?: readonly [number, number];
  /** Body fat, 0..1. */
  readonly weight?: readonly [number, number];
  /** Muscle, 0..1. */
  readonly muscle?: readonly [number, number];
  /** 0 plain .. 1 ideal proportions. */
  readonly proportions?: readonly [number, number];
  /** Height slider, 0..1, for humans only (the other peoples take their height from Actors' lore). */
  readonly height?: readonly [number, number];
  /** Bust, 0..1, for women. */
  readonly cupSize?: readonly [number, number];
  /** Actors' detail sliders by id (MakeHuman modifiers, e.g. "stomach/stomach-pregnant-decr-incr"; none = 0). */
  readonly details?: Readonly<Record<string, readonly [number, number]>>;
}

/**
 * A hero's past (plan 11.4, D59): what they did before the story starts. It gives the kit of that life, a
 * first ability or two, and one or two people in town who already know them.
 */
export interface BackgroundDef {
  readonly id: string;
  readonly name: string;
  /** A line or two on who they were. */
  readonly text: string;
  /** Taught abilities that life already taught them. */
  readonly abilities: readonly string[];
  /** What they wear (item ids by slot), carry and own (copper). */
  readonly kit: { readonly worn: Partial<Readonly<Record<Slot, string>>>; readonly pack: readonly string[]; readonly coins: number };
  /**
   * Who in town knows them, by trade (the town's trades: 'smith', 'innkeeper', 'reeve', 'keeper' …; the
   * first of these the town has, up to two). `line` greets the hero: {hero} is their name, {name} the speaker's.
   */
  readonly known: readonly { readonly trade: string; readonly line: string }[];
}

/** How the hero stands with a people (plan 11.6, D34), from the lowest to the highest. */
export const TIERS = ['hated', 'unwelcome', 'stranger', 'friend', 'honoured'] as const;
export type Tier = (typeof TIERS)[number];

/**
 * A people as a faction (plan 11.6, D34): what they think of the hero is one number, −100 .. 100, that
 * the game reads for greetings, prices, who will talk and whether the guards let the hero in.
 */
export interface PeopleDef {
  /** Actors' race id (human, dwarf, halfling, elf). */
  readonly id: string;
  /** One of them, and all of them ("dwarf", "dwarves"). */
  readonly name: string;
  readonly plural: string;
  /** What they think of a stranger at first, and of one of their own kin (−100 .. 100). */
  readonly regard: number;
  readonly kin: number;
  /** How they open a talk, by standing (one picked per person; none for a tier: the talk's own greeting). */
  readonly greet: Partial<Readonly<Record<Tier, readonly string[]>>>;
  /** What they say instead of talking, hated (one picked per person). */
  readonly refuse: readonly string[];
  /** Unwelcome: what they say instead of their news. */
  readonly curt: readonly string[];
  /** Their own place (none: they live among others). */
  readonly hold?: HoldDef;
}

/**
 * A people's own place (plan 11.6): the gate of a hold cut into a hillside, a court before it and its
 * guards. Walking in unwelcome is dangerous: the guards warn twice, then fight.
 */
export interface HoldDef {
  /** What it is called ("Durgan's Gate"). */
  readonly name: string;
  /** Metres from the start town's market where it lies (the layout picks a hillside in that ring). */
  readonly ring: readonly [number, number];
  /** The least standing the guards let in. */
  readonly welcome: Tier;
  /** Who keeps the gate (a creature id) and how many. */
  readonly guard: string;
  readonly guards: number;
  /** What the guards call out: the first warning, the last, as they attack, and to someone welcome. */
  readonly warn: readonly string[];
  readonly last: readonly string[];
  readonly attack: string;
  readonly hail: readonly string[];
  /** Their own people in a town tell of it: the topic, the answer (`{hold}`), and the journal's title. */
  readonly topic: string;
  readonly told: string;
  readonly lead: string;
}

/** What earns experience (D58): a fight is weighed by danger; the rest count once each. */
export const GROWTH_SOURCES = ['cleared', 'kept', 'band', 'task', 'help', 'town', 'place', 'sight', 'read', 'learn'] as const;
export type GrowthSource = (typeof GROWTH_SOURCES)[number];

/**
 * Levels and experience (D58): everything the hero does counts towards the next level. A foe's experience is
 * weighed by its danger against the danger a hero of their level meets as an even fight, so foes the hero has
 * outgrown give next to nothing; deeds and discoveries count once each.
 */
export interface GrowthDef {
  /** Experience to reach each level: `xp[0]` is level 1 (0), the last the highest level. */
  readonly xp: readonly number[];
  /** What each level above the first adds. */
  readonly perLevel: { readonly health: number; readonly stamina: number; readonly mana: number };
  /**
   * The hero's prowess (D59: the level is the skill): how well they aim, dodge, wear armour and cast, on the
   * scale of the creatures' aim and defence (0..100), at level 1 and how much more at each level above.
   */
  readonly prowess: { readonly base: number; readonly step: number };
  /** The foe danger that is an even fight at level 1, and how much more at each level above. */
  readonly even: { readonly base: number; readonly step: number };
  /** Experience per point of a foe's danger, met as an even fight. */
  readonly fight: number;
  /** Experience for each deed or discovery, once each. */
  readonly deeds: Readonly<Record<GrowthSource, number>>;
  /**
   * How an ability grows with the hero (G2, D58): the share each part gains per level above the ability's
   * own; an ability's own `scale` sets its parts instead. `spell` is the share per point of the spell
   * quality gear adds to a spell's damage and healing.
   */
  readonly scale: AbilityScale & { readonly spell: number };
  /**
   * Ability points (D61): how many each level gives (the first level too), and the trainer's words when the
   * hero has none free. Learning an ability from a trainer or a writing costs one; gifts and worn items none.
   */
  readonly points: { readonly perLevel: number; readonly none: string };
}

/** The share an ability's damage, healing, effect duration and range gain per level above its own (G2). */
export interface AbilityScale {
  readonly damage: number;
  readonly heal: number;
  readonly duration: number;
  readonly range: number;
}

/** How one faction stands towards another (D65): constant, never moved by anything the hero does. */
export const HOSTILITIES = ['ally', 'neutral', 'wary', 'hostile'] as const;
export type Hostility = (typeof HOSTILITIES)[number];

/**
 * A faction besides the peoples (D65): smugglers, bandits, goblins, the undead, the town watch, beasts of prey and the beasts
 * they hunt. Like a people it has one number for what it thinks of the hero (`regard`, −100 .. 100).
 */
export interface FactionDef {
  readonly id: string;
  readonly name: string;
  readonly plural: string;
  /** What it thinks of the hero at first. */
  readonly regard: number;
  /** It hears of deeds: killing its kind moves the hero's standing with it and with its foes, and a change of tier is told. Beasts do not. */
  readonly aware: boolean;
}

/**
 * Factions and who is against whom (D65). The peoples (`peoples`) are factions too. Every creature kind has one (`CreatureDef.faction`),
 * every townsperson their people's. The matrix is constant: creatures do not gain or lose factions or friends; only the hero's standing moves.
 */
export interface FactionsDef {
  readonly others: readonly FactionDef[];
  /** Each pair that is not neutral, both ways round (a faction is its own ally). */
  readonly matrix: readonly (readonly [string, string, Hostility])[];
  /** The hero kills one of an aware faction: standing with it moves by `own` (negative), and with every faction hostile to it by `foes`, never raised past `upTo` that way. */
  readonly kill: { readonly own: number; readonly foes: number; readonly upTo: number };
  /**
   * The one short cry a humanoid foe of a faction shouts in a bubble as it attacks (D69, open question 9: "Intruder!"), by faction; a
   * faction with none attacks in silence (the walking dead). Nothing is said before the fight.
   */
  readonly cries: Readonly<Partial<Record<string, readonly string[]>>>;
}

export interface SettingModule {
  readonly contractVersion: typeof CONTRACT_VERSION;
  /** Stable lowercase slug: the save identity. */
  readonly id: string;
  /** Bump when the saved meaning of the module changes. */
  readonly version: number;
  readonly title: string;
  readonly world: WorldShape;
  readonly start: StartSpec;
  /** The kinds of dungeon, by id (plan 8, C6c): each its lore and its form. A cellar is the fallback. */
  readonly dungeons: { readonly cellar: CellarLore; readonly [kind: string]: CellarLore | undefined };
  /** The peoples as factions (plan 11.6, D34), and what changes the hero's standing with them. */
  readonly peoples: readonly PeopleDef[];
  /** The factions besides the peoples, and the hostility between all (D65). */
  readonly factions: FactionsDef;
  /** Levels and experience (D58). */
  readonly growth: GrowthDef;
  /** Simple aggro, links, leash and con colours (D69, Z1). */
  readonly aggro: AggroDef;
  /** The schools of magic (plan 10, D59): its spells' families and looks. */
  readonly schools: readonly SchoolDef[];
  readonly creatures: readonly CreatureDef[];
  readonly items: ItemCatalog;
  /** Rooms and mending (plan 11.5). */
  readonly upkeep: UpkeepDef;
  readonly abilities: readonly AbilityDef[];
  /** Status effects abilities put on (plan 10). */
  readonly effects?: readonly EffectDef[];
  readonly hero: HeroLooksDef;
  /** The pasts a hero can choose (plan 11.4), the first the default. */
  readonly backgrounds: readonly BackgroundDef[];
  /** What lives on the land around a town. */
  readonly wild: readonly WildDef[];
  /** Everyone the hero can meet, in groups (C6b): the dwellers below, the wild's groups and the events' bands are these. */
  readonly encounters: readonly EncounterDef[];
  /** Birds and squirrels about the land; without it the land has none. */
  readonly smallLife?: SmallLifeDef;
  /** The setting's colour key over the day; without it the engine's neutral grade. */
  readonly look?: LookDef;
  /** Caves that form (D63, phase K): rock, sizes, shares. None: only the old grid caves. */
  readonly caves?: CavesDef;
  /** The memorable structures camps are built round (D69, Z4): who builds, who holds, which kinds. None: no camp structures. */
  readonly structures?: StructuresDef;
  /** The fixed camps of the land, and the zones they are laid out in (D69, Z2, Z3). None: no camps, no zones. */
  readonly camps?: CampsDef;
  /** What stands in homes and workshops, as tagged things (plan 2b; classic/homes.ts). None: buildings stay empty. */
  readonly homes?: HomesDef;
  /** The land's hand-made people (plan A13; classic/inhabitants.ts): each their own home, trade, kin and nature. */
  readonly inhabitants?: readonly InhabitantDef[];
  /** How everyone else of every settlement is made from its buildings and the seed (plan 3c; src/people/cast.ts). */
  readonly cast?: CastDef;
  /** How the people talk: shared lines, bark rules, words for claims (plan 3d; classic/talk.ts). */
  readonly talk?: TalkDef;
  /** The inn's taproom (plan 3a; classic/inn.ts): laid out by hand and dressed. None: the inn stays shut. */
  readonly inn?: InnDef;
  /** The market's stalls (classic/market.ts): what each kind sells and buys, who keeps it. None: the stalls stand empty. */
  readonly market?: MarketDef;
}

/**
 * The inn (plan 3a), the first real interior: its taproom laid out by hand round what its plan fixes (the door, the
 * hearth with its chimney, the stairs up), then dressed in layers of tagged things by their kinds' rules (stools round
 * the bar, benches at the tables, mugs left on them). Its kinds extend the homes' (one catalogue).
 */
/** A house's stock of something it uses up (InnDef.stocks). */
export interface StockDef {
  /** What it is, as people say it (`wood`, `ale`). */
  readonly what: string;
  /** The kind of thing that holds it, and which of its state's keys. */
  readonly kind: string;
  readonly state: string;
  readonly low: number;
  readonly full: number;
  /** The offers whose use takes some (`tend the fire`), and how much each time. */
  readonly uses: readonly string[];
  readonly each: number;
  /** Who deals in it (their tags): one asks them to bring more. */
  readonly dealers: readonly string[];
  /** Where one fetches it oneself (`woods`, `village`: the society's world says where that is). */
  readonly from: string;
}

export interface InnDef {
  readonly kinds: readonly KindSpec[];
  /** The model drawn for a kind (`public/props/<pack>.fmpk`), by state where the state changes the look. */
  readonly models: Readonly<Record<string, string | { readonly state: string; readonly by: Readonly<Record<string, string>> }>>;
  /** A kind's model drawn this many times its made size (its kind's `size` is the drawn one); none: 1. */
  readonly scales?: Readonly<Record<string, number>>;
  /** The props pack the models are in (`inn`: public/props/inn.fmpk). */
  readonly pack: string;
  /**
   * The notice board's notices (plan 3b): the kind a notice pinned up is, and the small things people carry and may drop
   * on their walks (what goes lost, and onto the board). None: nobody loses anything.
   */
  readonly notices?: { readonly notice: string; readonly lose: readonly string[]; /** A person's chance a day to drop one. */ readonly chance?: number; /** How much each matters to its owner, 0..1 (default 0.5). */ readonly dear?: Readonly<Record<string, number>> };
  /**
   * What the house lives by and runs short of (src/people/goals.ts): a thing of `kind` holds it in its `state` (the
   * firewood's logs, the keg's ale); using `uses` (an offer, done) takes `each` of it; at `low` or less those of the
   * house who see it are short, and seeing to it brings it back to `full`. None: nothing runs short.
   */
  readonly stocks?: readonly StockDef[];
  /** The pieces laid by hand, in order; one that does not fit the room is left out. */
  readonly lay: readonly InnPiece[];
  /**
   * At most this many of the pieces laid with room round them (`InnPiece.clear`: the long tables), spread over the floor
   * (each where it stands furthest from those laid before), so a big room keeps its open floor and its ways between.
   * None: as many as fit, in order.
   */
  readonly spread?: number;
  /** Then the rest, by the kinds' rules. */
  readonly dress: readonly DressItem[];
}

/**
 * A piece of the taproom laid by hand. The room's frame: `a` across it, `b` from the door's wall (−1) to the back (+1),
 * each a share of the half extent plus metres; turned so the stairs are on the +a side (the hearth on the −a side when
 * it is on a side wall). `hearth: 'side' | 'back'`: only where the plan put the hearth there.
 */
export interface InnPiece {
  readonly kind: string;
  readonly a: readonly [number, number];
  readonly b: readonly [number, number];
  /** Which way its front faces in the room's frame: towards the door (`front`), the back, −a (`left`) or +a (`right`). */
  readonly face: 'front' | 'back' | 'left' | 'right';
  readonly hearth?: 'side' | 'back';
  /** Free floor it needs along both its sides (m): a table's benches and the way past them (instead of its kind's `front`). */
  readonly clear?: number;
  /** Seats drawn up to it, facing it: along both its sides (a table's benches) or its front only (a bar's stools), one in the middle or one every `each` metres. */
  readonly seats?: { readonly kind: string; readonly sides: 'both' | 'front'; readonly each?: number };
  /** Laid facing the hearth this far before it (m) instead of at `a`, `b` (the settle). */
  readonly byHearth?: number;
  /** Placed regardless of the walkway (a bar must stand); otherwise skipped when it does not fit. */
  readonly must?: boolean;
}

/** A building one lives in, in a settlement's plan: the `nth` (default 0) of its kind, and of its trade if named. */
export interface HomeDef {
  readonly building: BuildingKind;
  readonly trade?: string;
  readonly nth?: number;
}

/** One hand-made person of the land (A13): who they are, where they live, who they are to the others. */
export interface InhabitantDef {
  /** Stable lowercase id (the save identity; their mind's id). */
  readonly id: string;
  /** Their given name; others name them by it once they know them. */
  readonly name: string;
  /** How a stranger would name them ("the smith", "the smith's girl"). */
  readonly known: string;
  /**
   * Their home in a settlement (by layout id): the `nth` building (from 0, in the plan's order) of this kind, and of
   * this trade if one is named; where the seed planned none such, the first of `or` that stands. A town planned
   * without any of them has no such person.
   */
  readonly home: HomeDef & { readonly town: string; readonly or?: readonly HomeDef[] };
  /** What they are, for what things offer them (`smith`, `adult`, `child`). */
  readonly tags: readonly string[];
  /** The habits of their days, by kind of life (src/people/day.ts `DAYS`: `smith`, `household`). */
  readonly day: string;
  /** Minutes later (negative: earlier) they keep that day than others of its kind: a lark, a slugabed. */
  readonly keeps?: number;
  /** Their nature, 0..1 each (@futuremagic/mind Big Five); ordinary where not given. */
  readonly traits: { readonly openness?: number; readonly conscientiousness?: number; readonly extraversion?: number; readonly agreeableness?: number; readonly neuroticism?: number };
  /** Who they already know and how (kin, a neighbour): liking, trust, respect -1..1, familiarity 0..1 as a floor. */
  readonly knows: readonly { readonly other: string; readonly ties: readonly string[]; readonly liking: number; readonly trust: number; readonly respect: number; readonly familiarity: number }[];
  /** How they talk, and their own lines (plan 3c, 3d). Without one they speak in the shared lines of their temperament. */
  readonly voice?: VoiceDef;
}

/**
 * The moments a person speaks (plan 3d). In talk: `greet` someone they know, `greetStranger` first words to someone
 * they do not, `wellGood` and `wellLow` asked how they are (by mood), `askBack` the question returned, `farewell`,
 * `thanked` (answering thanks), `dontKnow` asked what they have no word of, `pointTo` (sending the asker on to {who}, who has word of it), `notFollowing` (they did not understand),
 * `sawIt` and `toldBy` (how they know: {who} told them), `heard` (taking in news), `musing` (a thought of their own
 * between other things), `agree` (answering one), `talkOf` (bringing up one of their topics: {thing}), `askWhy` (asking
 * what draws someone to theirs), `askSource` (how do you know?). Barks, picked by rules from what they believe, feel and do: `rain`,
 * `morning`, `evening`, `lateOut` (abroad after dark), `working`, `resting`, `tired`, `afraid` (foes or a fight
 * near, as they believe), `relief` (it is over), `worried` (someone dear in trouble, as they believe), `cheerful`,
 * `sour` (angry or out of sorts), `downcast` (sad), `seeFriend` and `seeRival` (passing someone they like or not),
 * `strangerNear` (muttered as a stranger passes). Asked by a stranger: `pointWay` ({place} lies {way}, {far}), `pointNear`
 * ({place} is right there, {way}), `pointHere` (this is {place}), `noPlace` (no {place} here), `whoIAm` ({who} is their
 * name, {thing} what they are), `townIs` (this is {place}, a {thing}), `noWork` (no work they know of: ask {who} at {place}), `showWares` (asked to deal: look at what they have). Going out with the hero (plan 4c): `joinYes` and `joinNo` (asked to come
 * along), `parted` (told they may go their own way), `wonBeside` (a fight they stood in beside the hero is won) and
 * `freedBeside` (one held got free with them by), and leaving of their own accord: `leaveHurt` (a wound), `leaveHome`
 * (trouble at home), `leaveNight` (the day is done); `nursing` (to the hero, come to in their house after they found
 * them fallen and brought them in); `askHelp` (gone up to the hero to ask for help: {who} taken, {foe} by whom). Held by raiders (plan 5a): `heldPlea` (to the hero come to them: {foe} their takers), `notYet` (the takers still about), `freedThanks` (got out), `toldFreed` (told by the hero that {who}, taken from them, is free and on the way home); `repay` (thanking the hero who freed {who} of their house, with coin), `repayMe` (the one freed themselves, home again, with coin). What they make of a camp of {foe} for the hero, as they see them (said after telling where it is): `foesFew` (a few they could see off), `foesMany` (too many for one: take company), `foesDeadly` (keep away), and `goWith` ({who}, whom they know, might go along with the hero).
 */
export const SAY_WHEN = [
  'greet', 'greetStranger', 'wellGood', 'wellLow', 'askBack', 'farewell', 'thanked', 'dontKnow', 'notFollowing', 'sawIt', 'toldBy', 'heard', 'musing', 'agree', 'talkOf', 'askWhy', 'askSource',
  'rain', 'morning', 'evening', 'lateOut', 'working', 'resting', 'tired', 'afraid', 'relief', 'worried', 'cheerful', 'sour', 'downcast', 'seeFriend', 'seeRival', 'strangerNear', 'busy',
  'helpThanks', 'talkedOut', 'notTalkedOut',
  'joinYes', 'joinNo', 'parted', 'wonBeside', 'freedBeside', 'leaveHurt', 'leaveHome', 'leaveNight', 'nursing', 'askHelp', 'seesThem', 'sawThem', 'guessThem', 'pointTo',
  'pointWay', 'pointNear', 'pointHere', 'noPlace', 'whoIAm', 'townIs', 'noWork', 'showWares',
  'heldPlea', 'notYet', 'freedThanks', 'toldFreed', 'repay', 'repayMe',
  'foesFew', 'foesMany', 'foesDeadly', 'goWith',
] as const;
export type SayWhen = (typeof SAY_WHEN)[number];

/**
 * How a person talks (plan 3c, A7, A13). Lines are in character and in the world: never a word about levels, quests,
 * players, games or any other mechanic (test/talk/inWorld.test.ts reads every one). Slots: {them} whoever they speak to,
 * as they would name them ("Wenna", "stranger"); {who} whom the line is about; {place}; {foe} (a kind of foe, plural:
 * "goblins"); {thing}. One sentence or two, at most 90 characters a sentence.
 */
export interface VoiceDef {
  /** How high their voice sits, and how quickly they talk (bubbles stay longer for slow talkers). */
  readonly pitch: 'low' | 'middle' | 'high';
  readonly pace: 'slow' | 'even' | 'quick';
  /** A few words of direction for whoever writes their lines: 'clipped, never wastes a word', 'rambles, circles back'. */
  readonly manner: string;
  /** Two to four turns of phrase of their own ("Mind the tide.", "Well, now."): said between other things, never anyone else's. */
  readonly sayings: readonly string[];
  /** What they talk about given the chance (their trade first), as they would name it ("the forge"), and why it holds them. */
  readonly topics: readonly { readonly name: string; readonly why: readonly string[] }[];
  /** Their own lines by moment, used before their temperament's shared ones. Moments left out use the shared lines. */
  readonly says: Partial<Readonly<Record<SayWhen, readonly string[]>>>;
}

/** A temperament, read from a person's traits (src/people/cast.ts): what colours their manner. */
export type Temper = 'warm' | 'merry' | 'brash' | 'gruff' | 'shy' | 'calm' | 'fretful';

/** A way of life (plan 3c): what those who follow it are called and do, and the words of their trade. */
export interface TradeDef {
  /** How a stranger names one who follows it ("the weaver"); kin are named by it ("the weaver's girl"). */
  readonly title: string;
  /** Tags for what things offer them (`smith`) and how they dress (bodies' wardrobe): their trade's first. */
  readonly tags: readonly string[];
  /** Their kind of day (src/people/day.ts `DAYS`). */
  readonly day: string;
  /** Who works it at their side when the house has room (an apprentice, a hand): that one's title after the head's. */
  readonly helper?: string;
  /** Men or women only follow it (left out: either). */
  readonly sex?: 'man' | 'woman';
  /** How those who take it up lean in nature (0..1, 0.5 ordinary). */
  readonly lean?: { readonly openness?: number; readonly conscientiousness?: number; readonly extraversion?: number; readonly agreeableness?: number; readonly neuroticism?: number };
  /** What it gives them to talk about (one is theirs), its turns of phrase (a few drawn for each), its lines by moment. */
  readonly topics: readonly { readonly name: string; readonly why: readonly string[] }[];
  readonly sayings: readonly string[];
  readonly says: Partial<Readonly<Record<SayWhen, readonly string[]>>>;
  /** Where its work is done, as it is spoken of ("the loom", "the nets"): `[work]` in the cast's lines. */
  readonly at?: string;
  /** Whom it buys what from, by their trade's first tag ('miller'): a tie to the nearest of them, and words about it. */
  readonly buys?: readonly { readonly from: string; readonly goods: string }[];
}

/**
 * What one says of someone they are tied to (plan 3c, P8): why they talk of them, and lines by moment. Filled when the
 * person is made, from the tie itself: [Name] the other's name, [title] how they are known ("the cooper"), [kin] what
 * they are to the speaker ("daughter"), [goods] what passes between them, [work] the speaker's work, [he] [him] [his]
 * [himself] by the other's sex. A slot that opens a sentence is written capitalised ([Work], [He]). Only what the
 * world holds (who is whose, who deals with whom) and opinions: never a happening nobody saw.
 */
export interface TieWords {
  readonly why: readonly string[];
  readonly says?: Partial<Readonly<Record<SayWhen, readonly string[]>>>;
}

/** How a setting's ordinary people are made (plan 3c): to the hand-made people's standard, from what a settlement has. */
export interface CastDef {
  readonly names: { readonly man: readonly string[]; readonly woman: readonly string[] };
  readonly trades: Readonly<Record<string, TradeDef>>;
  /**
   * Under a person's name over their head, what they do, when it is something the hero has dealings with: those whose
   * first tag is one of `trades` and who follow it themselves (named by it, not as kin: "the smith", not "the smith's
   * girl"), and anyone who adventures (`adventurer`). Everyone else shows their name alone.
   */
  readonly overHead?: { readonly trades: readonly string[]; readonly adventurer: string };
  /** The trade kept in a building, by `kind:trade` or `kind` ('workshop:weaver', 'smithy'); none: no one lives there by it. */
  readonly buildings: Readonly<Record<string, string>>;
  /** What a plain home's household lives by, with weights, by the settlement: 'town', 'village', 'hamlet', and 'harbour' added by the sea. */
  readonly homes: Readonly<Record<string, readonly (readonly [string, number])[]>>;
  /** Sayings anyone may have (each once in a settlement), and oaths made of a form and what it swears by. */
  readonly sayings: readonly string[];
  readonly oaths: { readonly forms: readonly string[]; readonly by: readonly string[] };
  /** Manner: a tone by temperament, a habit of speech and a quirk, put together into the direction for their lines. */
  readonly manner: { readonly tone: Readonly<Record<Temper, readonly string[]>>; readonly habit: readonly string[]; readonly quirk: readonly string[] };
  /** A second thing to talk about, besides their trade, for anyone. */
  readonly topics: readonly { readonly name: string; readonly why: readonly string[] }[];
  /**
   * Lines about one's own work, by moment, `[work]` the trade's `at` (each person a few, none said by two in a
   * settlement while there are others left).
   */
  readonly work?: Partial<Readonly<Record<SayWhen, readonly string[]>>>;
  /** What one says of those one is tied to, by the tie: kin, kin married into another house, friend, rival, neighbour, supplier, customer, sweetheart. */
  readonly ties?: Readonly<Record<'kin' | 'kinAway' | 'friend' | 'rival' | 'neighbour' | 'supplier' | 'customer' | 'sweetheart', TieWords>>;
}

/** How a claim one can know is put into words: said (a clause, no full stop) and asked. Slots are its roles. */
export interface ClaimWords {
  readonly says: string;
  readonly asks: string;
  /** How it is said untrue (its polarity false: a lost thing back), where "it's not so that ..." would not do. */
  readonly not?: string;
}

/** How the setting's people talk (plan 3d; classic/talk.ts). */
export interface TalkDef {
  /** Shared lines by temperament (src/people/cast.ts `temperOf`), for every moment a person has no lines of their own for. */
  readonly lines: Readonly<Record<Temper, Partial<Readonly<Record<SayWhen, readonly string[]>>>>>;
  /** The bark rules (@futuremagic/barks) over the facts people/talk/facts.ts gathers; each names a moment. */
  readonly barks: readonly Rule<SayWhen>[];
  /** How each predicate people talk about is said and asked (people/schema.ts's). */
  readonly claims: Readonly<Record<string, ClaimWords>>;
  /** Words for what is not a person or a place: the hero to those who do not know them, weather, kinds of foe (plural). */
  readonly names: Readonly<Record<string, string>>;
  /**
   * What lines claim about their moment: a line whose words match is said only when its moment fits ("Morning" not
   * at eleven at night, "Come in out of the weather" only in the wet to someone out in it). people/talk/voice.ts.
   */
  readonly fits?: readonly LineFit[];
  /**
   * What a stranger asks the way to, by the words they type (a case-blind regular expression over whole words) and the
   * place it is ('inn', 'smithy', 'market', 'well', 'harbour', or a building's kind or `kind:trade`), with what they
   * want there, if anything: a room (the inn's keepers give one), mending (the smith), dealing (whoever keeps wares).
   */
  readonly seek?: readonly SeekWords[];
  /** How settlements are named (src/world/naming.ts): a first part and a last, those by the sea ending in their own. */
  readonly settlements?: { readonly starts: readonly string[]; readonly ends: readonly string[]; readonly bySea: readonly string[] };
}

/** Words for a place someone may ask the way to (`TalkDef.seek`). */
export interface SeekWords {
  readonly words: string;
  readonly place: string;
  readonly wants?: 'room' | 'mend' | 'trade' | 'food';
}

/** A claim a line makes about its moment, by its words (a case-blind regular expression), and when that holds. */
export interface LineFit {
  readonly words: string;
  /** The hours of the day it holds in, from and to (to the next day when to < from). */
  readonly hours?: readonly [number, number];
  /** Raining where the speaker is (indoors or out). */
  readonly wet?: boolean;
  /** The speaker out of doors. */
  readonly outdoors?: boolean;
  /** The one spoken to out of doors (unknown when spoken to nobody: it holds). */
  readonly toOutdoors?: boolean;
  /** The speaker in the inn ("Your usual?" there; "Off to the inn" anywhere else). */
  readonly inn?: boolean;
}

/** A line's moment as LineFit reads it. */
export interface Moment {
  readonly hour: number;
  readonly wet: boolean;
  readonly outdoors: boolean;
  readonly toOutdoors?: boolean;
  readonly inn: boolean;
}

/** How a kind is drawn: a fitting of the building's interior (`InteriorFixtureKind`) or out of doors (`FixtureKind`). */
export type Drawn = { readonly inside: string } | { readonly outside: string };

export interface HomeKind {
  readonly kind: KindSpec;
  /** How it is drawn; abstract kinds have none. */
  readonly drawn?: Drawn;
}

/** The kinds, and what each kind of building is furnished with beyond its plan's own fittings. */
export interface HomesDef {
  readonly kinds: readonly HomeKind[];
  /** The plan's fittings, by their plan kind (inside: the interior's; outside: the fixtures out of doors): the kind each is. */
  readonly fittings: {
    readonly inside: Readonly<Record<string, string>>;
    readonly outside: Readonly<Record<string, string>>;
    /**
     * A shut house's fixtures out of doors (P5: the weaver's bench before the door, the nets on the quay, the washing
     * line, the hens): the kind each is, so its household is seen at work there. Missing: none are things.
     */
    readonly yard?: Readonly<Record<string, string>>;
  };
  readonly furnish: Partial<Record<BuildingKind, readonly DressItem[]>>;
}

/** How a kind of wares lies out on a stall's counter (render/things/WaresView.ts draws each). */
export const WARE_LOOKS = ['loaves', 'produce', 'fish', 'cloth', 'shoes', 'pots', 'herbs', 'goods'] as const;
export type WareLook = (typeof WARE_LOOKS)[number];

/**
 * A kind of wares sold at a market stall: whose household keeps such a stall (by their trade), what is sold there each
 * day and what its keeper will buy, how it lies out and what its keeper calls to those passing. All in the world's own
 * words: a keeper sells bread, never "items".
 */
export interface WareDef {
  readonly id: string;
  /** What people call the stall ("the bread stall"). */
  readonly noun: string;
  /** The trades (a person's tags) whose household keeps such a stall, the likeliest first. */
  readonly trades: readonly string[];
  /** Kept by some other household where none of `trades` lives (the trader's: every market has one, for what is brought). */
  readonly anyone?: boolean;
  /** The kind of stall it is laid out on (a fish stall on the quay); default a market stall. */
  readonly on?: 'stall' | 'fishstall';
  /** What is sold, and how many of each are set out each morning. */
  readonly sells: readonly { readonly item: string; readonly count: number }[];
  /** What the keeper buys from those who bring it: whole kinds of things, and single things by id. None: buys nothing. */
  readonly buys?: { readonly kinds?: readonly ItemDef['kind'][]; readonly items?: readonly string[] };
  /** The copper the keeper has to buy with each day. */
  readonly purse: number;
  readonly look: WareLook;
  /** What the keeper calls out to those passing. */
  readonly cries: readonly string[];
}

/** The words of a deal at a stall: `{item}`, `{price}` (as people say coins), `{noun}`. */
export interface DealWords {
  /** The hero asks to see what is sold (a talk topic). */
  readonly ask: string;
  readonly open: readonly string[];
  readonly bought: readonly string[];
  readonly sold: readonly string[];
  readonly tooDear: readonly string[];
  readonly notWanted: readonly string[];
  readonly purseEmpty: readonly string[];
  readonly soldOut: readonly string[];
  readonly farewell: readonly string[];
}

/** The market (the town's stalls): the kinds of wares, the share of its worth a keeper pays, the words of a deal. */
export interface MarketDef {
  /** The kinds of wares; a town's first stall goes to the first that anyone may keep (its trader, who buys what is brought). */
  readonly wares: readonly WareDef[];
  /** The share of a thing's worth a keeper pays for it, at the price it is sold at. */
  readonly buyShare: number;
  /** How much a smooth tongue (speech 100) takes off what one pays and adds to what one is paid. */
  readonly speechShare: number;
  readonly words: DealWords;
}

/** How big a camp is (Z5: about six in ten small, three in ten middle, one in ten big). */
export type CampSize = 'small' | 'middle' | 'big';

/**
 * A landmark a camp is built round (Z4): a structure kind of the setting's `structures` once it is in play, else one of the pieces the
 * land already draws (world/sites.ts): broken walls of the old realm, a ring of standing stones, a field of barrows, a cairn, tents round a fire.
 */
export type CampPiece = 'ruin' | 'stones' | 'barrows' | 'cairn' | 'tents' | 'none';

/** A post in a camp (Z2): who can stand there, how many, how far out from the middle, and whether it is the leader's. */
export interface CampPostDef {
  /** Creature ids it can hold (one is picked by the seed for each body). */
  readonly creatures: readonly string[];
  /** How many stand there. */
  readonly count: readonly [number, number];
  /** Where it lies, as a share of the camp's radius from its middle (0: the middle, 1: the edge). */
  readonly out: readonly [number, number];
  /** The leader's post: one level above the camp, and where a named one may stand instead (Z2). */
  readonly leader?: boolean;
  /** A patrol (Z2): a foe that walks a fixed round about the camp instead of standing at a post. */
  readonly patrol?: boolean;
}

/** A rare named foe (Z2, open question 7): stands at a leader's post in place of the usual one, two levels higher, with better loot. */
export interface CampNamedDef {
  /** The creature it is. */
  readonly creature: string;
  /** Names to pick from (seeded). */
  readonly names: readonly string[];
  /** Its treasure table (items), better than its kind's. */
  readonly loot: string;
}

/**
 * A kind of camp (D69, Z2, rule 10): who lives there, how they stand and what they are built round. The layout places camps,
 * each a camp site with its posts fixed; the save keeps only who is dead and when each comes back.
 */
export interface CampDef {
  readonly id: string;
  /** As people would say it ("a goblin warren"). */
  readonly name: string;
  readonly size: CampSize;
  /** The footprint's radius (m): its posts lie inside it, and nothing else is placed within it. */
  readonly r: number;
  /** wood: under trees; open: meadows and heath; any: either. */
  readonly habitat: 'wood' | 'open' | 'any';
  /** Its posts, the leader's first. */
  readonly posts: readonly CampPostDef[];
  /** What it can be built round (Z4 kinds by id, falling back to `pieces` while a kind is not in play), weighted. */
  readonly landmarks?: Readonly<Record<string, number>>;
  /** The pieces it falls back to, weighted (none: a hunting ground with no landmark of its own). */
  readonly pieces: Readonly<Partial<Record<CampPiece, number>>>;
  /** The structure's holders (Z4: what they add to it), by the setting's `structures.holders`. */
  readonly holder?: string;
  /** Rare named ones (Z2) for its leader's post. */
  readonly named?: readonly CampNamedDef[];
  /** How a respawned one comes back (rule 11): `rise` out of the ground (the dead), `walk` in from the camp's edge (the living). */
  readonly arrive: 'rise' | 'walk';
}

/** A zone's theme (Z3): its name's words and which camps it is mostly made of. */
export interface ZoneThemeDef {
  readonly id: string;
  /** Words for its name (`{land}`: a word for the land, from `lands`): "the Goblin {land}". */
  readonly names: readonly string[];
  /** Camp ids and how often each is picked in this theme. */
  readonly camps: Readonly<Record<string, number>>;
  /** How often the theme is picked. */
  readonly weight: number;
}

/**
 * The camps of the land and the zones they are laid out in (D69, Z2, Z3, Z5): what kinds of camp there are, the themes of zones, their level
 * bands, how densely camps stand and how often they come back.
 */
export interface CampsDef {
  readonly camps: readonly CampDef[];
  readonly themes: readonly ZoneThemeDef[];
  /** Words for a zone's land by its biome (`{land}`), and one for any other. */
  readonly lands: Readonly<Record<string, readonly string[]>> & { readonly other: readonly string[] };
  /** A zone's square: a region level (D16: 250 m × 2^level; 3 is 2 km). */
  readonly zoneLevel: number;
  /** The start zone's lowest level, how much higher each ring of zones out from it starts, how wide a band is, and the highest level of any band. */
  readonly band: { readonly first: number; readonly step: number; readonly width: number; readonly top: number };
  /** Camps a zone holds, and the share of small, middle and big ones (at least one big). */
  readonly density: { readonly count: readonly [number, number]; readonly small: number; readonly middle: number; readonly big: number };
  /** Metres between two camps' edges, at least (Z5: 60 to 150). */
  readonly apart: number;
  /** A camp's edge keeps this far from a road beyond the widest aggro (m: Z5 roads are safe lanes), and this far from a town's edge. */
  readonly road: number;
  readonly town: number;
  /** Seconds before a spawn point comes back (open question 1: 6 real minutes out, 18 below, 30 to 60 for a named one), and its spread (share). */
  readonly respawn: { readonly out: number; readonly below: number; readonly named: readonly [number, number]; readonly spread: number };
  /** The chance a leader's post holds its named one when it comes back. */
  readonly namedChance: number;
}

/** A camp kind of the setting by its id. */
export const campDefOf = (c: CampsDef | undefined, id: string): CampDef | undefined => c?.camps.find((k) => k.id === id);

/** An sRGB colour, 0..255 a channel (a tint multiplying a texture). */
export type Rgb = readonly [number, number, number];

/** The surfaces a structure's builder lays (the building shader's layers, world/dungeon/meshKit.ts). */
export type StructureStone = 'ashlar' | 'rubble' | 'brick' | 'flagstone';
export type StructureRoof = 'slate' | 'tile' | 'shingle' | 'thatch';
export type StructureArch = 'round' | 'pointed' | 'segmental' | 'flat';
export type StructureTower = 'square' | 'round' | 'octagon';
/** What a builder dresses its work with: string courses, buttresses, pilasters, machicolations (corbelled galleries), statues (figures on pedestals), timber hoardings. */
export type StructureOrnament = 'courses' | 'buttresses' | 'pilasters' | 'machicolations' | 'statues' | 'hoardings';

/**
 * A hand that builds (Z4: "who built it": the old realm, dwarves, men of the valley): its stone and colours, its
 * proportions, the arches, towers and ornament it uses. Two works of one hand share a look; two hands never do.
 */
export interface StructureBuilderDef {
  readonly id: string;
  readonly name: string;
  readonly stone: StructureStone;
  readonly tint: Rgb;
  /** The dressed stone of its quoins, arches and courses. */
  readonly trim: Rgb;
  /** The road or floor it lays. */
  readonly floor: StructureStone;
  readonly roof: StructureRoof;
  readonly roofTint: Rgb;
  readonly timber: Rgb;
  readonly arches: readonly StructureArch[];
  readonly towers: readonly StructureTower[];
  readonly ornament: readonly StructureOrnament[];
  /** How tall it builds against how wide (1 plain; 1.3 slender and high; 0.75 squat). */
  readonly tall: number;
  /** How thick its walls and piers, against the plain (1.4 massive). */
  readonly thick: number;
  /** Merlons, as wide as the gaps (1) or broad blocks (2). */
  readonly merlon: number;
}

/** What those who hold a structure now add to it (Z4: goblin hides and spikes, bandit palisades and lookouts, the dead's grave goods). */
export type StructureAddition = 'hides' | 'spikes' | 'skulls' | 'palisade' | 'barricade' | 'lookout' | 'tents' | 'banners' | 'graves' | 'bones' | 'coffins' | 'cages' | 'cart' | 'totem' | 'ropes';
export interface StructureHolderDef {
  readonly id: string;
  readonly name: string;
  /** What they add, the first ones always, the rest by the seed. */
  readonly always: readonly StructureAddition[];
  readonly adds: readonly StructureAddition[];
  /** Their cloth, hides and banners. */
  readonly cloth: readonly Rgb[];
}

/** A kind of structure (Z4): its grammar is the generator's (world/structures), its hands and holders are the setting's. */
export interface StructureKindDef {
  readonly id: string;
  readonly name: string;
  /** Builders it can be the work of, weighted. */
  readonly builders: Readonly<Record<string, number>>;
  /** Who can hold it now, weighted. */
  readonly holders: Readonly<Record<string, number>>;
  /** It stands in play (Z4: once Arnd has seen its gallery and it fits the real land): camps are built round it; until then they fall back to their pieces. */
  readonly play?: boolean;
}

export interface StructuresDef {
  readonly builders: readonly StructureBuilderDef[];
  readonly holders: readonly StructureHolderDef[];
  readonly kinds: readonly StructureKindDef[];
}

/** The picture's colour key: grade keys at sun heights, sorted by `at` (warm dusk, blue night, ...). */
export interface LookDef {
  readonly grade: readonly GradeKey[];
}

/** Authoring errors, one line each (empty: the module is valid). */
/** The setting's ability of this id, if there is one. */
export function abilityOf(m: Pick<SettingModule, 'abilities'>, id: string | undefined): AbilityDef | undefined {
  return id === undefined ? undefined : m.abilities.find((a) => a.id === id);
}

/** A school of magic of the setting by id (undefined: none such). */
export function schoolOf(m: Pick<SettingModule, 'schools'>, id: string | undefined): SchoolDef | undefined {
  return id === undefined ? undefined : m.schools.find((s) => s.id === id);
}

export function validateSetting(m: SettingModule): string[] {
  const out: string[] = [];
  const where = `setting "${m.id}"`;
  if (m.contractVersion !== CONTRACT_VERSION) out.push(`${where}: contract version ${m.contractVersion}, engine speaks ${CONTRACT_VERSION}`);
  if (!/^[a-z][a-z0-9-]*$/.test(m.id)) out.push(`${where}: id must be a lowercase slug`);
  if (!Number.isInteger(m.version) || m.version < 1) out.push(`${where}: version must be a positive integer`);
  const w = m.world;
  const positive: (keyof WorldShape)[] = ['continentSpacing', 'seaDepth', 'mountainHeight', 'rangeSpacing'];
  for (const k of positive) if (!((w[k] as number) > 0)) out.push(`${where}: world.${k} must be > 0`);
  for (const k of ['landFraction', 'drama'] as const) if (!(w[k] >= 0 && w[k] <= 1)) out.push(`${where}: world.${k} must be in 0..1`);
  if (!w.biomes.length) out.push(`${where}: world.biomes is empty`);
  const ids = new Set<string>();
  for (const b of w.biomes) {
    if (ids.has(b.id)) out.push(`${where}: biome "${b.id}" defined twice`);
    ids.add(b.id);
    if (!SURFACES.includes(b.surface)) out.push(`${where}: biome "${b.id}" surface "${b.surface}" is unknown`);
    if (b.flora) {
      const f = b.flora;
      if (!(f.trees >= 0 && f.trees <= 600) || !(f.shrubs >= 0 && f.shrubs <= 600)) out.push(`${where}: biome "${b.id}" flora densities must be 0..600 per hectare`);
      if (!(f.cover >= -1 && f.cover <= 1)) out.push(`${where}: biome "${b.id}" flora cover must be -1..1`);
      for (const k of Object.keys(f.mix)) if (!TREES.includes(k as TreeName)) out.push(`${where}: biome "${b.id}" tree "${k}" is unknown`);
      if (f.trees > 0 && !Object.values(f.mix).some((w) => (w ?? 0) > 0)) out.push(`${where}: biome "${b.id}" has trees but no species`);
    }
    if (b.grass) {
      const g = b.grass;
      if (!(g.cover >= 0 && g.cover <= 1) || !(g.dry >= 0 && g.dry <= 1)) out.push(`${where}: biome "${b.id}" grass cover and dry must be 0..1`);
      if (!(g.height >= 0.05 && g.height <= 1.5)) out.push(`${where}: biome "${b.id}" grass height must be 0.05..1.5 m`);
    }
    if (!(b.temperature[0] <= b.temperature[1])) out.push(`${where}: biome "${b.id}" temperature range is reversed`);
    if (!(b.moisture[0] >= 0 && b.moisture[1] <= 1 && b.moisture[0] <= b.moisture[1])) out.push(`${where}: biome "${b.id}" moisture range must lie in 0..1`);
  }
  const wx = w.weather;
  for (const k of ['frontSize', 'frontSpeed', 'change', 'drying'] as const) if (!(wx[k] > 0)) out.push(`${where}: world.weather.${k} must be > 0`);
  for (const k of ['rainfall', 'storms', 'mist', 'windiness'] as const) if (!(wx[k] >= 0 && wx[k] <= 1)) out.push(`${where}: world.weather.${k} must be in 0..1`);
  for (const id of m.start.biomes) if (!ids.has(id)) out.push(`${where}: start biome "${id}" is not defined`);
  if (!(m.start.elevation[0] >= 0 && m.start.elevation[0] < m.start.elevation[1])) out.push(`${where}: start.elevation must be a rising range above the sea`);
  if (!(m.start.maxSlope > 0)) out.push(`${where}: start.maxSlope must be > 0`);
  if (!(m.start.vista >= 0)) out.push(`${where}: start.vista must be >= 0`);
  for (const [kind, c] of Object.entries(m.dungeons) as [string, CellarLore | undefined][]) {
    if (!c) continue;
    const f = c.form, sp = f.space;
    // A kind stands under a house (its hatch) or out on the land at a distance (a shell of its own).
    if ((f.stands === 'house') !== (f.shell === 'hatch') || (f.stands !== 'house' && !(f.ring && f.ring[0] > 0 && f.ring[1] >= f.ring[0]))) out.push(`${where}: ${kind} form needs a hatch under a house, or a ring and a shell out on the land`);
    if (!(sp.radius > 2 && sp.maxRooms >= 3 && sp.depth[1] <= sp.depth[0] && sp.inset >= 0) || !DUNGEON_PROPS.includes(sp.way)) out.push(`${where}: ${kind} space needs a radius, rooms, depths (older not above) and a known way out`);
    for (const k of f.pieces ?? []) if (!m.dungeons[k]) out.push(`${where}: ${kind} borrows set pieces of unknown kind "${k}"`);
    const uses = new Set(c.uses.map((u) => u.id));
    for (const u of c.uses) for (const p of u.props) if (!DUNGEON_PROPS.includes(p)) out.push(`${where}: ${kind} use "${u.id}" prop "${p}" is unknown`);
    // The engine's own rooms (the safe spot, a dug burrow) must exist in every kind.
    for (const u of ['refuge', 'burrow']) if (!uses.has(u)) out.push(`${where}: dungeons.${kind} needs the room use "${u}"`);
    for (const [k, list] of [['builders', c.builders], ['older', c.older], ['troubles', c.troubles], ['dwellers', c.dwellers]] as const) {
      if (!list.length) out.push(`${where}: dungeons.${kind}.${k} is empty`);
      for (const h of list as readonly HistoryDef[]) {
        for (const u of h.uses) if (!uses.has(u)) out.push(`${where}: ${kind} ${k} "${h.id}" uses unknown room use "${u}"`);
        for (const p of h.traces ?? []) if (!DUNGEON_PROPS.includes(p)) out.push(`${where}: ${kind} ${k} "${h.id}" trace "${p}" is unknown`);
      }
    }
    for (const d of c.dwellers) {
      if (!uses.has(d.lair)) out.push(`${where}: ${kind} dweller "${d.id}" lair "${d.lair}" is unknown`);
      if (!d.signs.length) out.push(`${where}: ${kind} dweller "${d.id}" has no signs to hint with`);
    }
    const e = c.empty;
    if (e && (!(e.share > 0 && e.share < 1) || !uses.has(e.def.lair) || !e.def.signs.length || e.def.uses.some((u) => !uses.has(u)))) out.push(`${where}: ${kind} empty needs a share between 0 and 1, a known room at its end, signs and known room uses`);
  }
  const h = m.hero;
  if (!h.themes.length) out.push(`${where}: hero.themes is empty`);
  if (!h.races.length) out.push(`${where}: hero.races is empty`);
  if (!h.outfits.length) out.push(`${where}: hero.outfits is empty`);
  if (!m.backgrounds.length) out.push(`${where}: backgrounds is empty`);
  m.look?.grade.forEach((k, i, all) => {
    if (i > 0 && !(k.at > all[i - 1]!.at)) out.push(`${where}: look.grade keys must rise in sun height (key ${i})`);
    if (!(k.at >= -1 && k.at <= 1) || !(k.saturation > 0) || !k.slope.every((v) => v > 0)) out.push(`${where}: look.grade key ${i} needs at in -1..1, saturation and slope > 0`);
  });
  out.push(...validateFight(m, where));
  out.push(...validatePeoples(m, where));
  out.push(...validateFactions(m, where));
  out.push(...validateAggro(m.aggro, where));
  if (m.camps) out.push(...validateCamps(m, m.camps, where));
  if (m.caves) out.push(...validateCaves(m.caves, m.world.kinds?.map((k) => k.id) ?? [], where));
  return out;
}

/** Formed caves (D63): the rocks their kinds name exist, the ranges run the right way, the chances add up, no way squeezes. */
export function validateCaves(c: CavesDef, kinds: readonly string[], where: string): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const range = (r: readonly [number, number], what: string, lo = 0) => { if (!(r[0] >= lo && r[0] <= r[1])) out.push(`${where}: caves ${what} must run from least to most, from ${lo} up`); };
  for (const r of c.rocks) {
    if (ids.has(r.id)) out.push(`${where}: cave rock "${r.id}" defined twice`);
    ids.add(r.id);
    const w = `cave rock "${r.id}"`;
    range(r.bedding.thickness, `${w} bed thickness`, 0.2); range(r.bedding.dip, `${w} dip`); range(r.joints.spacing, `${w} joint spacing`, 2);
    range(r.joints.between, `${w} joint angle`); range(r.faults.count, `${w} faults`); range(r.water.sinks, `${w} sinks`, 1); range(r.water.springs, `${w} springs`, 1);
    range(r.water.stages, `${w} stages`, 1); range(r.water.drop, `${w} drop`, 1);
    if (!(r.bedding.soluble > 0 && r.bedding.soluble <= 1) || !r.bedding.colors.length) out.push(`${where}: ${w} needs a soluble share in 0..1 and bed colours`);
      if (!(r.resistance.size >= 4 && r.resistance.contrast >= 0 && r.resistance.contrast <= 6)) out.push(`${where}: ${w} resistance needs a patch size of 4 m or more and a contrast of 0 to 6`);
    if (!(r.former.rounds >= 1 && r.former.samples >= 1 && r.former.feedback > 0 && r.former.growth > 0 && r.former.reuse >= 0 && r.former.reuse <= 1 && r.former.keep > 0 && r.former.keep < 1)) out.push(`${where}: ${w} former needs rounds, samples, feedback, growth > 0 and keep in 0..1`);
    if (r.lava) {
      const l = r.lava;
      range(l.halfWidth, `${w} lava tube half width`, 1.2); range(l.halfHeight, `${w} lava tube half height`, 1.5); range(l.gradient, `${w} lava gradient`); range(l.length, `${w} lava length`, 0.1); range(l.branches, `${w} lava branches`); range(l.branchLength, `${w} lava branch length`, 8);
      if (!(l.roof >= 2 && l.wander >= 0 && l.wander <= 1 && l.skylights.most >= 0 && l.skylights.apart > 0 && l.skylights.thin > 0)) out.push(`${where}: ${w} lava needs a roof of 2 m or more, a wander in 0..1 and skylights`);
      if (!(l.ledges.lip >= 0 && l.ledges.lip <= 0.8 && l.ledges.levels >= 0 && l.ledges.first >= 0.5 && l.ledges.rise >= 0.6)) out.push(`${where}: ${w} lava ledges need a lip of 0 to 0.8 m, levels, a first rise of 0.5 m or more and a rise of 0.6 m or more`);
    }
    if (r.mine) {
      const m = r.mine;
      range(m.halfWidth, `${w} mine drift half width`, 1.1); range(m.halfHeight, `${w} mine drift half height`, 1.45); range(m.levels, `${w} mine levels`, 1); range(m.crosscuts, `${w} mine crosscuts`); range(m.crosscutLength, `${w} mine crosscut length`, 6); range(m.stopeLength, `${w} mine stope length`, 3);
      if (!(m.square >= 0 && m.square <= 1 && m.gap >= 6 && m.adit >= 10 && m.roof >= 2 && m.stopes >= 0 && m.incline > 0 && m.incline <= 0.5)) out.push(`${where}: ${w} mine needs a square in 0..1, a level gap of 6 m or more, an adit of 10 m or more, a roof of 2 m or more and an incline in 0..0.5`);
    }
    if (r.mine) {
      const fi = r.mine.fittings;
      if (!(fi.posts >= 2 && fi.post > 0.05 && fi.post < 0.5 && fi.beam > 0.05 && fi.beam < 0.5 && fi.timbered >= 0 && fi.timbered <= 1 && fi.gauge >= 0.5 && fi.gauge < 1.6 && fi.rail > 0.02 && fi.sleeper >= 0.6 && fi.carts >= 0)) out.push(`${where}: ${w} mine fittings are malformed (posts every 2 m or more, a gauge of 0.5 to 1.6 m)`);
    }
    if (!(r.collapse.junction >= 0 && r.collapse.junction <= 1 && r.collapse.span > 0 && r.collapse.most >= 0)) out.push(`${where}: ${w} collapse is malformed`);
  }
  for (const g of c.geology) {
    if (g.kind !== '*' && !kinds.includes(g.kind)) out.push(`${where}: cave geology names land kind "${g.kind}" the world has not`);
    for (const id of Object.keys(g.rocks)) if (!ids.has(id)) out.push(`${where}: cave geology of "${g.kind}" names rock "${id}" the setting has not`);
  }
  if (!c.sizes.length || c.sizes.some((s) => !(s.across >= 40 && s.deep >= 20 && s.weight > 0 && s.scale > 0 && s.step >= 1.5 && s.step <= s.across / 8 && s.field >= 0.25 && s.field <= 1.5))) out.push(`${where}: cave sizes need across >= 40, deep >= 20, weight and scale > 0 and a lattice step of 1.5 m up to an eighth of the block and a field step of 0.25 to 1.5 m`);
  const sh = c.shares;
  if (Math.abs(sh.pure + sh.two + sh.three - 1) > 1e-6) out.push(`${where}: cave shares pure, two and three must add up to 1`);
  const wy = c.way;
  if (!(wy.minWidth >= 1.6 && wy.minHeight >= 2.4 && wy.maxRadius > wy.minWidth && wy.maxCut > 0)) out.push(`${where}: cave ways must fit the standing hero (width >= 1.6 m, height >= 2.4 m)`);
  if (!(wy.stand >= 1.6 && wy.stand < wy.minHeight && wy.radius > 0.2 && wy.radius * 2 < wy.minWidth && wy.step > 0.2 && wy.climb > wy.step && wy.drop >= wy.climb && wy.ramp.above >= wy.step && wy.ramp.slope > 0.2 && wy.ramp.slope <= wy.ramp.steep && wy.ramp.steep <= 1.2 && wy.ramp.half >= wy.radius && wy.lock.widest >= wy.minWidth && wy.lock.tall >= wy.stand && wy.lock.apart > 0 && wy.lock.fromEntry >= 0)) out.push(`${where}: the reader's hero must fit the ways (stand < minHeight, 2 x radius < minWidth, step < climb <= drop)`);
  if (!(c.walls.rough >= 0 && c.walls.rough <= 1.2)) out.push(`${where}: cave wall roughness must be 0 to 1.2 m (more could close a way)`);
  const d = c.dress, span = (r: readonly [number, number], what: string) => { if (!(r[0] >= 0 && r[1] >= r[0])) out.push(`${where}: cave ${what} must be a range, least first`); };
  span(d.floor.silt, 'silt depth'); span(d.rocks.perHall, 'rocks per hall'); span(d.rocks.size, 'rock size'); span(d.water.width, 'stream width'); span(d.formations.length, 'stalactite length'); span(d.stones.size, 'stone size'); span(d.crystals.count, 'crystal count'); span(d.crystals.len, 'crystal length');
  if (!(d.stones.per100 >= 0 && d.stones.most >= 0 && d.stones.heaps >= 0 && d.stones.heaps <= 1 && d.crystals.per100 >= 0 && d.crystals.oreTries >= 0)) out.push(`${where}: cave stones and crystals need counts, and heaps a share`);
  if (!(d.floor.relief >= 0 && d.floor.relief <= 1)) out.push(`${where}: cave floor relief must be 0 to 1 m`);
  span(d.lava.length, 'lava drip length'); span(d.lava.cluster, 'lava drip cluster');
  if (!(d.lava.drips >= 0 && d.lava.most >= 0)) out.push(`${where}: cave lava drips need counts`);
  if (!(d.drips.chance >= 0 && d.drips.chance <= 1 && d.drips.live >= 0 && d.drips.live <= 1 && d.drips.spacing > 0.3 && d.drips.scatter >= 0)) out.push(`${where}: cave drips need chances 0 to 1 and a crack spacing over 0.3 m`);
  if (!(d.formations.most > 0 && d.formations.column > 0 && d.water.bed >= 0 && d.water.poolDepth >= 0 && d.water.cutMost > 0)) out.push(`${where}: cave formations and water need positive sizes`);
  range(c.ore.bodies, 'ore bodies');
  return out;
}

/** Factions (D65): every creature has a known one, the matrix names known factions and says each pair once. */
/** Aggro (D69): the radius stays within its bounds, a link, a leash and a chase time, and the con colours step outwards. */
export function validateAggro(a: AggroDef, where: string): string[] {
  const out: string[] = [];
  if (!(a.min > 0 && a.min <= a.even && a.even <= a.max)) out.push(`${where}: aggro needs 0 < min <= even <= max`);
  if (!(a.up >= 0 && a.down >= 0 && a.grey >= 1)) out.push(`${where}: aggro needs up and down of 0 or more and grey of 1 or more`);
  if (!(a.link > 0 && a.leash > a.max && a.chase > 0)) out.push(`${where}: aggro needs a link, a leash longer than the widest radius, and a chase time`);
  if (!(a.con.blue >= 1 && a.con.green > a.con.blue && a.grey > a.con.green && a.con.red >= 2)) out.push(`${where}: aggro con needs 1 <= blue < green < grey and red of 2 or more`);
  return out;
}

/** Camps and zones (D69, Z2, Z3): every post names creatures the setting has, every theme names camps it has, the numbers run the right way. */
export function validateCamps(m: Pick<SettingModule, 'creatures' | 'structures'>, c: CampsDef, where: string): string[] {
  const out: string[] = [];
  const creatures = new Set(m.creatures.map((d) => d.id)), camps = new Set(c.camps.map((d) => d.id));
  for (const d of c.camps) {
    if (!d.posts.length) out.push(`${where}: camp ${d.id} has no posts`);
    if (!(d.r > 0)) out.push(`${where}: camp ${d.id} needs a radius`);
    for (const p of d.posts) {
      for (const k of p.creatures) if (!creatures.has(k)) out.push(`${where}: camp ${d.id} names a creature "${k}" the setting does not have`);
      if (!(p.count[0] >= 1 && p.count[1] >= p.count[0])) out.push(`${where}: camp ${d.id} has a post with a bad count`);
      if (!(p.out[0] >= 0 && p.out[1] >= p.out[0] && p.out[1] <= 1.2)) out.push(`${where}: camp ${d.id} has a post outside its ground`);
    }
    for (const n of d.named ?? []) if (!creatures.has(n.creature) || !n.names.length) out.push(`${where}: camp ${d.id} has a named one with no creature or no names`);
    for (const k of Object.keys(d.landmarks ?? {})) if (!m.structures?.kinds.some((s) => s.id === k)) out.push(`${where}: camp ${d.id} names a structure kind "${k}" the setting does not have`);
    if (d.holder && !m.structures?.holders.some((h) => h.id === d.holder)) out.push(`${where}: camp ${d.id} names a holder "${d.holder}" the setting does not have`);
  }
  for (const t of c.themes) {
    if (!t.names.length) out.push(`${where}: zone theme ${t.id} has no names`);
    for (const k of Object.keys(t.camps)) if (!camps.has(k)) out.push(`${where}: zone theme ${t.id} names a camp "${k}" the setting does not have`);
    for (const z of ['small', 'big'] as const) if (!Object.keys(t.camps).some((k) => c.camps.find((d) => d.id === k)?.size === z)) out.push(`${where}: zone theme ${t.id} has no ${z} camp`);
  }
  const b = c.band, n = c.density;
  if (!(b.first >= 1 && b.step >= 1 && b.width >= b.step && b.top >= b.first + b.width - 1)) out.push(`${where}: camps.band needs first >= 1, step >= 1, a width of at least the step, and a top above the first band`);
  if (!(b.step <= 3)) out.push(`${where}: camps.band.step must be 3 or less (Z3: neighbouring zones differ by at most three levels)`);
  if (!(n.count[0] >= 1 && n.count[1] >= n.count[0] && Math.abs(n.small + n.middle + n.big - 1) < 1e-6)) out.push(`${where}: camps.density needs a count and shares adding up to 1`);
  if (!(c.apart > 0 && c.road >= 0 && c.town >= 0 && c.respawn.out > 0 && c.respawn.below >= c.respawn.out && c.respawn.named[1] >= c.respawn.named[0] && c.respawn.spread >= 0 && c.respawn.spread < 1)) out.push(`${where}: camps need spacing and respawn times that run the right way`);
  return out;
}

export function validateFactions(m: SettingModule, where: string): string[] {
  const out: string[] = [], f = m.factions;
  const ids = new Set([...m.peoples.map((p) => p.id), ...f.others.map((o) => o.id)]);
  if (ids.size !== m.peoples.length + f.others.length) out.push(`${where}: a faction is defined twice`);
  for (const o of f.others) if (!(Math.abs(o.regard) <= 100)) out.push(`${where}: faction "${o.id}" regard must be in −100..100`);
  for (const c of m.creatures) if (!ids.has(c.faction)) out.push(`${where}: creature "${c.id}" belongs to unknown faction "${c.faction}"`);
  const seen = new Set<string>();
  for (const [a, b, is] of f.matrix) {
    if (!ids.has(a) || !ids.has(b)) out.push(`${where}: hostility ${a}–${b} names an unknown faction`);
    else if (a === b) out.push(`${where}: hostility ${a}–${a}: a faction is its own ally`);
    if (!HOSTILITIES.includes(is) || is === 'neutral') out.push(`${where}: hostility ${a}–${b} is "${is}": say only ally, wary or hostile`);
    const key = [a, b].sort().join('|');
    if (seen.has(key)) out.push(`${where}: hostility ${a}–${b} is given twice`);
    seen.add(key);
  }
  if (!(f.kill.own < 0 && f.kill.foes > 0 && f.kill.upTo > 0)) out.push(`${where}: factions.kill needs own below 0, foes and upTo above 0`);
  for (const [id, lines] of Object.entries(f.cries)) {
    if (!ids.has(id)) out.push(`${where}: cries for unknown faction "${id}"`);
    for (const l of lines ?? []) if (l.length > 60) out.push(`${where}: cry "${l.slice(0, 20)}…" is over 60 characters (a bubble is short)`);
  }
  return out;
}

function validatePeoples(m: SettingModule, where: string): string[] {
  const out: string[] = [];
  const ids = new Set(m.peoples.map((p) => p.id));
  if (ids.size !== m.peoples.length) out.push(`${where}: a people is defined twice`);
  for (const p of m.peoples) {
    if (!(Math.abs(p.regard) <= 100 && Math.abs(p.kin) <= 100)) out.push(`${where}: people "${p.id}" regard and kin must be in −100..100`);
    if (!p.refuse.length || !p.curt.length) out.push(`${where}: people "${p.id}" needs refuse and curt lines`);
    const h = p.hold;
    if (!h) continue;
    if (!m.creatures.some((c) => c.id === h.guard)) out.push(`${where}: hold "${h.name}" guard "${h.guard}" is unknown`);
    if (!(h.guards >= 1) || !(h.ring[0] > 0 && h.ring[0] < h.ring[1])) out.push(`${where}: hold "${h.name}" needs guards and a rising ring`);
    if (!h.warn.length || !h.last.length || !h.hail.length) out.push(`${where}: hold "${h.name}" needs warn, last and hail lines`);
    if (!h.told.includes('{hold}')) out.push(`${where}: hold "${h.name}" told must name {hold}`);
  }
  const g = m.growth;
  if (!(g.xp.length >= 2 && g.xp[0] === 0 && g.xp.every((x, i) => i === 0 || x > g.xp[i - 1]))) out.push(`${where}: growth.xp must start at 0 and rise`);
  if (!(g.even.base > 0 && g.even.step > 0 && g.fight > 0)) out.push(`${where}: growth.even and growth.fight must be above 0`);
  if (!(g.prowess.base > 0 && g.prowess.step > 0 && g.prowess.base + g.prowess.step * (g.xp.length - 1) <= 100)) out.push(`${where}: growth.prowess must rise and stay within 100`);
  for (const k of GROWTH_SOURCES) if (!(g.deeds[k] > 0)) out.push(`${where}: growth.deeds.${k} must give experience`);
  for (const k of ['damage', 'heal', 'duration', 'range', 'spell'] as const) if (!(g.scale[k] >= 0 && g.scale[k] < 1)) out.push(`${where}: growth.scale.${k} must be a share per level, 0..1`);
  return out;
}

/** Schools, creatures, items and abilities: every name points at something that exists. */
function validateFight(m: SettingModule, where: string): string[] {
  const out: string[] = [];
  const schools = new Set(m.schools.map((s) => s.id));
  if (schools.size !== m.schools.length) out.push(`${where}: a school is defined twice`);
  const quality = (k: string) => (QUALITIES as readonly string[]).includes(k);
  const taught = (id: string) => m.abilities.some((a) => a.id === id && a.taught);
  const items = new Map(m.items.items.map((i) => [i.id, i]));
  const tables = new Set(m.items.treasure.map((t) => t.id));
  for (const i of m.items.items) {
    if (i.weapon && !(i.weapon.damage[0] > 0 && i.weapon.damage[0] <= i.weapon.damage[1])) out.push(`${where}: item "${i.id}" damage must be a rising range above 0`);
    if (i.slot && !SLOTS.includes(i.slot)) out.push(`${where}: item "${i.id}" slot "${i.slot}" is unknown`);
    if ((i.kind === 'weapon' || i.kind === 'shield' || i.kind === 'armour') && !i.slot) out.push(`${where}: item "${i.id}" is worn but has no slot`);
  }
  for (const it of m.items.items) { const fx = it.effect?.id; if (fx !== undefined && (it.kind !== 'potion' || !(m.effects ?? []).some((e) => e.id === fx))) out.push(`${where}: item "${it.id}" puts on unknown effect "${fx}" or is no potion`); }
  for (const it of m.items.items) if (it.teaches && !taught(it.teaches)) out.push(`${where}: item "${it.id}" teaches unknown or untaught ability "${it.teaches}"`);
  for (const u of m.items.uniques) {
    if (!items.has(u.base)) out.push(`${where}: unique "${u.id}" base "${u.base}" is unknown`);
    for (const k of Object.keys(u.bonuses)) if (!quality(k)) out.push(`${where}: unique "${u.id}" adds to unknown quality "${k}"`);
    if (u.grants && !m.abilities.some((a) => a.id === u.grants && a.item)) out.push(`${where}: unique "${u.id}" grants unknown or not item-only ability "${u.grants}"`);
  }
  for (const b of m.backgrounds) {
    for (const id of b.abilities) if (!taught(id)) out.push(`${where}: background "${b.id}" gives unknown or untaught ability "${id}"`);
    for (const [slot, id] of Object.entries(b.kit.worn)) if (items.get(id)?.slot !== slot) out.push(`${where}: background "${b.id}" wears "${id}" in ${slot}, which does not go there`);
    for (const id of b.kit.pack) if (!items.has(id)) out.push(`${where}: background "${b.id}" carries unknown item "${id}"`);
    if (!b.known.length) out.push(`${where}: background "${b.id}" is known by no one in town`);
    for (const k of b.known) if (!k.line.includes('{hero}')) out.push(`${where}: background "${b.id}": the ${k.trade}'s greeting must name {hero}`);
  }
  for (const t of m.items.treasure) for (const [id] of t.items) if (!items.has(id)) out.push(`${where}: treasure "${t.id}" holds unknown item "${id}"`);
  for (const w of m.market?.wares ?? []) {
    if (!w.sells.length) out.push(`${where}: wares "${w.id}" sell nothing`);
    for (const s of w.sells) if (!items.has(s.item) || !(s.count > 0) || !(items.get(s.item)!.value > 0)) out.push(`${where}: wares "${w.id}" sell unknown, priceless or none of "${s.item}"`);
    for (const id of w.buys?.items ?? []) if (!items.has(id)) out.push(`${where}: wares "${w.id}" buy unknown item "${id}"`);
    if (!WARE_LOOKS.includes(w.look) || !w.cries.length) out.push(`${where}: wares "${w.id}" need a known look and cries`);
  }
  if (m.market && !m.market.wares.some((w) => w.anyone && w.on !== 'fishstall')) out.push(`${where}: the market needs a trader (wares any household may keep)`);
  for (const t of m.items.treasure) for (const f of t.finds ?? []) if (!items.has(f.item)) out.push(`${where}: treasure "${t.id}" finds unknown item "${f.item}"`);
  for (const k of QUALITIES) if (!m.items.affixes[k]) out.push(`${where}: no affix for quality "${k}"`);
  const ids = new Set<string>();
  for (const c of m.creatures) {
    if (ids.has(c.id)) out.push(`${where}: creature "${c.id}" defined twice`);
    ids.add(c.id);
    if (!(c.health > 0) || !c.attacks.length || !(c.speed > 0)) out.push(`${where}: creature "${c.id}" needs health, speed and an attack`);
    if (!(c.morale >= 0 && c.morale <= 1)) out.push(`${where}: creature "${c.id}" morale must be 0..1`);
    for (const a of c.attacks) if (!DAMAGE_KINDS.includes(a.kind) || !(a.time > 0)) out.push(`${where}: creature "${c.id}" attack "${a.name}" needs a known kind and time > 0`);
    if (c.loot && !tables.has(c.loot)) out.push(`${where}: creature "${c.id}" loot "${c.loot}" is unknown`);
    if (c.aggro !== undefined && !(c.aggro > 0)) out.push(`${where}: creature "${c.id}" aggro radius must be above 0`);
    if (c.body.kind === 'humanoid' && c.body.held && !items.has(c.body.held)) out.push(`${where}: creature "${c.id}" holds unknown item "${c.body.held}"`);
  }
  const encounter = (id: string) => m.encounters.find((e) => e.id === id);
  for (const e of m.encounters) {
    for (const c of e.creatures) if (!ids.has(c)) out.push(`${where}: encounter "${e.id}" creature "${c}" is unknown`);
    if (!e.creatures.length || e.count[0] < 1 || e.count[1] < e.count[0] || !e.where.length) out.push(`${where}: encounter "${e.id}" needs creatures, a count and where it is met`);
  }
  for (const [kind, lore] of Object.entries(m.dungeons)) for (const d of lore?.dwellers ?? []) {
    const e = encounter(d.encounter);
    if (!e || !e.where.includes('below')) out.push(`${where}: ${kind} dweller "${d.id}" needs an encounter met below ("${d.encounter}")`);
    else if (e.creatures.join() !== d.creatures.join()) out.push(`${where}: ${kind} dweller "${d.id}" creatures are not its encounter's`);
  }
  for (const b of m.smallLife?.birds ?? []) {
    if (b.size <= 0 || !b.colours.length || b.count[0] < 1 || b.count[1] < b.count[0] || b.beat <= 0) out.push(`${where}: bird "${b.id}" needs a size, colours, a count and a beat`);
  }
  for (const w of m.wild) {
    if (!encounter(w.encounter)?.where.includes(w.habitat)) out.push(`${where}: wild "${w.id}" needs an encounter met in its habitat ("${w.encounter}", ${w.habitat})`);
    if (w.ring[1] < w.ring[0] || w.range <= 0) out.push(`${where}: wild "${w.id}" needs a ring and a range`);
  }
  if (!m.abilities.length) out.push(`${where}: no abilities`);
  out.push(...validateAbilities(m, schools, where));
  return out;
}

/** Abilities: known schools and effects, sane numbers, and every step of every recipe well formed. */
function validateAbilities(m: SettingModule, schools: ReadonlySet<string>, where: string): string[] {
  const out: string[] = [];
  const effects = new Set((m.effects ?? []).map((e) => e.id));
  if (effects.size !== (m.effects ?? []).length) out.push(`${where}: an effect is defined twice`);
  const ids = new Set<string>();
  for (const a of m.abilities) {
    const at = `${where}: ability "${a.id}"`;
    if (ids.has(a.id)) out.push(`${at} defined twice`);
    ids.add(a.id);
    if (a.school && !schools.has(a.school)) out.push(`${at} is of unknown school "${a.school}"`);
    if (a.item && a.taught) out.push(`${at} is item-only and cannot be taught too`);
    for (const [k, v] of Object.entries(a.scale ?? {})) if (!(v >= 0 && v < 1)) out.push(`${at}: scale.${k} must be a share per level, 0..1`);
    if (a.level !== undefined && !(Number.isInteger(a.level) && a.level >= 1 && a.level <= m.growth.xp.length)) out.push(`${at} needs a level 1..${m.growth.xp.length}`);
    if (!(a.cooldown >= 0) || !((a.cast ?? 0) >= 0) || Object.values(a.cost ?? {}).some((v) => !(v >= 0))) out.push(`${at} needs cooldown, cast and costs of 0 or more`);
    if (!a.ops.length) out.push(`${at} has no steps`);
    const check = (ops: readonly AbilityOp[], depth: number): void => {
      if (depth > 4) { out.push(`${at} nests its steps too deep`); return; }
      for (const o of ops) {
        const eff = 'effect' in o ? o.effect : undefined;
        if (eff && (!effects.has(eff.id) || !(eff.duration > 0))) out.push(`${at} puts on unknown effect "${eff.id}" or for no time`);
        if ('kind' in o && o.kind && !DAMAGE_KINDS.includes(o.kind)) out.push(`${at} deals unknown damage "${o.kind}"`);
        if (o.op === 'projectile' && !(o.speed > 0)) out.push(`${at}: a projectile needs speed`);
        if ((o.op === 'area' || o.op === 'zone' || o.op === 'terrain') && !(o.radius > 0)) out.push(`${at}: ${o.op} needs a radius`);
        if (o.op === 'zone' && !(o.tick > 0 && o.duration >= o.tick)) out.push(`${at}: a zone needs a tick within its duration`);
        if (o.op === 'shape' && !(o.change > 0 && o.back > 0)) out.push(`${at}: a change of shape needs its times`);
        if (o.op === 'delay' && !(o.t > 0)) out.push(`${at}: a delay needs time`);
        if (o.op === 'blow' && ops !== a.ops) out.push(`${at}: a blow belongs at the top of a recipe`);
        if ('onHit' in o && o.onHit) check(o.onHit, depth + 1);
        if ('ops' in o) check(o.ops, depth + 1);
      }
    };
    check(a.ops, 0);
  }
  return out;
}
