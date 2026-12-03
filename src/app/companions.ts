/**
 * Those out with the hero, in the game's fights (plan 4c, D65): each one who came along (Society.askAlong) fights beside the
 * hero as a body of sim/allies.ts, drawn as themselves (their own person's body, app/residents.ts `inFray`): they run at the
 * foe, strike it with a hatchet in hand, reel from its blows and go down under them, get up hurt and go home to mend (party.ts:
 * one leaves for a wound). Their blows and falls are heard where they happen and written in the combat log.
 */
import { yawTowards } from '../game/walker';
import type { SettingModule } from '../setting/contract';
import { Allies, type AllyEvent } from '../sim/allies';
import type { Creature, Den } from '../sim/creatures';
import type { Land } from '../sim/wild';
import type { AlliesStep, FightCue } from './encounter';
import type { PeopleNear } from './peopleNear';
import type { Fray, ResidentBodies } from './residents';

/** A blow that lands pushes the body this hard (a plain blow 1); a hard one harder. */
const REEL = 0.8, REEL_HARD = 1.2;

export class Companions implements AlliesStep {
  private readonly allies: Allies;
  /** What kind of foe knocked each down (said when they get up and go home). */
  private readonly downBy = new Map<string, string>();

  constructor(
    land: Land,
    setting: Pick<SettingModule, 'creatures' | 'factions' | 'aggro' | 'growth'>,
    seed: number,
    private readonly people: PeopleNear,
    private readonly bodies: ResidentBodies | null,
    private readonly hero: () => { readonly x: number; readonly y: number; readonly z: number; readonly alive: boolean },
    /** Game minutes now. */
    private readonly clock: () => number,
    private readonly cue: (c: FightCue) => void,
  ) {
    this.allies = new Allies(land, setting, seed);
    people.fray = (id) => this.fray(id);
  }

  get fighters(): readonly Den[] { return this.allies.fighters; }

  fightBeside(dt: number, foes: readonly Den[], aim: Creature | null): void {
    for (const e of this.allies.fightBeside(dt, this.people.companions(), this.hero(), foes, aim)) this.befell(e);
  }

  /** Each one beside the hero as the fight has them (for checks): who, where their fighting body is and what it does, and where their person stands. */
  get report(): { id: string; state: string; act: string; health: number; x: number; z: number; prey: string | null; at: { x: number; z: number } | null; told: unknown; hero: { x: number; z: number } }[] {
    return this.people.companions().map((p) => {
      const c = this.allies.fighterOf(p.id);
      return { id: p.id, state: c?.state ?? 'none', act: c?.act ?? '', health: c ? Math.round(c.health) : 0, x: c?.x ?? NaN, z: c?.z ?? NaN, prey: c?.prey ? `${c.prey.c.def.name}:${c.prey.c.state}` : null, at: { x: p.x, z: p.z }, told: this.people.company()?.toldBody.get(p.id) ?? null, hero: { x: Math.round(this.hero().x), z: Math.round(this.hero().z) } };
    });
  }

  /** Where person `id` fights now (null: they are at ease beside the hero). */
  private fray(id: string): Fray | null {
    const c = this.allies.fighterOf(id);
    if (!c || (c.state !== 'brawl' && c.state !== 'down')) return null;
    const foe = c.prey?.c;
    return {
      x: c.x, y: c.y, z: c.z, yaw: yawTowards(Math.cos(c.dir), Math.sin(c.dir)),
      close: c.close || c.act === 'swing', down: c.state === 'down',
      foe: foe ? { x: foe.x, y: foe.y, z: foe.z } : null,
    };
  }

  private befell(e: AllyEvent): void {
    switch (e.kind) {
      case 'bitten': {
        this.cue({ kind: 'bitten', who: e.who, by: e.by, strike: e.strike });
        if (e.strike.outcome !== 'miss' && e.strike.damage > 0) this.bodies?.blowTo?.(e.id, e.who.x - e.by.x, e.who.z - e.by.z, e.strike.outcome === 'crit' ? REEL_HARD : REEL);
        break;
      }
      case 'swing': this.cue({ kind: 'swing', who: e.who }); break;
      case 'down':
        this.downBy.set(e.id, e.by.def.name);
        this.cue({ kind: 'felled', who: e.who, by: e.by });
        this.bodies?.fell?.(e.id, false);
        break;
      case 'won': this.people.won(e.id, this.clock()); break;
      case 'up':
        this.bodies?.rose?.(e.id);
        this.people.wounded(e.id, this.downBy.get(e.id) ?? 'foe', this.clock());
        this.downBy.delete(e.id);
        break;
    }
  }
}
