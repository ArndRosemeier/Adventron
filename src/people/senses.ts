/**
 * The people's senses (plan 2c): who perceives a happening, how, and how clearly. A mind never reads the world; what
 * a person knows comes only through here, as witnessed happenings (@futuremagic/mind), so nobody knows what they
 * could not have seen or heard.
 *
 * Sight: within reach (shorter in the dark), along a line no wall cuts (the open smithy's doorway lets the eye out to
 * the street and in to the forge). Hearing: within the sound's own reach, walls muffling it. Pure; the world's walls
 * come in as `clear`.
 */

/** Where a person is, for their senses. */
export interface Sensor {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Asleep: sees nothing, hears only what is loud enough to wake them. */
  readonly asleep?: boolean;
}

/** Where something happens, and how it can be perceived. */
export interface Source {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** It can be seen (a fight, someone passing); default true. */
  readonly seen?: boolean;
  /** How far it carries as sound, m (0: silent; a fight 60, a hammer on an anvil 45, a shout 80). */
  readonly loud?: number;
  /** How big it is to the eye: 1 a person, 3 a brawl, 6 a fire (stretches how far it is made out). Default 1. */
  readonly size?: number;
}

/** What the world tells the senses. */
export interface SenseWorld {
  /** Does nothing stand between the two points at eye height (walls, buildings)? */
  clear(ax: number, az: number, bx: number, bz: number): boolean;
  /** Daylight 0 (dark night) .. 1 (noon). */
  readonly light: number;
}

export interface Percept {
  readonly holder: string;
  readonly sense: 'sight' | 'hearing';
  /** 0..1. */
  readonly clarity: number;
}

/** How far a person is made out by day, and by the darkest night (m). */
export const SIGHT_DAY = 60, SIGHT_NIGHT = 10;
/** A wall takes this much of a sound's reach. */
const MUFFLED = 0.45;
/** A sleeper wakes to a sound only this much nearer than its reach. */
const WAKES = 0.35;

/** How far one sees with `light` (m). */
export function sightReach(light: number): number {
  return SIGHT_NIGHT + (SIGHT_DAY - SIGHT_NIGHT) * Math.min(1, Math.max(0, light)) ** 0.7;
}

/** Who of `sensors` perceives `src`, and how; the clearest sense each. */
export function perceivers(sensors: readonly Sensor[], src: Source, world: SenseWorld): Percept[] {
  const out: Percept[] = [];
  const reach = sightReach(world.light) * Math.sqrt(src.size ?? 1), loud = src.loud ?? 0;
  for (const s of sensors) {
    const d = Math.hypot(s.x - src.x, (s.y - src.y) * 0.5, s.z - src.z);
    let clear: boolean | null = null;
    const isClear = () => (clear ??= d < 0.5 || world.clear(s.x, s.z, src.x, src.z));
    let best: Percept | null = null;
    if (!s.asleep && src.seen !== false && d <= reach && isClear()) {
      best = { holder: s.id, sense: 'sight', clarity: clamp01(1 - (d / reach) ** 2 * 0.8) };
    }
    if (loud > 0) {
      const heard = loud * (isClear() ? 1 : MUFFLED) * (s.asleep ? WAKES : 1);
      if (d <= heard) {
        const c = clamp01((1 - d / heard) * 0.8);
        if (!best || c > best.clarity) best = { holder: s.id, sense: 'hearing', clarity: c };
      }
    }
    if (best && best.clarity > 0.02) out.push(best);
  }
  return out;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
