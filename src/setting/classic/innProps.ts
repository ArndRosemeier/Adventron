/**
 * The inn's props (plan, "Buildings and detail"; step 3a): the furniture, then what use leaves behind (mugs, a
 * spill, a coat on a peg, the keeper's ledger and keys, the notices on the board, a cat by the fire, boards worn in
 * front of the bar). Each is a kind for @futuremagic/things, so a prop is a real thing in the ground truth with a
 * place, an owner and a state: a mug stays where a drinker left it until someone clears it.
 *
 * What is here is what the models fix: the real size of each (people and furniture keep their real size; only the
 * rooms are scaled), the surfaces others stand on, where it stands, its words and its starting state. What people do
 * with each (offers) comes with the inn itself (3a, 3b). Models: AssetGenerator specs `inn_*`, packed into
 * public/props/inn.fmpk (`npm run props -- inn`, tools/props/models.json); `test/innProps.test.ts` holds every size
 * to its model.
 *
 * Frame (@futuremagic/things): w across the front, d front to back, h up; a model's front faces +z in the pack.
 */
import type { KindSpec, Placement } from '@futuremagic/things';

export interface InnProp {
  readonly kind: KindSpec;
  /** The model drawn for it, by state where the state changes the look (`full: { 1: ..., 0: ... }`). */
  readonly model: string | { readonly state: string; readonly by: Readonly<Record<string, string>> };
  /** Drawn this many times the model's made size (`kind.size` is the drawn size). */
  readonly scale?: number;
}

/**
 * Abstract kinds the props extend: tags the inn's rules and talk can name. `furniture` and `seat` (a rest for anyone)
 * are the homes' (classic/homes.ts): the inn's things and the homes' share one catalogue.
 */
export const INN_PROP_GROUPS: readonly KindSpec[] = [
  { id: 'board', extends: 'furniture', tags: ['top', 'table'] },
  { id: 'vessel', tags: ['vessel'], movable: true },
  { id: 'wall-fitting', tags: ['fitting'] },
  { id: 'paper', tags: ['paper'], movable: true },
  { id: 'hearth-gear', tags: ['by-hearth'] },
];

/** A long table's places: three a side, before its benches (whoever drinks there sits on the bench at their place). */
const TABLE_PLACES = [-0.65, 0, 0.65].flatMap((x) => [{ x, z: 0.62 }, { x, z: -0.62 }]);

const at = (layer: number, stand: Placement['stand'], more: Partial<Placement> = {}): Placement => ({ layer, stand, ...more });
/** On a table, the bar, a shelf or the mantel. */
const onTop = { surface: { any: ['top', 'shelf'] } };

export const INN_PROPS: readonly InnProp[] = [
  // ---- furniture (layer 1) ----
  {
    model: 'inn_bar_counter',
    kind: { id: 'bar', extends: 'furniture', tags: ['top', 'bar'], size: { w: 3.06, d: 0.79, h: 1.054 }, surfaces: [{ height: 1.054 }],
      place: at(1, 'floor', { front: 1.2 }), words: { noun: 'bar', also: ['counter'], adjectives: ['oak'] },
      offers: [
        // A drink stood at the bar (the bar's front is the room's side), and the mug left there.
        { activity: 'drink at the bar', open: true, minutes: 25, satisfies: { company: 0.3 }, leaves: { kind: 'mug', chance: 0.9 },
          spots: [{ x: -0.9, z: 0.75, posture: 'lean' }, { x: 0, z: 0.75, posture: 'lean' }, { x: 0.9, z: 0.75, posture: 'lean' }] },
        // Behind it: whoever keeps the inn serves from there, and clears what was left on it.
        { activity: 'keep the bar', by: 'inn-staff', minutes: 45, satisfies: { work: 0.3 }, spots: [{ x: 0, z: -0.85, posture: 'stand', yaw: 0 }] },
        { activity: 'clear the bar', by: 'inn-staff', whenOn: 'vessel', clears: 'vessel', minutes: 4, satisfies: { work: 0.05 }, spots: [{ x: 0.6, z: -0.85, posture: 'stand', yaw: 0 }] },
      ] },
  },
  {
    model: 'inn_back_shelf',
    kind: { id: 'back-shelf', extends: 'furniture', tags: ['shelf'], size: { w: 2.06, d: 0.37, h: 2.01 },
      surfaces: [{ height: 0.045 }, { height: 0.545 }, { height: 0.995 }, { height: 1.425 }, { height: 1.845 }],
      place: at(1, 'wall', { near: [{ tags: 'bar', within: 1.6, need: true }] }), words: { noun: 'shelves', plural: 'shelves', also: ['dresser'] } },
  },
  {
    model: 'inn_keg_cradle',
    kind: { id: 'keg', extends: 'furniture', tags: ['keg'], size: { w: 0.6, d: 0.74, h: 0.8 }, state: { ale: 1 },
      place: at(1, 'floor', { near: [{ tags: 'bar', within: 1.2, need: true }], corner: true }),
      words: { noun: 'keg', also: ['cask', 'barrel'], states: { ale: { 1: 'tapped', 0: 'empty' } } } },
  },
  {
    model: 'inn_trestle_table',
    kind: { id: 'long-table', extends: 'board', size: { w: 2.2, d: 0.82, h: 0.764 }, surfaces: [{ height: 0.764 }],
      place: at(1, 'floor', { front: 0.7 }), words: { noun: 'table', adjectives: ['long'] },
      offers: [
        // A drink in company at a table, on the bench drawn up at one's place, and the mug left there after.
        { activity: 'drink', open: true, minutes: 50, satisfies: { company: 0.5, rest: 0.1 }, leaves: { kind: 'mug', chance: 0.85 }, spots: TABLE_PLACES },
        // The household eats at its own tables, between the drinkers.
        { activity: 'eat', by: 'inn-staff', minutes: 25, satisfies: { hunger: 0.8, company: 0.15 }, spots: TABLE_PLACES },
        { activity: 'clear the table', by: 'inn-staff', whenOn: 'vessel', clears: 'vessel', minutes: 4, satisfies: { work: 0.05 }, spots: [{ x: 0, z: 0.75 }] },
      ] },
  },
  {
    model: 'inn_bench',
    kind: { id: 'bench', extends: 'seat', size: { w: 1.9, d: 0.35, h: 0.457 }, place: at(1, { around: 'long-table', gap: 0.1 }), words: { noun: 'bench' } },
  },
  {
    model: 'inn_stool',
    kind: { id: 'tap-stool', extends: 'seat', size: { w: 0.4, d: 0.38, h: 0.465 }, place: at(1, { around: 'table', gap: 0.15 }), words: { noun: 'stool' } },
  },
  {
    model: 'inn_bar_stool',
    kind: { id: 'bar-stool', extends: 'seat', size: { w: 0.42, d: 0.42, h: 0.763 }, place: at(1, { around: 'bar', gap: 0.2 }),
      words: { noun: 'stool', adjectives: ['tall'] } },
  },
  {
    model: 'inn_settle',
    kind: { id: 'settle', extends: 'seat', tags: ['by-hearth'], size: { w: 1.5, d: 0.48, h: 1.3 }, surfaces: [{ height: 0.45 }],
      place: at(1, 'floor', { face: 'hearth', near: [{ tags: 'hearth', within: 2.5 }] }), words: { noun: 'settle', also: ['bench'], adjectives: ['high-backed'] } },
  },
  {
    model: 'inn_cartwheel_chandelier',
    kind: { id: 'wheel-lamp', extends: 'wall-fitting', size: { w: 0.93, d: 0.93, h: 0.95 }, state: { lit: 0 },
      place: at(2, 'hang', { hang: 2.1 }), words: { noun: 'wheel', also: ['candles', 'lamp'], states: { lit: { 1: 'lit', 0: 'dark' } } } },
  },
  // ---- fittings on the walls (layer 2) ----
  {
    model: 'inn_notice_board',
    kind: { id: 'notice-board', extends: 'wall-fitting', tags: ['board'], size: { w: 1.2, d: 0.19, h: 0.83 },
      place: at(2, 'hang', { hang: 1.05, near: [{ tags: 'door', within: 3 }] }), words: { noun: 'board', also: ['notice board'] },
      offers: [
        // What is pinned there is read standing before it (and a notice is pinned or taken down from there).
        { activity: 'read the notices', open: true, minutes: 6, satisfies: { company: 0.05 }, spots: [{ x: -0.3, z: 0.65, posture: 'stand' }, { x: 0.3, z: 0.65, posture: 'stand' }] },
      ] },
  },
  {
    model: 'inn_peg_rail',
    kind: { id: 'peg-rail', extends: 'wall-fitting', tags: ['pegs'], size: { w: 1.21, d: 0.13, h: 0.095 },
      place: at(2, 'hang', { hang: 1.65, near: [{ tags: 'door', within: 2.5, need: true }] }), words: { noun: 'pegs', plural: 'pegs', also: ['coat pegs'] } },
  },
  {
    model: 'inn_tally_slate',
    kind: { id: 'slate', extends: 'wall-fitting', size: { w: 0.42, d: 0.035, h: 0.3 }, place: at(2, 'hang', { hang: 1.3, near: [{ tags: 'bar', within: 1.5 }] }),
      words: { noun: 'slate', also: ['tally'] } },
  },
  // ---- by the hearth ----
  {
    model: 'inn_hearth',
    kind: { id: 'hearth', extends: 'furniture', tags: ['hearth', 'shelf'], size: { w: 2.09, d: 1.2, h: 2.3 }, surfaces: [{ height: 1.37 }], state: { lit: 1 },
      place: at(1, 'wall', { front: 1.5 }), words: { noun: 'hearth', also: ['fire', 'fireplace'], states: { lit: { 1: 'burning', 0: 'cold' } } },
      offers: [
        { activity: 'tend the fire', by: 'inn-staff', minutes: 10, satisfies: { work: 0.05 }, spots: [{ x: 0.5, z: 0.9, posture: 'kneel' }] },
        // The pot hangs over the fire: whoever cooks for the inn stirs it there.
        { activity: 'cook at the fire', by: 'cook', minutes: 40, satisfies: { work: 0.3 }, spots: [{ x: -0.4, z: 0.95 }] },
      ] },
  },
  {
    model: 'inn_firewood',
    kind: { id: 'firewood', extends: 'hearth-gear', size: { w: 0.63, d: 0.49, h: 0.3 }, state: { logs: 9 },
      place: at(2, 'floor', { near: [{ tags: 'hearth', within: 1.2, need: true }] }), words: { noun: 'firewood', plural: 'firewood', also: ['logs', 'woodpile'] } },
  },
  {
    model: 'inn_fire_irons',
    kind: { id: 'fire-irons', extends: 'hearth-gear', size: { w: 0.18, d: 0.18, h: 0.66 },
      place: at(2, 'floor', { near: [{ tags: 'hearth', within: 0.8, need: true }] }), words: { noun: 'fire irons', plural: 'fire irons', also: ['poker', 'tongs'] } },
  },
  {
    model: 'inn_broom',
    kind: { id: 'broom', size: { w: 0.18, d: 0.33, h: 1.33 }, movable: true, place: at(2, 'wall', { corner: true }), words: { noun: 'broom' } },
  },
  // ---- what use leaves behind (layer 3) ----
  {
    model: { state: 'full', by: { 0: 'inn_ale_mug', 1: 'inn_ale_mug_full' } },
    kind: { id: 'mug', extends: 'vessel', size: { w: 0.13, d: 0.09, h: 0.122 }, state: { full: 0 }, place: at(3, onTop),
      words: { noun: 'mug', also: ['jug of ale'], states: { full: { 1: 'full', 0: 'empty' } } } },
  },
  {
    model: 'inn_tankard',
    kind: { id: 'tankard', extends: 'vessel', size: { w: 0.13, d: 0.1, h: 0.193 }, place: at(3, onTop), words: { noun: 'tankard', adjectives: ['pewter'] } },
  },
  {
    model: 'inn_wood_cup',
    kind: { id: 'cup', extends: 'vessel', size: { w: 0.082, d: 0.082, h: 0.09 }, place: at(3, onTop), words: { noun: 'cup', adjectives: ['wooden'] } },
  },
  {
    model: 'inn_jug',
    kind: { id: 'jug', extends: 'vessel', size: { w: 0.2, d: 0.17, h: 0.252 }, place: at(3, onTop), words: { noun: 'jug', also: ['pitcher'] } },
  },
  {
    model: 'inn_bottle_wine',
    kind: { id: 'wine-bottle', extends: 'vessel', size: { w: 0.078, d: 0.078, h: 0.317 }, place: at(3, onTop), words: { noun: 'bottle', adjectives: ['green'], also: ['wine'] } },
  },
  {
    model: 'inn_bottle_flask',
    kind: { id: 'flask', extends: 'vessel', size: { w: 0.12, d: 0.12, h: 0.217 }, place: at(3, onTop), words: { noun: 'flask', also: ['bottle'] } },
  },
  {
    model: 'inn_trencher',
    kind: { id: 'trencher', extends: 'vessel', size: { w: 0.27, d: 0.24, h: 0.061 }, place: at(3, { surface: 'top' }), words: { noun: 'plate', also: ['trencher', 'bread'] } },
  },
  {
    model: 'inn_stew_bowl',
    kind: { id: 'stew-bowl', extends: 'vessel', size: { w: 0.23, d: 0.17, h: 0.106 }, place: at(3, { surface: 'top' }), words: { noun: 'bowl', also: ['stew'] } },
  },
  {
    model: 'inn_candlestick',
    kind: { id: 'candlestick', tags: ['candle'], size: { w: 0.16, d: 0.14, h: 0.088 }, movable: true, state: { lit: 1 }, place: at(3, onTop),
      words: { noun: 'candle', also: ['candlestick'], states: { lit: { 1: 'lit', 0: 'burnt-down' } } } },
  },
  {
    model: 'inn_dice_cup',
    kind: { id: 'dice', size: { w: 0.09, d: 0.18, h: 0.076 }, movable: true, place: at(3, { surface: 'top' }), words: { noun: 'dice', plural: 'dice', also: ['dice cup'] } },
  },
  {
    model: 'inn_clay_pipe',
    kind: { id: 'pipe', size: { w: 0.21, d: 0.024, h: 0.03 }, movable: true, place: at(3, { surface: 'top' }), words: { noun: 'pipe', adjectives: ['clay'] } },
  },
  {
    model: 'inn_rag',
    kind: { id: 'rag', size: { w: 0.33, d: 0.18, h: 0.028 }, movable: true, place: at(3, { surface: 'bar' }), words: { noun: 'rag', also: ['cloth'] } },
  },
  {
    model: 'inn_spill',
    kind: { id: 'spill', size: { w: 0.58, d: 0.28, h: 0.0012 }, place: at(3, 'floor', { near: [{ tags: { any: ['bar', 'table'] }, within: 1 }] }),
      words: { noun: 'puddle', also: ['spill', 'ale'] }, state: { wet: 1 },
      offers: [{ activity: 'mop up', by: 'inn-staff', removes: true, minutes: 3, satisfies: { work: 0.03 }, spots: [{ x: 0, z: 0.55, posture: 'kneel' }] }] },
  },
  {
    model: 'inn_ledger',
    kind: { id: 'ledger', size: { w: 0.65, d: 0.42, h: 0.222 }, movable: true, place: at(3, { surface: 'bar' }), words: { noun: 'ledger', also: ['book', 'accounts'] } },
  },
  {
    model: 'inn_keys',
    kind: { id: 'keys', size: { w: 0.19, d: 0.17, h: 0.007 }, movable: true, place: at(3, { surface: 'bar' }), words: { noun: 'keys', plural: 'keys', also: ['key ring'] } },
  },
  {
    model: 'inn_coins',
    kind: { id: 'coins', size: { w: 0.16, d: 0.1, h: 0.064 }, movable: true, place: at(3, onTop), words: { noun: 'coins', plural: 'coins', also: ['purse', 'money'] } },
  },
  {
    model: 'inn_cloak_hung',
    kind: { id: 'cloak', size: { w: 0.61, d: 0.12, h: 1.06 }, movable: true, place: at(3, 'hang', { hang: 0.62, near: [{ tags: 'pegs', within: 0.2, need: true }] }),
      words: { noun: 'cloak', adjectives: ['green'], also: ['coat'] } },
  },
  {
    model: 'inn_hat',
    kind: { id: 'hat', size: { w: 0.37, d: 0.33, h: 0.125 }, movable: true, place: at(3, { surface: 'top' }), words: { noun: 'hat', adjectives: ['feathered'] } },
  },
  {
    model: 'inn_notice_reward',
    scale: 1.5,
    kind: { id: 'notice', extends: 'paper', size: { w: 0.32, d: 0.018, h: 0.44 }, place: at(3, 'hang', { hang: 1.35, near: [{ tags: 'board', within: 0.1, need: true }] }),
      words: { noun: 'notice', also: ['bill', 'paper'], adjectives: ['sealed'] } },
  },
  {
    model: 'inn_notice_torn',
    scale: 1.5,
    kind: { id: 'torn-notice', extends: 'paper', size: { w: 0.27, d: 0.018, h: 0.3 }, place: at(3, 'hang', { hang: 1.4, near: [{ tags: 'board', within: 0.1, need: true }] }),
      words: { noun: 'notice', also: ['paper'], adjectives: ['torn'] } },
  },
  {
    model: 'inn_notice_small',
    scale: 1.5,
    kind: { id: 'note', extends: 'paper', size: { w: 0.21, d: 0.018, h: 0.15 }, place: at(3, 'hang', { hang: 1.5, near: [{ tags: 'board', within: 0.1, need: true }] }),
      words: { noun: 'note', also: ['notice', 'paper'] } },
  },
  // ---- wear and life ----
  {
    model: 'inn_floor_boards',
    kind: { id: 'floorboards', size: { w: 2, d: 2, h: 0.03 }, solid: false, place: at(0, 'floor'), words: { noun: 'floor', also: ['boards'] } },
  },
  {
    model: 'inn_floor_boards_worn',
    kind: { id: 'worn-floorboards', extends: 'floorboards', place: at(0, 'floor', { near: [{ tags: 'bar', within: 0.5, need: true }] }), words: { noun: 'floor', adjectives: ['worn'] } },
  },
  {
    model: 'inn_cat_asleep',
    kind: { id: 'cat', size: { w: 0.32, d: 0.28, h: 0.153 }, solid: false, place: at(3, 'floor', { near: [{ tags: { any: ['hearth', 'by-hearth'] }, within: 1.5 }] }),
      words: { noun: 'cat', adjectives: ['ginger'] }, state: { asleep: 1 } },
  },
];

/** Every kind the props need, groups first, after the homes' kinds they extend: `new Catalogue([...homes, ...INN_KINDS])`. */
export const INN_KINDS: readonly KindSpec[] = [...INN_PROP_GROUPS, ...INN_PROPS.map((p) => p.kind)];

/** Every model the props draw. */
export function innModels(): string[] {
  return INN_PROPS.flatMap((p) => (typeof p.model === 'string' ? [p.model] : Object.values(p.model.by)));
}
