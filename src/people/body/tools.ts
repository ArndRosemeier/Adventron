/**
 * The things people hold at their work, as data (@futuremagic/body): what each is drawn as (a model of
 * src/render/hero/arms.ts), the hand it is held in and how the hand closes on it; and where things lie at a kind of work
 * place when nobody has them in hand (`RESTS`: the smith's hammer and tongs on the anvil's face, the forge's tongs on
 * its hearth). The body reaches down to them there to take them up and lays them down there again (body.ts); the render
 * side draws them there (src/render/people). Any act names the things it holds by id (acts.ts).
 */
import { type HeldThing, type Point, type RestLayout, type Rests, type ToolRest, restsAt } from '@futuremagic/body';

export { WRIST_OVER_GRIP } from '@futuremagic/body';
export type { HeldThing, RestLayout, Rests, ToolRest } from '@futuremagic/body';

/**
 * A thing held, and whether it hangs from the hand the way the world pulls it (`upright`: a mug, a jug, a basket, a broom
 * keep their own up whatever the wrist does, turned with the body; the number leans its foot forward, rad). Without it
 * the thing turns with the hand (a hammer, an axe).
 */
export interface Held extends HeldThing {
  readonly upright?: number;
  /** Swung from side to side about the hand while held upright (rad either way; a broom sweeping). */
  readonly swing?: number;
  /** Worn round the wrist, not held in the grip (bonds): on the hand bone's head, along its length. */
  readonly wrist?: true;
}

/** Everything held, by id. */
export const THINGS: Readonly<Record<string, Held>> = Object.fromEntries(([
  { id: 'hammer', model: 'hammer', hand: 'right' },
  { id: 'tongs', model: 'tongs', hand: 'left' },
  { id: 'axe', model: 'hatchet', hand: 'right' },
  { id: 'mug', model: 'mug', hand: 'right', upright: 0 },
  { id: 'jug', model: 'jug', hand: 'right', upright: 0 },
  { id: 'broom', model: 'broom', hand: 'right', upright: 0.4, swing: 0.35 },
  { id: 'brush', model: 'brush', hand: 'right', upright: 0 },
  { id: 'basket', model: 'basket', hand: 'left', upright: 0 },
  // Rope bound round the wrists, one coil on each (anyone bound: held by raiders, a thief taken), the hands half closed.
  { id: 'bonds', model: 'bonds', hand: 'right', close: 0.5, wrist: true },
  { id: 'bonds.left', model: 'bonds', hand: 'left', close: 0.5, wrist: true },
] as Held[]).map((t) => [t.id, t]));

/** How deep a forge's hearth is, from the smith's side to the wall (m; the setting's forge, homes.ts). */
export const FORGE_DEPTH = 1.2;

/**
 * Where things lie at a kind of work place, in the frame of the one standing at it ([right, ahead, up] of the middle of
 * its top). On an anvil, both on the near half of the face within the smith's reach: the hammer at his right along the
 * face, its head (as thick as wide, 4.2 cm) on its side towards the middle; the tongs flat at his left (their reins and
 * bar 2.2 cm thick at most), the bar in their jaws towards the middle. On a forge, the tongs on the hearth at his left,
 * the jaws in towards the fire and the reins out over the near edge to his hand.
 */
export const RESTS: Readonly<Record<string, RestLayout>> = {
  anvil: {
    right: { thing: 'hammer', at: [0.22, -0.12, 0.021], x: 'up', y: 'left' },
    left: { thing: 'tongs', at: [-0.22, -0.1, 0.011], x: 'back', y: 'right' },
  },
  forge: { left: { thing: 'tongs', at: [-0.3, -0.06 - FORGE_DEPTH / 2, 0.011], x: 'right', y: 'ahead' } },
};

/** Where the things of work place `kind` lie (`spot` where one stands before it, `work` the middle of its top); none for an unknown kind. */
export function restsOf(kind: string, spot: { readonly x: number; readonly z: number }, work: Point): Rests {
  const l = RESTS[kind];
  return l ? restsAt(l, spot, work) : { right: null, left: null };
}

/** The hammer and tongs lying on an anvil (`spot` before it, `work` the middle of its face). */
export function anvilTools(spot: { readonly x: number; readonly z: number }, work: Point): { hammer: ToolRest; tongs: ToolRest } {
  const r = restsOf('anvil', spot, work);
  return { hammer: r.right!, tongs: r.left! };
}

/** The forge's tongs, lying on its hearth at the smith's left. */
export function forgeTongs(spot: { readonly x: number; readonly z: number }, work: Point): ToolRest {
  return restsOf('forge', spot, work).left!;
}
