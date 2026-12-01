/**
 * The start town's inn (plan 3a): the first real interior, its taproom laid out by hand and then dressed in layers.
 *
 * What the building's plan fixes stays: the door, the hearth with its chimney, the stairs up to the guest rooms. Round
 * them the room is laid as a taproom is: the bar across the back on the far side from the fire, the keeper's shelves
 * and the keg behind it, long tables in the open floor with a way between them from the door to the bar and to the
 * fire. Then the kinds' own rules dress it (classic/innProps.ts): the settle facing the fire and the wood beside it,
 * stools at the bar, benches at the tables, the notice board and the coat pegs by the door, and what a night's use
 * leaves (mugs, a jug, a pipe, dice, a puddle by a table, a cloak on a peg, the cat asleep by the fire). Every one is a
 * tagged thing in the ground truth: a mug stays where a drinker left it until someone clears it.
 *
 * Frame (contract `InnPiece`): `a` across the room, the stairs' side +a and the fire's −a; `b` from the door (−1) to
 * the back (+1), shares of the half extent plus metres.
 */
import type { InnDef } from '../contract';
import { INN_KINDS, INN_PROPS } from './innProps';

const models: Record<string, InnDef['models'][string]> = {};
const scales: Record<string, number> = {};
for (const p of INN_PROPS) { models[p.kind.id] = p.model; if (p.scale) scales[p.kind.id] = p.scale; }

/**
 * Where long tables may stand, tried in order, each with a bench along both sides and a way round them; any the room
 * has no room for left out. Rows across the room from the back towards the door, from the fire's side outwards; then
 * tables along the room where a row left room.
 */
const TABLES: (readonly [number, number, 'front' | 'left'])[] = [];
for (const face of ['front', 'left'] as const) {
  for (let b = 18; b >= -18; b--) for (let a = -18; a <= 18; a++) TABLES.push([a / 20, b / 20, face]);
}

/**
 * The foot of the stairs up to the rooms over the taproom, where the household sleeps: one goes up there out of sight
 * (the rooms above are not laid out). Laid by the inn's own plan at its stairs; not drawn.
 */
const UPSTAIRS = {
  id: 'upstairs', tags: ['upstairs', 'stairs'], size: { w: 0.9, d: 0.5, h: 0.05 }, solid: false, place: { layer: 0, stand: 'floor' as const },
  offers: [{ activity: 'sleep', minutes: 480, satisfies: { sleep: 1, rest: 1 }, spots: [{ x: -0.2, z: 0 }, { x: 0, z: 0 }, { x: 0.2, z: 0 }] }],
  words: { noun: 'stairs', plural: 'stairs', also: ['rooms upstairs'] },
};

export const inn: InnDef = {
  kinds: [...INN_KINDS, UPSTAIRS],
  models,
  scales,
  pack: 'inn',
  // A dozen long tables at most, spread over the floor: the bigger taproom keeps its open floor and its ways between.
  spread: 12,
  // What people carry and may drop in the street (a purse, a clay pipe, keys), and the notice they pin up for it.
  notices: { notice: 'notice', lose: ['coins', 'pipe', 'keys'], dear: { coins: 0.75, keys: 0.6, pipe: 0.4 } },
  // The fire eats a log each time it is tended; a mug from the keg takes a little ale. Low, the house sees to it: the
  // woodcutter is asked to bring a load, else someone goes to the woods; ale is fetched from the next village.
  stocks: [
    { what: 'wood', kind: 'firewood', state: 'logs', low: 3, full: 9, uses: ['tend the fire', 'cook at the fire'], each: 0.5, dealers: ['woodcutter'], from: 'woods' },
    { what: 'wood', kind: 'woodpile', state: 'logs', low: 3, full: 12, uses: ['fetch wood'], each: 1, dealers: ['woodcutter'], from: 'woods' },
    { what: 'ale', kind: 'keg', state: 'ale', low: 0.25, full: 1, uses: ['drink', 'drink at the bar'], each: 0.012, dealers: ['brewer'], from: 'village' },
  ],
  lay: [
    // The bar across the back, on the side away from the fire, with room behind it for whoever serves.
    { kind: 'bar', hearth: 'side', a: [0.42, 0], b: [1, -1.45], face: 'front', must: true, seats: { kind: 'bar-stool', sides: 'front', each: 1 } },
    { kind: 'back-shelf', hearth: 'side', a: [0.42, 0], b: [1, -0.19], face: 'front', must: true },
    { kind: 'keg', hearth: 'side', a: [0.42, -2.1], b: [1, -0.5], face: 'front' },
    // With the fire on the back wall: the bar along the stairs' side, towards the back.
    { kind: 'bar', hearth: 'back', a: [1, -1.45], b: [0.45, 0], face: 'left', must: true, seats: { kind: 'bar-stool', sides: 'front', each: 1 } },
    { kind: 'back-shelf', hearth: 'back', a: [1, -0.19], b: [0.45, 0], face: 'left', must: true },
    { kind: 'keg', hearth: 'back', a: [1, -0.5], b: [0.45, 2.1], face: 'left' },
    // The settle facing the fire, its high back to the draught from the door.
    { kind: 'settle', a: [0, 0], b: [0, 0], face: 'front', byHearth: 2.3 },
    // The long tables in the open floor.
    ...TABLES.map(([a, b, face]) => ({ kind: 'long-table', a: [a, 0] as const, b: [b, 0] as const, face, clear: 0.85, seats: { kind: 'bench', sides: 'both' as const } })),
  ],
  dress: [
    // ---- furniture
    // ---- by the fire and on the walls
    { kind: 'firewood' },
    { kind: 'fire-irons' },
    { kind: 'notice-board' },
    // Two candles on the bar: at night they light the keeper's shelves (they stood in the dark).
    { kind: 'candlestick', count: [2, 2], per: 'bar' },
    { kind: 'peg-rail' },
    { kind: 'slate' },
    { kind: 'broom' },
    // ---- what a night's use leaves, and the life of the place
    { kind: 'ledger', per: 'bar' },
    { kind: 'keys', per: 'bar' },
    { kind: 'rag', per: 'bar' },
    { kind: 'mug', count: [1, 2], per: 'bar' },
    { kind: 'wine-bottle', count: [2, 4], per: 'back-shelf' },
    { kind: 'flask', count: [1, 3], per: 'back-shelf' },
    { kind: 'jug', count: [1, 2], per: 'back-shelf' },
    { kind: 'tankard', count: [2, 4], per: 'back-shelf' },
    { kind: 'cup', count: [2, 3], per: 'back-shelf' },
    { kind: 'mug', count: [0, 3], per: 'long-table' },
    { kind: 'candlestick', per: 'long-table' },
    { kind: 'trencher', count: [0, 1], per: 'long-table' },
    { kind: 'dice', count: [0, 1], per: 'long-table' },
    { kind: 'pipe', count: [0, 1], per: 'long-table' },
    { kind: 'coins', count: [0, 1], per: 'long-table' },
    { kind: 'hat', count: [0, 1] },
    { kind: 'cloak', count: [1, 2], per: 'peg-rail' },
    { kind: 'spill', count: [0, 1] },
    { kind: 'cat' },
  ],
};
