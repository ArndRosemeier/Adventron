/**
 * What stands in the land's homes and workshops, as kinds for @futuremagic/things (plan step 2b): every forge,
 * anvil, bed and stool is a real thing in the ground truth with a place, an owner, a state, what it offers whom and
 * the words people use for it. A person's mind reads what a thing is for from these tags alone: the forge offers
 * work to whoever is a smith, the bench a rest to anyone, the bed sleep to its owner's household.
 *
 * Phase 2 furnishes the smithy (the smith and his daughter live in it). The building's own fittings (forge, anvil,
 * tub, bed, chest; the anvil and quench tub before the door, the woodpile behind) come from its plan
 * (@futuremagic/settlement) and are laid by hand where the plan put them; `furnish` adds the rest by the kinds' rules.
 *
 * Needs the offers relieve: `hunger`, `rest`, `sleep`, `work` (a trade's day's work, money in the end), `chores`,
 * `company`. Times are game minutes.
 */
import type { HomesDef } from '../contract';

/** A spot a step in front of a thing (its +z), facing it. */
const before = (z: number, x = 0) => ({ x, z, posture: 'stand' as const });

/** Laid by hand where the town's plan puts it (world/furnish.ts `laySquare`, `layDoorway`), never by the rules. */
const LAID = { layer: 0, stand: 'floor' as const };

/** Standing at (x, z) of a thing's frame, facing local direction (dx, dz). */
const facingTo = (x: number, z: number, dx: number, dz: number) => ({ x, z, yaw: Math.atan2(-dx, -dz), posture: 'stand' as const });

/**
 * At the well (a square stone wall 1.56 m across, its front the side to the lane): one at each of its four sides, a
 * body's breadth and the reach of the arms off its wall (1.5 m from its middle), the first at its front, facing it.
 */
const WELL_SPOTS = [0, 2, 1, 3].map((k) => ({ x: Math.sin((k * Math.PI) / 2) * 1.5, z: Math.cos((k * Math.PI) / 2) * 1.5, posture: 'stand' as const }));

/**
 * Waiting one's turn at the well, a few steps off it: ten round it, facing it, filled spread round (the first across
 * from each other, then between), not all on one side. A full well and a full ring: one draws water at home.
 */
const WELL_WAIT = [0, 5, 3, 8, 1, 6, 4, 9, 2, 7].map((k) => {
  const a = ((k + 0.5) * Math.PI * 2) / 10;
  return { x: Math.sin(a) * 2.6, z: Math.cos(a) * 2.6, posture: 'stand' as const };
});

/**
 * The market's talk circles (F-formations, after Kendon): sixteen small circles about its middle, six near and ten
 * further out, of three to five people, each standing on its circle facing its middle (its o-space), a step or so from
 * the next. Each circle is an offer of its own, its spots in the order they fill: the first two across from each other
 * (a pair talking), then the rest round it. One joins the fullest circle with room (people/society.ts), so a market of
 * a few is a few groups, not a few people each alone.
 */
const MARKET_CIRCLES = (() => {
  const SIZES = [4, 3, 5, 4];
  return [[6, 6], [10.5, 10]].flatMap(([R, n], ring) => Array.from({ length: n }, (_, k) => {
    const a = ((k + (ring ? 0.5 : 0)) * Math.PI * 2) / n, size = SIZES[(k + ring) % SIZES.length];
    const cx = Math.sin(a) * R, cz = Math.cos(a) * R, r = 0.55 + 0.08 * size, half = Math.floor(size / 2);
    const order = [0, half, ...Array.from({ length: size }, (_, i) => i).filter((i) => i !== 0 && i !== half)];
    return order.map((m) => {
      const b = (m * Math.PI * 2) / size + a, x = cx + Math.sin(b) * r, z = cz + Math.cos(b) * r;
      return facingTo(x, z, cx - x, cz - z);
    });
  }));
})();

/** Just inside the doorway (the thing's front is the door), looking out: three abreast, two behind. */
const DOORWAY_SPOTS = [[0, -0.35], [-0.6, -0.35], [0.6, -0.35], [-0.3, -1], [0.3, -1]].map(([x, z]) => facingTo(x, z, 0, 1));

export const homes: HomesDef = {
  kinds: [
    // ---- groups: tags the rules and talk name ----
    { kind: { id: 'furniture', tags: ['furniture'] } },
    { kind: { id: 'seat', extends: 'furniture', tags: ['seat'], offers: [{ activity: 'sit', satisfies: { rest: 0.3 }, minutes: 20, open: true, spots: [{ x: 0, z: 0.05, posture: 'sit', yaw: Math.PI }] }] } },
    { kind: { id: 'smithing', tags: ['smithing', 'work-place'] } },

    // ---- the town's own places: ground people stand on, not things they work at (no top for the hands: `ground`) ----
    {
      // The well at the market: four draw water at its sides, a few more wait their turn round it.
      kind: {
        id: 'town-well', tags: ['well', 'ground', 'outdoors'], size: { w: 1.56, d: 1.56, h: 0.75 }, solid: false, place: LAID,
        offers: [
          { activity: 'draw water', open: true, minutes: 25, satisfies: { work: 0.12 }, spots: WELL_SPOTS },
          { activity: 'wait at the well', open: true, minutes: 4, satisfies: { work: 0.01 }, spots: WELL_WAIT },
        ],
        words: { noun: 'well' },
      },
    },
    {
      // The market's open ground: people meet there in small circles, each facing the middle of their own (an F-formation).
      kind: {
        id: 'market-square', tags: ['market', 'ground', 'outdoors'], size: { w: 0.2, d: 0.2, h: 0.01 }, solid: false, place: LAID,
        offers: MARKET_CIRCLES.map((spots) => ({ activity: 'meet at the market', open: true, minutes: 45, satisfies: { company: 0.3 }, spots })),
        words: { noun: 'market', also: ['square'] },
      },
    },
    {
      // Just inside an open house's door, looking out: where its household stands when trouble is in the street.
      kind: {
        id: 'doorway', tags: ['doorway', 'ground'], size: { w: 1.6, d: 0.2, h: 0.02 }, solid: false, place: LAID,
        offers: [{ activity: 'take shelter', minutes: 40, spots: DOORWAY_SPOTS }],
        words: { noun: 'doorway' },
      },
    },

    // ---- the smith's trade ----
    {
      drawn: { inside: 'forge' },
      kind: {
        id: 'forge', extends: 'smithing', tags: ['forge', 'hot'], size: { w: 1.4, d: 1.2, h: 0.9 }, state: { lit: 0 },
        place: { layer: 0, stand: 'wall' },
        offers: [
          { activity: 'light the forge', by: 'smith', when: { lit: 0 }, sets: { lit: 1 }, minutes: 15, satisfies: { work: 0.05 }, spots: [before(1.1)] },
          { activity: 'work the bellows', by: 'smith', when: { lit: 1 }, minutes: 20, satisfies: { work: 0.15 }, spots: [before(1.1)] },
          { activity: 'bank the fire', by: 'smith', when: { lit: 1 }, sets: { lit: 0 }, minutes: 10, spots: [before(1.1)] },
        ],
        words: { noun: 'forge', also: ['hearth', 'fire'], states: { lit: { 1: 'lit', 0: 'cold' } } },
      },
    },
    {
      drawn: { inside: 'anvil' },
      kind: {
        id: 'anvil', extends: 'smithing', tags: ['anvil'], size: { w: 0.8, d: 0.4, h: 0.8 },
        place: { layer: 0, stand: 'floor', near: [{ tags: 'forge', within: 2, need: true }] },
        offers: [{ activity: 'hammer at the anvil', by: 'smith', minutes: 60, satisfies: { work: 0.5 }, spots: [before(0.55)] }],
        words: { noun: 'anvil', adjectives: ['iron'] },
      },
    },
    {
      drawn: { outside: 'anvil' },
      kind: {
        id: 'yard-anvil', extends: 'anvil', size: { w: 0.8, d: 0.4, h: 0.8 },
        // Out before the door, in the light and the air: where a smith works in fair weather. Its offer is the anvil's.
        tags: ['outdoors'], place: { layer: 0, stand: 'floor' },
      },
    },
    {
      drawn: { inside: 'tub' },
      kind: {
        id: 'quench-tub', extends: 'smithing', tags: ['quench', 'water'], size: { w: 0.8, d: 0.8, h: 0.6 },
        place: { layer: 0, stand: 'floor', near: [{ tags: 'anvil', within: 1.5 }] },
        offers: [{ activity: 'quench the iron', by: 'smith', minutes: 5, satisfies: { work: 0.05 }, spots: [before(0.8)] }],
        words: { noun: 'tub', also: ['trough'], adjectives: ['quenching'] },
      },
    },
    {
      drawn: { outside: 'quench' },
      kind: {
        id: 'yard-quench', extends: 'quench-tub', tags: ['outdoors'], size: { w: 0.8, d: 0.8, h: 0.6 }, place: { layer: 0, stand: 'floor' },
      },
    },
    {
      drawn: { outside: 'woodpile' },
      kind: {
        id: 'woodpile', tags: ['wood', 'fuel'], size: { w: 1.6, d: 0.6, h: 1 }, state: { logs: 12 }, place: { layer: 0, stand: 'floor' },
        offers: [{ activity: 'fetch wood', minutes: 10, satisfies: { chores: 0.25 }, spots: [before(0.7)] }],
        words: { noun: 'woodpile', also: ['wood', 'logs'] },
      },
    },
    {
      drawn: { outside: 'garden' },
      kind: {
        id: 'garden', tags: ['garden', 'green'], size: { w: 4, d: 3, h: 0.3 }, solid: false, place: { layer: 0, stand: 'floor' },
        offers: [{ activity: 'tend the garden', minutes: 45, satisfies: { chores: 0.5 }, spots: [{ x: 0, z: 1.8, posture: 'kneel' }] }],
        words: { noun: 'garden', also: ['vegetable patch', 'beds'] },
      },
    },

    // ---- the household ----
    {
      drawn: { inside: 'bed' },
      kind: {
        id: 'bed', extends: 'furniture', tags: ['bed'], size: { w: 2, d: 1, h: 0.55 }, place: { layer: 1, stand: 'wall', corner: true, far: [{ tags: 'hot', beyond: 1.5 }] },
        // Its long side is its front: one gets in from it, and lies along it.
        offers: [{ activity: 'sleep', minutes: 480, satisfies: { sleep: 1, rest: 1 }, spots: [{ x: 0, z: 0.25, posture: 'lie', yaw: Math.PI / 2 }] }],
        words: { noun: 'bed' },
      },
    },
    {
      drawn: { inside: 'bed' },
      kind: {
        id: 'cot', extends: 'bed', size: { w: 1.8, d: 0.8, h: 0.45 }, place: { layer: 1, stand: 'wall', corner: true, far: [{ tags: 'hot', beyond: 1.5 }, { tags: 'bed', beyond: 0.5 }, { tags: 'door', beyond: 2.5 }] },
        words: { noun: 'bed', adjectives: ['narrow'], also: ['cot'] },
      },
    },
    {
      drawn: { inside: 'chest' },
      kind: { id: 'chest', extends: 'furniture', tags: ['chest', 'store'], size: { w: 0.9, d: 0.5, h: 0.5 }, place: { layer: 1, stand: 'wall', near: [{ tags: 'bed', within: 1.5 }] }, words: { noun: 'chest', also: ['trunk'] } },
    },
    {
      drawn: { inside: 'table' },
      kind: {
        id: 'table', extends: 'furniture', tags: ['top', 'table'], size: { w: 1.2, d: 0.75, h: 0.75 }, surfaces: [{ height: 0.75 }],
        place: { layer: 1, stand: 'floor', front: 0.7, far: [{ tags: 'hot', beyond: 1 }, { tags: 'door', beyond: 0.6 }] },
        offers: [
          { activity: 'eat', minutes: 25, satisfies: { hunger: 0.8, company: 0.2 }, spots: [before(0.65, -0.3), before(0.65, 0.3)] },
          // Work for the hands at the table when it rains: mending, shelling beans, sorting nails.
          { activity: 'mend', minutes: 40, satisfies: { work: 0.1 }, spots: [before(0.65, -0.3), before(0.65, 0.3)] },
        ],
        words: { noun: 'table', adjectives: ['plain'] },
      },
    },
    {
      drawn: { inside: 'bench' },
      kind: { id: 'stool', extends: 'seat', size: { w: 0.4, d: 0.4, h: 0.45 }, place: { layer: 1, stand: { around: 'table', gap: 0.12 } }, words: { noun: 'stool' } },
    },
    {
      drawn: { inside: 'shelf' },
      kind: { id: 'shelf', extends: 'furniture', tags: ['shelf', 'store'], size: { w: 1.2, d: 0.35, h: 1.6 }, surfaces: [{ height: 0.8 }, { height: 1.5 }], place: { layer: 1, stand: 'wall', far: [{ tags: 'hot', beyond: 0.8 }] }, words: { noun: 'shelves', plural: 'shelves' } },
    },
    {
      drawn: { outside: 'bench' },
      kind: {
        id: 'door-bench', extends: 'seat', tags: ['outdoors'], size: { w: 1.4, d: 0.4, h: 0.45 }, place: { layer: 1, stand: 'floor' },
        offers: [{ activity: 'sit', satisfies: { rest: 0.3, company: 0.1 }, minutes: 20, open: true, spots: [{ x: -0.35, z: 0.3, posture: 'sit', yaw: Math.PI }, { x: 0.35, z: 0.3, posture: 'sit', yaw: Math.PI }] }],
        words: { noun: 'bench' },
      },
    },
  ],
  fittings: {
    inside: { forge: 'forge', anvil: 'anvil', tub: 'quench-tub', bed: 'bed', chest: 'chest' },
    outside: { anvil: 'yard-anvil', quench: 'yard-quench', woodpile: 'woodpile', garden: 'garden', bench: 'door-bench' },
  },
  furnish: {
    // The smith's daughter's bed, the table they eat at and its stools, shelves for what a household keeps.
    smithy: [
      { kind: 'cot' },
      { kind: 'table' },
      { kind: 'stool', count: 2, per: 'table' },
      { kind: 'shelf' },
    ],
  },
};
