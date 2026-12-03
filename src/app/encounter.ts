/**
 * A fight where the hero is (plan 11.2, D13): down in a cellar, or out on the land with a band of the
 * wild (sim/wild.ts); its `Arena` says which. Each frame the hero's pose goes to the delve, its events
 * become notes, the HUD's moments and the hero's blows; Tab and a click pick a target, the action bar's
 * keys use abilities; G searches the fallen and opens chests (the hero kneels to it, a chest's lid lifts). Falling ends
 * as the game's mode says (game/death.ts). Only one encounter plays at a time (`stepEncounters`); the others rest.
 */
import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { SettingModule } from '../setting/contract';
import { keepApart, radiusOf, type Creature, type Den } from '../sim/creatures';
import type { Delve, Lootable } from '../game/delve';
import type { Fight, FightEvent, HeroPose } from '../game/fight';
import type { Con } from '../sim/aggro';
import { POTION } from '../game/actionBar';
import type { Character } from '../game/character';
import type { RecipeEvent, Recipes } from '../game/recipe';
import type { SpellFrame } from './spellView';
import { defOf, type Item, type Loot } from '../game/items';
import type { Bindings } from '../input/controls';
import { onClick } from '../input/keys';
import type { Deed } from '../game/controls';
import type { CreatureView } from '../render/dungeon/CreatureView';
import { joltOf } from '../render/jolt';
import { cap, fill } from '../game/words';
import { foeCry } from '../game/foeSpeech';
import type { FightHud } from './fightHud';
import { OVER_HEAD } from './speech';
import type { Notes } from './notes';
import type { Player } from './player';
import { SearchKneel } from './searchKneel';
import type { Fallen } from './fallen';
import { yawTowards } from '../game/walker';

export interface FightHost {
  readonly bindings: Bindings;
  /** A dialog is open (keys are the dialog's). */
  readonly blocked: boolean;
  /**
   * Fallen and the wards gone dark (game/death.ts): in classic mode the hero is carried off, wakes and this
   * is the waking line; in roguelike mode the hero's tale ends (null) and they stay down.
   */
  wake(): string | null;
  /** Hold the hero still (fallen) or let go. */
  still(on: boolean): void;
  /** What the hero holds changed. */
  armed(): void;
  /** The hero killed one of this faction (D65): standing with it and with its foes moves. */
  slain(faction: string): void;
  /** Someone down there speaks (a foe's cry): a bubble over them while `at` gives where (null: gone). */
  say(text: string, at: () => { x: number; y: number; z: number } | null): void;
}

/** Where an encounter is: a cellar, a band's ground. */
export interface Arena {
  /** The hero is in it (down in the cellar; out near the band). */
  readonly inside: boolean;
  /** Its creatures are drawn (a cellar's while the hero is down; a band's while it is awake). */
  readonly shown: boolean;
  /** Walls all round (a cellar): the fight's HUD stays up while the hero is in it; out on the land only while it matters. */
  readonly enclosed: boolean;
  /** As the HUD names it ('this cellar'). */
  readonly place: string;
  /** Who it is, for what the hero does to it once (the wild group's territory id, the dungeon's id); none: its place stands for it. */
  readonly id?: string;
  /** Its danger (D29: from who lives there). */
  readonly danger: number;
}


/**
 * What happened in the cellar, for sound and music (each fight event, plus the moments around the fight):
 * `who` carries the creature (its def, and x/y/z in the world) for placing a sound.
 */
export type FightCue =
  | FightEvent
  | { readonly kind: 'down' | 'up' }
  | { readonly kind: 'battle'; readonly on: boolean }
  | { readonly kind: 'quiet' }
  /** The band beaten (dead, cowed or run off): the deed's experience. */
  | { readonly kind: 'routed'; readonly xp: number }
  | { readonly kind: 'found'; readonly loot: Loot }
  | { readonly kind: 'woke' }
  | { readonly kind: 'paid'; readonly coins: number }
  /** One out with the hero knocked down by a foe (they get up hurt, and go home). */
  | { readonly kind: 'felled'; readonly who: Creature; readonly by: Creature };

/** Those out with the hero (sim/allies.ts), as the frame's fights step them: beside the foes on the land, joining the fight near the hero. */
export interface AlliesStep {
  readonly fighters: readonly Den[];
  /** One step against the foes' dens about (`foes`), the hero going for `aim`. */
  fightBeside(dt: number, foes: readonly Den[], aim: Creature | null): void;
}

/** What G does to what is near, as the HUD offers it. */
const PROMPT: Record<Lootable['kind'], string> = { body: 'Search', hoard: 'Search' };

export class Encounter {
  /** Hears every cue (the game's sound sets it); nothing listens by default. */
  onCue: (cue: FightCue) => void = () => {};
  /** A chest's lid lifted by k (0 shut, 1 open): its view sets it (a cellar's); nothing by default. */
  onLid: (hoard: number, k: number) => void = () => {};
  /** The hero kneeling to search (null: not searching). */
  private kneel: SearchKneel | null = null;

  /** Is the hero kneeling to search here now? */
  get kneeling(): boolean { return this.kneel !== null; }
  private wasInside = false;
  private quietSaid = false;
  /** Its dwellers were replaced by new ones (a move-in): it no longer plays. */
  retired = false;
  private wasFighting = 0;
  private near: Lootable | null = null;
  private readonly ray = new Vector3();
  /** What the hero's spells did since they were last drawn. */
  private readonly spellCues: RecipeEvent[] = [];

  constructor(
    readonly arena: Arena,
    readonly delve: Delve,
    private readonly creatures: CreatureView,
    private readonly hud: FightHud,
    private readonly player: Player,
    private readonly notes: Notes,
    private readonly setting: SettingModule,
    private readonly camera: PerspectiveCamera,
    canvas: HTMLElement,
    private readonly host: FightHost,
  ) {
    this.creatures.group.visible = false;
    // A click (not a drag of the camera) picks what is under the pointer.
    onClick(canvas, (x, y) => { if (this.active) this.click(x, y, canvas); });
  }

  /** It played last frame (it owns the keys, the HUD and the hero's stance). */
  private active = false;

  private get fight() { return this.delve.fight; }
  private get hero() { return this.delve.hero; }

  /** The hero's pose in the creatures' frame. */
  private heroPose(): HeroPose {
    const w = this.player.walker, O = this.creatures.group.position;
    return { x: w.pos.x - O.x, y: w.pos.y - O.y, z: w.pos.z - O.z, yaw: w.yaw, speed: w.groundSpeed };
  }

  /**
   * A deed from the hero's controls (game/controls.ts): Tab's next target, or a search. A line to say if it cannot
   * be done, or null.
   */
  doDeed(deed: Deed): string | null {
    if (!this.active || !this.hero.alive) return null;
    if (deed.kind === 'target') return this.fight.tab(this.heroPose()) ? null : 'Nothing in sight to fight.';
    if (deed.kind === 'search') return this.search();
    return null;
  }

  /** Its spells for drawing (app/spellView.ts): the runner, the den's frame, the hero in it, what happened. */
  spellFrame(): SpellFrame {
    const O = this.creatures.group.position, me = this.heroPose();
    return { recipes: this.fight.recipes, offset: { x: O.x, y: O.y, z: O.z }, me, yaw: me.yaw, cues: this.spellCues.splice(0) };
  }

  /**
   * Does a walker of radius `r` at (x, z) in the world, feet at `y`, press into one of its living bodies (those
   * shown)? One it already touches where it stands, (ax, az), lets it go.
   */
  pressedBy(x: number, z: number, r: number, y: number, ax: number, az: number, bigger = 0): boolean {
    if (this.retired || !this.arena.shown) return false;
    const O = this.creatures.group.position;
    return this.delve.den.pressedBy(x - O.x, y - O.y, z - O.z, r, ax - O.x, az - O.z, bigger);
  }

  /** It owns the keys and the HUD now (the one playing). */
  get leading(): boolean { return this.active; }

  /** The fight, for the action bar's cooldowns. */
  get fighting(): Fight { return this.fight; }

  /** An ability from the action bar (or the potion's quick slot): a line why not if it cannot be used now. */
  use(id: string): string | null {
    if (!this.hero.alive) return null;
    return id === POTION ? this.fight.drink() : this.fight.use(id);
  }

  private click(x: number, y: number, canvas: HTMLElement): void {
    const r = canvas.getBoundingClientRect();
    this.ray.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    const c = this.creatures.under(this.camera.position, this.ray);
    if (c) this.fight.pick(c);
  }

  /** The hero steps up to what is near, kneels to it (a chest's lid lifts), and what was there comes once the hands are in. */
  private search(): string | null {
    const l = this.near, p = this.player;
    if (!l || this.kneel || p.puppet) return null;
    const O = this.creatures.group.position, w = p.walker;
    const lid = l.kind === 'hoard' && l.hoard.prop ? (k: number) => this.onLid(l.hoard.id, k) : null;
    // A chest is opened from its front.
    const f = l.kind === 'hoard' ? l.hoard.front : undefined;
    this.kneel = new SearchKneel(w.pos, w.yaw, { x: O.x + l.x, z: O.z + l.z }, lid, () => this.found(l), f && { x: O.x + f[0], z: O.z + f[1] });
    p.puppet = this.kneel;
    return null;
  }

  /**
   * Each of its creatures drawn and alive within `r` of (x, z) (world): how high the top of it stands over its feet (m),
   * and how it stands against the hero (D69 con), for the names over their heads.
   */
  creaturesNear(x: number, z: number, r: number, each: (who: Creature, top: number, con: Con, where: () => { x: number; y: number; z: number } | null) => void): void {
    if (this.retired || !this.creatures.group.visible) return;
    const O = this.creatures.group.position;
    for (const c of this.delve.den.creatures) {
      if (c.state === 'dead' || Math.hypot(O.x + c.x - x, O.z + c.z - z) > r) continue;
      each(c, topOf(c), this.fight.con(c), () => (c.state === 'dead' ? null : { x: O.x + c.x, y: O.y + c.y, z: O.z + c.z }));
    }
  }

  /** `text` in a bubble over `who`'s head while they live (the bubble floats OVER_HEAD over the point it is given, so give the feet less that much below the head). */
  private bubble(who: Creature, text: string): void {
    const O = this.creatures.group.position, head = topOf(who) - OVER_HEAD;
    this.creatures.speak(who, text);
    this.host.say(text, () => (who.state === 'dead' ? null : { x: O.x + who.x, y: O.y + who.y + head, z: O.z + who.z }));
  }

  /** A humanoid foe's one cry as it attacks (D69): a bubble over its head, a line picked by who it is and how often its camp has cried. */
  private said = 0;
  private foeCries(who: Creature): void {
    const text = foeCry(this.setting, who.def, who.id, this.said++);
    if (text) this.bubble(who, text);
  }

  /** The hands are in what was searched: what it held, if anything. */
  private found(l: Lootable): void {
    const loot = this.delve.plunder(l);
    if (!loot) return;
    this.takeUp(loot);
  }

  /** The kneel played out (or the hero fell meanwhile): the keys are the player's again. */
  private getUp(): void {
    if (this.kneel && this.player.puppet === this.kneel) this.player.puppet = null;
    this.kneel = null;
  }

  /** A find: its cards, and what is better than what is worn is taken up at once. */
  private takeUp(loot: Loot): void {
    this.hud.showFinds(loot);
    this.onCue({ kind: 'found', loot });
    // What is better is worn at once: it is seen on the hero, and its card says what it is.
    let took = false;
    for (const it of loot.items) if (this.better(it)) { this.hero.equip(it); took = true; }
    if (took) this.host.armed();
  }

  /** Worth wearing instead: the slot is empty, or it is rarer than what is there. */
  private better(it: Item): boolean {
    const d = defOf(this.setting.items, it.def);
    if (!d.slot) return false;
    const now = this.hero.worn[d.slot];
    const rank = ['common', 'uncommon', 'rare', 'legendary'];
    if (!now) return d.kind !== 'weapon' || !this.hero.worn.main;
    return rank.indexOf(it.rarity) > rank.indexOf(now.rarity);
  }

  /** A talk begins: with none of its foes fighting the hero, the target is let go and the hero's arms come down. */
  standDown(): void {
    if (!this.delve.den.fighting.length) this.fight.pick(null);
  }

  /** Not the one playing: its creatures shown or not. */
  rest(): void {
    this.active = false;
    if (this.retired) return;
    this.cueInside();
    this.creatures.group.visible = this.arena.shown;
  }

  private cueInside(): void {
    const inside = this.arena.inside;
    if (inside !== this.wasInside) { this.wasInside = inside; this.onCue({ kind: inside ? 'down' : 'up' }); }
  }

  /**
   * A frame of the hero in its arena. `lead`: the one that owns the keys, the HUD and the hero's stance
   * (others in reach at once, a second band out on the land, still live and strike, but quietly).
   */
  play(dt: number, lead = true): void {
    this.active = lead;
    this.cueInside();
    this.creatures.group.visible = true;
    const pose = this.heroPose();
    if (lead) {
      this.hud.shown = this.arena.enclosed || this.delve.den.fighting.length > 0 || !!this.fight.target || !!this.near || this.hero.health < this.hero.maxHealth || !this.hero.alive;
    }
    // Fallen: the wards go dark, then the hero wakes at the inn (app/fallen.ts sees to that, whoever struck the blow).
    if (!this.hero.alive) {
      this.getUp();
      this.fight.pick(null);
      this.creatures.pose(dt);
      return;
    }
    // Attacking a target close by: the hero turns to it.
    const t = this.fight.target;
    if (lead && this.fight.attacking && t && Math.hypot(t.x - pose.x, t.z - pose.z) < 3.5) {
      const want = yawTowards(t.x - pose.x, t.z - pose.z);
      const w = this.player.walker;
      let d = want - w.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      w.yaw += Math.sign(d) * Math.min(Math.abs(d), 6 * dt);
    }
    for (const e of this.delve.step(dt, pose, lead)) this.event(e);
    const head = this.player.walker.height * 0.9;
    this.creatures.pose(dt, [pose.x, pose.y + head, pose.z]);
    const fighting = this.delve.den.fighting.length;
    if ((this.wasFighting > 0) !== (fighting > 0)) this.onCue({ kind: 'battle', on: fighting > 0 });
    this.wasFighting = fighting;
    // Aura round every creature near in a fight, strong round the hero's target (sim/aura.ts).
    this.creatures.auras(dt, pose, lead ? this.fight.target : null, fighting > 0 || !!this.fight.target);
    if (!this.quietSaid && this.delve.beaten) {
      this.quietSaid = true;
      this.onCue({ kind: 'quiet' });
    }
    // Won (all dead, cowed or routed: a band that runs is beaten as surely as one cut down): the deed counts once.
    const won = `cleared:${this.arena.id ?? this.arena.place}`;
    if (this.delve.den.routed && !this.hero.earned.has(won)) {
      this.hero.earn(won, 'cleared');
      this.onCue({ kind: 'routed', xp: this.setting.growth.deeds.cleared });
    }
    if (!lead) return;
    if (this.kneel?.done) this.getUp();
    this.near = this.kneel ? null : this.delve.within(pose);
    const stance = this.player.stance;
    const swinging = stance.action && this.player.hero ? this.player.hero.clock - stance.action.t0 < stance.action.dur : false;
    this.player.stance = { combat: fighting > 0 || this.fight.attacking, action: swinging ? stance.action : undefined };
    this.hud.follow(this.fight, this.hero, this.near ? `${PROMPT[this.near.kind]} ${this.near.name}` : null, pose);
  }

  /** The hero fell and was carried off: the den gives them up, its fighters go home, and nothing is picked. */
  heroGone(): void {
    this.delve.den.giveUp();
    this.fight.pick(null);
  }

  /** Who fights the hero, and how much danger knows of them (the music's threat, resting). */
  get pressure(): { readonly fighting: number; readonly pressure: number } {
    const den = this.delve.den;
    // At peace (a hold's wardens watching the hero go by) it is no danger.
    if (!this.arena.inside || this.retired || den.peace) return { fighting: 0, pressure: 0 };
    return { fighting: den.fighting.length, pressure: den.alive.filter((c) => c.aware > 0.3).reduce((a, c) => a + c.def.danger, 0) / Math.max(1, this.hero.power) };
  }

  /** How much it wants the hero now (the most pressing one plays). */
  get stir(): number {
    if (this.retired || !this.arena.inside) return -1;
    return this.delve.den.alive.reduce((a, c) => a + c.aware, 0);
  }

  private act(id: string, dur: number): void {
    const h = this.player.hero;
    if (h) this.player.stance = { combat: true, action: { id, t0: h.clock, dur } };
  }

  private event(e: FightEvent): void {
    this.onCue(e);
    const name = (c: Creature) => `the ${c.def.name}`;
    switch (e.kind) {
      case 'struck': {
        this.hud.struck(e.strike.damage, e.strike.outcome);
        if (e.spell) break;
        const w = this.hero.worn.main, shape = w ? defOf(this.setting.items, w.def).weapon?.swing : 'punch';
        this.act(shape === 'punch' ? 'punch' : shape === 'slam' ? 'slam' : e.ability === 'shove' ? 'kick' : 'swing_1h', Math.min(0.9, this.hero.weapon.time * 0.6));
        break;
      }
      case 'hurt':
        if (e.strike.outcome !== 'miss') {
          this.hud.hurt();
          // Knocked back from the blow at once; the whole flinch when not busy with a blow of its own.
          const me = this.heroPose();
          this.player.hero?.struck(me.x - e.by.x, me.z - e.by.z, joltOf(e.strike.outcome));
          if (!this.player.stance.action) this.act('flinch', 0.45);
        }
        break;
      case 'heal': this.hud.healed(); this.act('drink', 1.1); break;
      // Noticed, fleeing, slinking off spared: all seen on the creature, so nothing is said.
      case 'cry': this.foeCries(e.who); break;
      case 'plea': this.notes.say(`“${e.text}”`, 7); break;
      case 'killed':
        if (e.byHero) this.host.slain(e.who.def.faction);
        if (e.loot.items.length || e.loot.coins) this.notes.say(cap(`${name(e.who)} carried something. (${this.host.bindings.search[0].replace(/^Key/, '')} to search)`), 4); break;
      case 'refused': this.notes.say(e.text, 2.5); break;
      case 'recipe': if (this.active) this.spellCues.push(e.event); break;
      case 'worn': if (e.state !== 'new') this.notes.say(fill(this.setting.upkeep.words[e.state], { item: e.item.name.toLowerCase() }), 4); break;
      default: break;
    }
  }
}

/**
 * One frame of every encounter: those the hero is in play (the most stirred leads), the others rest;
 * with none, the hero catches breath and the HUD shows only while they are hurt.
 */
export function stepEncounters(dt: number, all: readonly Encounter[], calm: { readonly allies?: AlliesStep; readonly hero: Character; readonly player: Player; readonly hud: FightHud; readonly alone?: Recipes; readonly notes?: Notes; readonly cues?: RecipeEvent[]; readonly fallen?: Fallen }): void {
  // A fall is seen through whichever fight (if any) dealt it.
  calm.fallen?.seeTo(dt, calm.hero);
  let best: Encounter | null = null;
  // A bird in the hero's place (bird form) is nothing the dwellers fight: every encounter rests meanwhile.
  const flown = !!calm.player.shape?.aloft;
  for (const e of all) if (!flown && e.stir >= 0 && (!best || e.stir > best.stir)) best = e;
  // Out on the land, the bodies of different groups block each other too (cellars have frames of their own).
  const open: Den[] = [];
  for (const e of all) if (!flown && e.stir >= 0 && !e.arena.enclosed) open.push(e.delve.den);
  // (Those out with the hero stand beside them too: the foes see and fight them, and they join the fight.)
  for (const d of open) d.neighbours = [...open.filter((o) => o !== d), ...(calm.allies?.fighters ?? [])];
  const aim = best?.fighting.attacking ? best.fighting.target : null;
  calm.allies?.fightBeside(dt, open, aim);
  for (const e of all) {
    if (flown || e.stir < 0) { e.rest(); e.delve.den.neighbours = []; }
    else e.play(dt, e === best);
  }
  keepApart(open);
  if (best) return;
  // Out of a fight: no fighting stance, but a spell's hands (or any action) play out.
  const act = calm.player.stance.action, h = calm.player.hero;
  calm.player.stance = { combat: false, action: act && h && h.clock - act.t0 < act.dur ? act : undefined };
  const w = calm.player.walker;
  for (const e of calm.alone?.elapse(dt, w.pos, w.groundSpeed) ?? []) {
    calm.cues?.push(e);
    if (e.kind === 'refused' || e.kind === 'broken') calm.notes?.say(e.kind === 'broken' ? e.why : e.text, 2.5);
    else if (e.kind === 'healed' && !e.over) calm.hud.healed();
  }
  calm.hero.recover(dt, false, 0);
  calm.hud.shown = calm.hero.health < calm.hero.maxHealth;
  calm.hud.calm(calm.hero);
}

/** How high the top of a creature stands over its feet (m): a person's height, a beast's back (about twice its girth). */
function topOf(c: Creature): number {
  const b = c.def.body;
  return b.kind === 'humanoid' ? b.height + 0.05 : Math.max(0.35, radiusOf(c.def) * 2.2);
}
