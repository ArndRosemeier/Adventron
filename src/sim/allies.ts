/**
 * Those out with the hero in a fight (plan 4c, D65): each one who came along is a body of a den of their own (sim/creatures.ts),
 * of the town's side (the watch's faction: against the lawless, the dead and beasts of prey), and joins any fight near the
 * hero. They go for a foe who fights the hero or one of them (of any kind), or for the one the hero goes for; they strike it, take its blows,
 * and are knocked down, never killed (the den's mercy). At ease each stands where the person's body is (the people's day draws
 * them beside the hero); in the fray the body goes where theirs goes (app/residents.ts). Nobody is placed for the hero: only
 * those who said yes to coming along are here, and they are the people themselves. Pure.
 */
import { deriveSeed } from '@futuremagic/core';
import type { CreatureDef, SettingModule } from '../setting/contract';
import type { Strike } from './combat';
import { Den, type Creature, type Quarry } from './creatures';
import { opposed } from './factions';
import { OpenGround, type Land } from './wild';

/** One out with the hero, where their body stands now. */
export interface Companion {
  readonly id: string;
  readonly name: string;
  /** An adventurer (armed, practised): they fight as the watch does; anyone else as a townsman takes up what they hold. */
  readonly adventures: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** What befell one of them (`id`: the person) in a fight. */
export type AllyEvent =
  /** A foe's blow on them, landed or not. */
  | { readonly kind: 'bitten'; readonly id: string; readonly who: Creature; readonly by: Creature; readonly strike: Strike }
  /** They swing at their foe. */
  | { readonly kind: 'swing'; readonly id: string; readonly who: Creature }
  /** Knocked down by `by`: they lie a while, and get up hurt. */
  | { readonly kind: 'down'; readonly id: string; readonly who: Creature; readonly by: Creature }
  | { readonly kind: 'up'; readonly id: string; readonly who: Creature }
  /** The fight they stood in is over, and nobody near fights on: won. */
  | { readonly kind: 'won'; readonly id: string; readonly who: Creature };

/** The body kind of one out with the hero (person `id`), and whether a body is one of those. */
const ALLY_KIND = 'ally:';
export const isAllyBody = (c: Pick<Creature, 'def'>): boolean => c.def.id.startsWith(ALLY_KIND);

/** Their side (D65): the town's own. */
export const ALLY_FACTION = 'watch';
/** A foe this near the hero (m) is one they join the fight against. */
export const JOIN = 16;
/** A foe chased this far from the hero (m) is let go, and they come back to them. */
const LEASH = 30;
/** Foes in these states fight nobody. */
const GIVEN_UP: ReadonlySet<string> = new Set(['dead', 'down', 'flee', 'meek', 'beg']);
/** At ease: they stand where their body is. */
const AT_EASE: ReadonlySet<string> = new Set(['idle', 'alert', 'home']);

/**
 * What they fight like: the watch's hand (the setting's kind), a hatchet for its sword; one who adventures, practised, a
 * little the harder (prowess, health). A townsman's billhook (2 to 6) did about 25 in 50 s against three bandits: it
 * turned no fight, and the town's advice to take a friend along was hollow again.
 */
const KIND = 'watchman';
const PRACTISED = { prowess: 6, health: 8 };

export class Allies {
  /** Each one's den, by person id. */
  private readonly dens = new Map<string, Den>();
  /** Who each body is (the person's id). */
  private readonly who = new Map<Creature, string>();
  /** Those who struck or were struck since the fight they are in began. */
  private readonly fought = new Set<string>();

  constructor(private readonly land: Land, private readonly setting: Pick<SettingModule, 'creatures' | 'factions' | 'aggro' | 'growth'>, private readonly seed: number) {}

  /** Their dens: beside the foes' on the land, so the foes see and fight them. */
  get fighters(): readonly Den[] { return [...this.dens.values()]; }

  /** The body of person `id` (none: not out with the hero, or the setting has no kind for them). */
  fighterOf(id: string): Creature | undefined { return this.dens.get(id)?.creatures[0]; }

  /** Is `c` one of them? */
  isAlly(c: Creature): boolean { return this.who.has(c); }

  /**
   * One step: those out with the hero now (`list`), the hero, the foes' dens about, and the foe the hero goes for (`aim`). At
   * ease they stand where their bodies are and look for a fight to join; in one they fight it out (the den's brawl).
   */
  fightBeside(dt: number, list: readonly Companion[], hero: { readonly x: number; readonly y: number; readonly z: number; readonly alive: boolean }, foes: readonly Den[], aim: Creature | null): AllyEvent[] {
    this.muster(list);
    const out: AllyEvent[] = [], mine = this.fighters;
    const q: Quarry = { x: hero.x, y: hero.y, z: hero.z, noise: 0, light: 0, alive: hero.alive, guard: { defence: 0, armour: 0 } };
    for (const p of list) {
      const den = this.dens.get(p.id), c = den?.creatures[0];
      if (!den || !c) continue;
      den.neighbours = [...foes, ...mine.filter((d) => d !== den)];
      if (AT_EASE.has(c.state)) {
        Object.assign(c, { x: p.x, y: p.y, z: p.z, path: [], pi: 0 });
        const foe = this.foeNear(c, hero, foes, aim);
        if (foe) den.engage(c, foe);
        else if (this.fought.delete(p.id) && hero.alive) out.push({ kind: 'won', id: p.id, who: c });
      } else if (c.state === 'brawl') {
        const t = c.prey?.c;
        // (One that runs, begs or lies is let be: they stay by the hero and turn to whoever still fights.)
        if (!hero.alive || !t || GIVEN_UP.has(t.state) || Math.hypot(t.x - hero.x, t.z - hero.z) > LEASH || Math.hypot(c.x - hero.x, c.z - hero.z) > LEASH) den.letBe(c);
      }
      for (const e of den.step(dt, q)) {
        if (e.kind === 'bitten' && e.who === c) { this.fought.add(p.id); out.push({ kind: 'bitten', id: p.id, who: c, by: e.by, strike: e.strike }); }
        else if (e.kind === 'swing') { this.fought.add(p.id); out.push({ kind: 'swing', id: p.id, who: c }); }
        else if (e.kind === 'down') { this.fought.delete(p.id); out.push({ kind: 'down', id: p.id, who: c, by: e.by }); }
        else if (e.kind === 'up') out.push({ kind: 'up', id: p.id, who: c });
      }
    }
    return out;
  }

  /** Those gone from the hero's side leave the field; those come along take it (as hurt as they were, if they were here before). */
  private muster(list: readonly Companion[]): void {
    const ids = new Set(list.map((p) => p.id));
    for (const [id, den] of this.dens) if (!ids.has(id)) { this.dens.delete(id); this.who.delete(den.creatures[0]); this.fought.delete(id); }
    for (const p of list) {
      if (this.dens.has(p.id)) continue;
      const def = this.defOf(p);
      if (!def) continue;
      const den = new Den(new OpenGround(this.land, [{ x: p.x, z: p.z, r: 1 }]), [{ creature: def.id, room: 0, def }], [], deriveSeed(this.seed, 'ally', p.id));
      // Beside the hero, never against them: they take no notice of the hero but to keep by them.
      den.peace = true;
      den.feud = (a, b) => opposed(this.setting, a, b);
      den.mercy = () => true;
      den.rules = this.setting;
      Object.assign(den.creatures[0], { x: p.x, y: p.y, z: p.z });
      this.dens.set(p.id, den);
      this.who.set(den.creatures[0], p.id);
    }
  }

  /** The body a person fights as: the setting's kind for them, by their name. */
  private defOf(p: Companion): CreatureDef | null {
    const base = this.setting.creatures.find((d) => d.id === KIND);
    if (!base) return null;
    const { loot: _loot, ...rest } = base, k = p.adventures ? 1 : 0;
    const attacks = base.attacks.map((a, i) => (i ? a : { ...a, name: 'hatchet', prowess: a.prowess + k * PRACTISED.prowess }));
    return { ...rest, id: `${ALLY_KIND}${p.id}`, name: p.name, plural: p.name, proper: true, faction: ALLY_FACTION, morale: 1, health: base.health + k * PRACTISED.health, attacks };
  }

  /**
   * The foe for `c` to go for: of those near the hero (JOIN) at feud with their side, one fighting the hero or one of them,
   * or the one the hero goes for; the nearest to `c`. None: nobody here is in a fight.
   */
  private foeNear(c: Creature, hero: { readonly x: number; readonly z: number }, foes: readonly Den[], aim: Creature | null): { c: Creature; den: Den } | null {
    let best: { c: Creature; den: Den } | null = null, near = Infinity;
    for (const den of foes) for (const o of den.creatures) {
      if (GIVEN_UP.has(o.state) || Math.abs(o.y - c.y) > 3) continue;
      if (Math.hypot(o.x - hero.x, o.z - hero.z) > JOIN) continue;
      // (Whatever goes at the hero or at one of them is fought, of any kind: a spider or a boar no less than a bandit. The
      // one the hero goes for is fought only if it is of a kind their side is against: they do not set on a deer.)
      const fights = o.state === 'fight' || (o.state === 'brawl' && !!o.prey && this.isAlly(o.prey.c)) || (o === aim && opposed(this.setting, ALLY_FACTION, o.def.faction));
      if (!fights) continue;
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d < near) { near = d; best = { c: o, den }; }
    }
    return best;
  }
}
