/**
 * Troubles of the town's people and the inn's notice board (plan 3b). Now and then someone drops a small thing they
 * carry (a purse, a pipe, their keys) on a walk through the streets, and does not notice. It lies where it fell until
 * someone passing sees it: the owner themselves, or another, who picks it up and, being who they are, takes it back to
 * the owner's door or keeps it. The owner misses it when next at home, and pins a notice on the inn's board: a real
 * thing with its author and the day it went up. Whoever reads it knows of the loss (and looks harder where they walk);
 * the owner takes it down once the thing is back, or once they have given it up.
 *
 * All of it is ground truth kept in the things themselves (the lost thing's state, the notice's), so a save holds it,
 * and all of it happens at fixed times (a drop's minute from the seed, the finding grid), so watching or not, and saving
 * and restoring, ends the same. Nothing here is placed for the player: the losses come from the seed and the day.
 * Pure.
 */
import type { Opportunity, Doing } from '@futuremagic/aims';
import type { Community, Happening } from '@futuremagic/mind';
import { hashString, hashToFloat } from '@futuremagic/core';
import { toWorld, type Thing, type Things } from '@futuremagic/things';
import type { InhabitantDef } from '../setting/contract';
import type { Source } from './senses';

/** The chance a person drops one of their things on a given day (unless the setting says otherwise). */
export const LOSE_CHANCE = 1 / 80;
/** A drop falls due at a minute of the day between these hours, on the first walk outdoors after it. */
const LOSE_FROM = 8, LOSE_HOURS = 11, LOSE_UNTIL = 21;
/** Things lying out are looked for on this grid of game minutes. */
export const FIND_STEP = 5;
/** Seen from this far (m) by anyone passing, and by those who know it was lost (they look). */
const SEE = 1.5, LOOKING = 4;
/** Too dark to see a small thing on the ground under this daylight. */
const DARK = 0.15;
/** After this long (minutes) without it, its owner gives a lost thing up. */
const GIVE_UP = 4 * 1440;
/** How much each errand presses (the day weighs it against the rest). */
const URGE = { post: 0.75, return: 0.8, down: 0.6, offer: 0.75 } as const;
/** A house's work is looked over at this minute of the day: this much still waiting (from the night) wants hands. */
const WANT_AT = 10 * 60, BACKLOG = 10;
/** No house takes on more than this many. */
const MOST_HIRED = 2;

/** What a society keeps of its troubles that is not in its things: the calls for hands not yet pinned up. */
export interface TroublesSnapshot {
  readonly wants: Readonly<Record<string, { readonly head: string; readonly tag: string; readonly since: number }>>;
}

/** What troubles need from the society. */
export interface TroubleWorld {
  readonly seed: number;
  readonly things: Things;
  readonly community: Community;
  /** Everyone who lives here, by id. */
  people(): Iterable<{ readonly def: InhabitantDef }>;
  /** Where a person is now, if out in the open (walking or standing in the street) and seen. */
  outdoors(id: string, t: number): { x: number; y: number; z: number; walking: boolean } | null;
  /** The place a person is at now (not on the way to it). */
  placeNow(id: string, t: number): string | null;
  /** The place `id` lives at (`home:<building>`). */
  homeOf(id: string): string;
  light(t: number): number;
  /** The inn's notice board's place to stand at, and the board (none: no inn is open). */
  board(): { readonly thing: Thing; readonly place: string } | null;
  happen(h: Omit<Happening, 'time'>, src: Source, t: number): string[];
  /**
   * The open houses whose own people do the work of a group (`tag`: the inn's staff) that piles up (the mugs to clear):
   * where (`place`, its people's home), who keeps it (`head`), its household, and how much now waits (`backlog`).
   */
  busy(): readonly { readonly place: string; readonly head: string; readonly household: string; readonly tag: string; readonly backlog: number }[];
  /** Who has taken on work they were not born to (the tags they took on), and takes on more. */
  hired(): ReadonlyMap<string, readonly string[]>;
  /** `id` takes on a group's work (`tag`) for a household (and is one of its hands at its things from now on). */
  hire(id: string, tag: string, household: string): void;
  /** What a household's new hand is shown when taken on: what stands in its open house (sight atoms; not what lies on its tables). */
  shown(household: string): readonly Happening['atoms'][number][];
  /** Who belongs to which household. */
  householdOf(id: string): string;
}

const hashU = (...parts: (string | number)[]) => hashToFloat(hashString(parts.join('|')));

export class Troubles {
  /** Every thing ever dropped and every notice pinned, by id (what the things hold, gathered once: the rest are many). */
  private readonly ids: Set<string>;

  /** Calls for hands to pin up, by house (its place). */
  private readonly wants: Map<string, { head: string; tag: string; since: number }>;

  constructor(private readonly w: TroubleWorld, private readonly lose: readonly string[], private readonly notice: string, private readonly chance = LOSE_CHANCE, saved?: TroublesSnapshot) {
    this.wants = new Map(Object.entries(saved?.wants ?? {}).map(([k, v]) => [k, { ...v }]));
    this.ids = new Set(w.things.find({}).filter((x) => x.state.lost !== undefined || (x.kind === notice && x.state.author !== undefined)).map((x) => x.id));
  }

  /** The things dropped and the notices pinned that are still in the world. */
  private ours(): Thing[] {
    const out: Thing[] = [];
    for (const id of this.ids) if (this.w.things.has(id)) out.push(this.w.things.get(id)); else this.ids.delete(id);
    return out;
  }

  /** The times in (from, to] something may happen: the finding grid (drops and finds are looked at on it). */
  times(from: number, to: number): number[] {
    const out: number[] = [];
    for (let t = Math.floor(from / FIND_STEP) * FIND_STEP + FIND_STEP; t <= to; t += FIND_STEP) out.push(t);
    return out;
  }

  /** At grid minute `t`: things dropped that fall due now, and things lying out that someone sees. */
  at(t: number): void {
    if (this.lose.length) { this.drops(t); this.finds(t); }
    const minute = t % 1440;
    if (minute === WANT_AT) this.overworked(t);
    if (minute % 60 === 0) this.takers(t);
  }

  snapshot(): TroublesSnapshot {
    return { wants: Object.fromEntries([...this.wants].sort((a, b) => (a[0] < b[0] ? -1 : 1))) };
  }

  /** Houses whose work waits from the night into the morning: their keeper means to ask for hands. */
  private overworked(t: number): void {
    const hired = this.w.hired();
    for (const h of this.w.busy()) {
      if (h.backlog < BACKLOG || this.wants.has(h.place) || this.notices().some((n) => n.state.wants !== undefined && n.state.about === h.place)) continue;
      let n = 0;
      for (const tags of hired.values()) if (tags.includes(h.household)) n++;
      if (n < MOST_HIRED) this.wants.set(h.place, { head: h.head, tag: h.tag, since: t });
    }
  }

  /** Those who know of a call for hands and are minded to answer it: the first of them goes to offer. */
  private takers(t: number): void {
    const people = [...this.w.people()].map((p) => p.def).sort((a, b) => (a.id < b.id ? -1 : 1)), hired = this.w.hired();
    for (const n of this.notices()) {
      if (n.state.wants === undefined || n.state.taker !== undefined || n.state.settled !== undefined) continue;
      const house = String(n.state.about), tag = String(n.state.wants), household = this.w.householdOf(String(n.state.author));
      for (const d of people) {
        if (this.w.householdOf(d.id) === household || d.tags.includes(tag) || hired.has(d.id) || d.tags.includes('child')) continue;
        if (!this.w.community.beliefs(d.id, { predicate: 'notice_of', args: { notice: n.id } }, t).length) continue;
        // Minded to take it on: the dutiful, the outgoing, the young looking for a place.
        const tr = d.traits, minded = 0.5 * (tr.conscientiousness ?? 0.5) + 0.3 * (tr.extraversion ?? 0.5) + (d.tags.includes('young') ? 0.3 : 0);
        if (hashU(this.w.seed, 'take on', d.id, n.id) >= minded * 0.6) continue;
        this.w.things.setState(n.id, { taker: d.id, house });
        break;
      }
    }
  }

  private drops(t: number): void {
    const day = Math.floor(t / 1440), minute = t - day * 1440;
    if (minute < LOSE_FROM * 60 || minute > LOSE_UNTIL * 60) return;
    for (const p of this.w.people()) {
      const id = p.def.id, thing = lostId(id, day);
      if (hashU(this.w.seed, 'lose', id, day) >= this.chance || this.w.things.has(thing)) continue;
      if (minute < LOSE_FROM * 60 + hashU(this.w.seed, 'lose when', id, day) * LOSE_HOURS * 60) continue;
      const at = this.w.outdoors(id, t);
      if (!at || !at.walking) continue;
      const kind = this.lose[Math.floor(hashU(this.w.seed, 'lose what', id, day) * this.lose.length) % this.lose.length];
      this.drop(thing, kind, id, at, hashU(this.w.seed, 'lose yaw', id, day) * Math.PI * 2, t);
    }
  }

  private finds(t: number): void {
    const lying = this.lying();
    if (!lying.length || this.w.light(t) < DARK) return;
    const people = [...this.w.people()].map((p) => p.def).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const thing of lying) {
      // (Not as it falls: nobody saw it go.)
      if (thing.state.lost === t) continue;
      let best: { def: InhabitantDef; d: number } | null = null;
      for (const def of people) {
        const at = this.w.outdoors(def.id, t);
        if (!at) continue;
        const d = Math.hypot(at.x - thing.x, at.z - thing.z);
        const reach = (def.id === thing.owner ? thing.state.known !== undefined : this.knowsLost(def.id, thing.id, t)) ? LOOKING : SEE;
        if (d <= reach && (!best || d < best.d)) best = { def, d };
      }
      if (best) this.pickUp(thing, best.def, t);
    }
  }

  /** Thing `id` (a `kind` of `owner`'s) falls where they are, unseen: lost from now. */
  drop(id: string, kind: string, owner: string, at: { x: number; y: number; z: number }, yaw: number, t: number): Thing {
    this.ids.add(id);
    return this.w.things.create(kind, { id, x: at.x, y: at.y, z: at.z, yaw, owner, state: { lost: t } });
  }

  /** Lost things lying out (dropped, not picked up). */
  lying(): Thing[] {
    return this.ours().filter((x) => x.state.lost !== undefined && x.state.holder === undefined);
  }

  private knowsLost(id: string, thing: string, t: number): boolean {
    return this.w.community.beliefs(id, { predicate: 'lost', args: { thing } }, t).some((b) => b.atom.polarity !== false);
  }

  private pickUp(thing: Thing, def: InhabitantDef, t: number): void {
    const owner = thing.owner!;
    const src: Source = { x: thing.x, y: thing.y + 0.5, z: thing.z, loud: 0.5 };
    this.w.happen({ id: `found:${thing.id}`, atoms: [{ predicate: 'found', args: { thing: thing.id, who: def.id, owner } }], place: 'town', kind: 'found' } as Omit<Happening, 'time'>, src, t);
    if (def.id === owner) { this.back(thing.id, t, true); return; }
    // Whose it is shows (a purse is known by its stitching, keys by their ring): the finder takes it back or keeps it.
    const honest = ((def.traits.agreeableness ?? 0.5) + (def.traits.conscientiousness ?? 0.5)) / 2;
    const keep = hashU(this.w.seed, 'keep', def.id, thing.id) > Math.min(1, honest * 1.4) ? 1 : 0;
    this.w.things.setState(thing.id, { holder: def.id, keep });
  }

  /**
   * Thing `id` is back with its owner (they picked it up, or it was brought to their door): in their keeping again, out
   * of sight (it stays in the world, so the day it was dropped is not dropped again).
   */
  private back(id: string, t: number, theyKnow: boolean): void {
    this.w.things.setState(id, { holder: this.w.things.get(id).owner!, back: t });
    if (theyKnow) this.told(id, t);
  }

  /** The owner of thing `id` has it back and knows it: no longer lost to them, and their notice for it is done with. */
  private told(id: string, t: number): void {
    const x = this.w.things.get(id), owner = x.owner!;
    this.w.things.setState(id, { told: t });
    if (x.state.known !== undefined) {
      this.w.community.record({ id: `back:${id}`, time: t, atoms: [{ predicate: 'lost', args: { thing: id, owner }, polarity: false }], kind: 'back', place: this.w.homeOf(owner), salience: 0.3 });
      this.w.community.witness(owner, `back:${id}`, { sense: 'sight', time: t });
    }
    for (const n of this.notices()) if (n.state.about === id && n.state.settled === undefined) this.w.things.setState(n.id, { settled: t });
  }

  notices(): Thing[] {
    return this.ours().filter((x) => x.kind === this.notice);
  }

  /** Someone began what they do at `d` at time `t`: at home, they miss what they lost and learn what came back. */
  started(id: string, d: Doing, t: number): void {
    if (d.place !== this.w.homeOf(id)) return;
    for (const x of this.ours().filter((x) => x.owner === id && x.state.lost !== undefined)) {
      if (x.state.lost === undefined || x.state.known !== undefined || x.state.holder === id) continue;
      this.w.things.setState(x.id, { known: t });
      this.w.community.record({ id: `lost:${x.id}`, time: t, atoms: [{ predicate: 'lost', args: { thing: x.id, owner: id } }], kind: 'lost', place: this.w.homeOf(id), salience: 0.4 });
      this.w.community.witness(id, `lost:${x.id}`, { sense: 'sight', time: t });
    }
    for (const x of this.ours().filter((x) => x.owner === id && x.state.lost !== undefined)) if (x.state.back !== undefined && x.state.told === undefined) this.told(x.id, t);
    // Long gone: they give it up.
    for (const n of this.notices()) {
      if (n.state.author !== id || n.state.settled !== undefined || t - Number(n.state.posted) < GIVE_UP) continue;
      this.w.things.setState(n.id, { settled: t, given: 1 });
      if (n.state.wants === undefined) this.w.things.setState(String(n.state.about), { given: t });
    }
  }

  /** The errands `id` has now: a notice to post or take down, a found thing to take back. */
  errands(id: string): Opportunity[] {
    const out: Opportunity[] = [], board = this.w.board();
    // (Their own losses are goals now, weighed by who they are: src/people/goals.ts, `lostOf`, `post`.)
    if (board) for (const n of this.notices()) {
      if (n.state.author === id && n.state.settled !== undefined) out.push({ activity: 'errand', place: board.place, minutes: 3, data: { act: 'idle', errand: 'down', about: n.id, urge: URGE.down } });
    }
    // A call for hands to pin up, and hands to offer.
    if (board) for (const [house, w] of this.wants) if (w.head === id) out.push({ activity: 'errand', place: board.place, minutes: 8, data: { act: 'idle', errand: 'call', about: house, urge: URGE.post } });
    for (const n of this.notices()) {
      if (n.state.taker === id && n.state.settled === undefined) out.push({ activity: 'errand', place: String(n.state.house), minutes: 10, data: { act: 'talk', errand: 'offer', about: n.id, urge: URGE.offer } });
    }
    for (const x of this.ours().filter((x) => x.state.holder === id && x.owner !== id && x.state.keep === 0)) {
      out.push({ activity: 'errand', place: this.w.homeOf(x.owner!), minutes: 3, data: { act: 'idle', errand: 'return', about: x.id, urge: URGE.return } });
    }
    return out;
  }

  /** An errand done (`errands`). */
  done(id: string, d: Doing, t: number): void {
    const e = d.opportunity.data?.errand, about = String(d.opportunity.data?.about ?? '');
    if (e === 'down' && this.w.things.has(about)) this.w.things.remove(about);
    else if (e === 'call' && this.wants.get(about)?.head === id) this.call(id, about, t);
    else if (e === 'offer' && this.w.things.has(about) && this.w.things.get(about).state.taker === id && this.w.things.get(about).state.settled === undefined) {
      // Taken on: they are one of the house's hands from now on, and its call is answered.
      const n = this.w.things.get(about);
      this.w.hire(id, String(n.state.wants), this.w.householdOf(String(n.state.author)));
      this.w.things.setState(n.id, { settled: t });
      // (Shown round: the house's things are theirs to see to now.)
      const household = this.w.householdOf(String(n.state.author));
      this.w.community.record({ id: `hired:${n.id}`, time: t, atoms: [{ predicate: 'works_at', args: { who: id, place: String(n.state.about) } }], kind: 'hired', place: String(n.state.about), salience: 0.3 });
      this.w.community.record({ id: `shown:${n.id}`, time: t, atoms: [...this.w.shown(household)], kind: 'home', place: String(n.state.about), salience: 0.05 });
      this.w.community.witness(id, `shown:${n.id}`, { sense: 'sight', time: t });
      for (const who of [id, String(n.state.author)]) this.w.community.witness(who, `hired:${n.id}`, { sense: 'sight', time: t });
    }
    else if (e === 'return' && this.w.things.has(about) && this.w.things.get(about).state.holder === id && this.w.things.get(about).owner !== id) {
      // Left at the owner's door, or put in their hand if they are in.
      const owner = this.w.things.get(about).owner!;
      this.back(about, t, this.w.placeNow(owner, t) === d.place);
    }
  }

  /** `id` pins up a call for hands for house `place` (where they keep it). */
  private call(id: string, place: string, t: number): void {
    const w = this.wants.get(place)!;
    this.wants.delete(place);
    const n = this.pin(id, `notice:hands:${place}:${Math.floor(t / 1440)}`, { about: place, wants: w.tag }, t);
    this.w.happen({ id: n.id, atoms: [{ predicate: 'notice_of', args: { notice: n.id, author: id, about: place } }, { predicate: 'hands_wanted', args: { place, by: id } }], place: n.area ?? 'inn', kind: 'notice', lasting: true } as Omit<Happening, 'time'>, { x: n.x, y: n.y, z: n.z, loud: 0.3 }, t);
  }

  /** `id` pins notice `nid` on the board, with their name and the day, and `state`. */
  private pin(id: string, nid: string, state: Record<string, string>, t: number): Thing {
    const board = this.w.board()!.thing;
    // Side by side across the board, a row lower when a row is full (its front faces +z of its own frame).
    const already = this.notices().filter((n) => n.on === board.id).length;
    const slot = already % 4, row = Math.floor(already / 4) % 2;
    const [x, z] = toWorld(board.x, board.z, board.yaw, -0.42 + slot * 0.28, 0.11);
    this.ids.add(nid);
    return this.w.things.create(this.notice, {
      id: nid, x, y: board.y + 0.47 - row * 0.36, z, yaw: board.yaw, area: board.area, on: board.id, level: 0, owner: id, state: { author: id, posted: t, ...state },
    });
  }

  /**
   * The things `id` knows are lost and has not given up (they missed them at home and have not had them back), with
   * when they missed each.
   */
  lostOf(id: string): { thing: string; kind: string; known: number }[] {
    return this.ours().filter((x) => x.owner === id && x.state.lost !== undefined && x.state.known !== undefined && x.state.given === undefined && x.state.holder !== id)
      .map((x) => ({ thing: x.id, kind: x.kind, known: Number(x.state.known) }));
  }

  /** Has `id` anything of theirs out of their hands they may know of (lost, or kept by a finder)? Cheap. */
  mindful(id: string): boolean {
    return this.ours().some((x) => x.owner === id && x.state.lost !== undefined && x.state.holder !== id && x.state.given === undefined);
  }

  /** Is a notice up for thing `about`? */
  noticed(about: string): boolean {
    return this.notices().some((n) => n.state.about === about);
  }

  /** `id` pins a notice for their lost thing `about` (a goal's step): false if it cannot or need not go up. */
  postFor(id: string, about: string, t: number): boolean {
    if (!this.w.board() || !this.w.things.has(about) || this.w.things.get(about).state.holder === id || this.noticed(about)) return false;
    this.post(id, about, t);
    return true;
  }

  /** Thing `id` lying out within `reach` m of `way` (x, z pairs): where it lies, else null. */
  lyingBy(id: string, way: readonly number[], reach: number): Thing | null {
    const x = this.lying().find((l) => l.id === id);
    if (!x) return null;
    for (let i = 2; i < way.length; i += 2) {
      const ax = way[i - 2], az = way[i - 1], sx = way[i] - ax, sz = way[i + 1] - az, L2 = sx * sx + sz * sz;
      const u = L2 > 0 ? Math.max(0, Math.min(1, ((x.x - ax) * sx + (x.z - az) * sz) / L2)) : 0;
      if (Math.hypot(ax + sx * u - x.x, az + sz * u - x.z) <= reach) return x;
    }
    return null;
  }

  /** Its owner, looking for it, picks thing `id` up. */
  recover(id: string, owner: InhabitantDef, t: number): void {
    this.pickUp(this.w.things.get(id), owner, t);
  }

  /** Whoever kept thing `id` gives it back into its owner's hands. */
  giveBack(id: string, t: number): void {
    this.back(id, t, true);
  }

  /** `id` pins a notice for their lost thing `about` on the board. */
  private post(id: string, about: string, t: number): void {
    const n = this.pin(id, `notice:${about}`, { about, what: this.w.things.get(about).kind }, t);
    const src: Source = { x: n.x, y: n.y, z: n.z, loud: 0.3 };
    this.w.happen({ id: `notice:${about}`, atoms: [
      { predicate: 'notice_of', args: { notice: n.id, author: id, about } },
      { predicate: 'lost', args: { thing: about, owner: id } },
    ], place: n.area ?? 'inn', kind: 'notice', lasting: true } as Omit<Happening, 'time'>, src, t);
  }

  /** `id` read the notices on the board. */
  read(id: string, t: number): void {
    for (const n of this.notices()) this.w.community.witness(id, n.id, { sense: 'sight', time: t });
  }
}

/** The id of what `person` dropped on `day`. */
export const lostId = (person: string, day: number) => `lost:${person}:${day}`;
