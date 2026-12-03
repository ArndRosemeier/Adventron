/**
 * The town's talk (plan 3d, A8, A12): barks picked by rules (@futuremagic/barks) from what each person believes,
 * feels and does; people talking among themselves, and the hero talking with them, both through Conversations
 * (solarpolis-dialogue): its turn policy and bounded parser, its core answering only from the speaker's own
 * evidence (their mind's beliefs, @futuremagic/mind's bridge), and every word in the speaker's own voice.
 *
 * What people say among themselves is only shown: what they learn from each other is the society's affair
 * (`Community.meet`, the same watched or not, plan 2g), and the news heard in their talk is what that passed on. The hero talking to someone is a happening in the world: they
 * stop to answer, and come to know the hero.
 */
import { Barks } from '@futuremagic/barks';
import { conversationFacts, type Belief, type Telling } from '@futuremagic/mind';
import { deriveSeed } from '@futuremagic/core';
import { assertSemanticAct, createConversationWorld, type Act, type ConversationWorld, type NPCConversation, type PartySession } from 'solarpolis-dialogue';
import { createEnglishResources } from 'solarpolis-dialogue/english';
import type { InhabitantDef, Moment, SayWhen, TalkDef } from '../../setting/contract';
import type { Society } from '../society';
import { PEOPLE_SCHEMA } from '../schema';
import { curveAt } from '@futuremagic/aims';
import { DAYS } from '../day';
import { RAINING, factsOf, type Cue } from './facts';
import { conversationTemperament, fitsMoment, linesFrom, spoken, type Slots } from './voice';
import { adventronEnglish, answer, errand, readings, sentence, type Errand, type Speaking } from './words';
import { settlementName } from '../../world/naming';
import { homeBuilding } from '../../world/places';
import { placeKinds } from '../cast';
import { polyCentroid } from '@futuremagic/settlement';
import { campRisk, type Wild } from '../../world/wilds';

/** A line the hero heard is said again in their hearing only after this many game minutes, if another will do. */
const HEARD_AGAIN = 6 * 60;
/** Someone this near, under the same roof or sky, is in sight (m). */
const IN_SIGHT = 14;
/** Someone known this well (familiarity) is someone to send a stranger to. */
const LEAD_KNOWN = 0.1;
/** The most a camp may be over the hero (campRisk) for one more beside them to make it a fight (a companion is worth about a level or two). */
const MATE_HELPS = 2;
/** Those where word gathers: sent to first. */
const WORD_GATHERS = ['innkeeper', 'reeve', 'elder'];
/** Where someone was seen within this is worth saying (game minutes). */
const SEEN_LATELY = 120;
/** Those this familiar with someone (or tied to them) know their days well enough to guess where they are. */
const KNOWS_THEIR_DAYS = 0.3;
/** How long before a telling a talk about it is set (game minutes): the hearer does not know it yet. */
const BEFORE = 0.01;

/** What people talk about: the predicates with words (the rest, where a bucket stands, is nobody's talk). */
const TALKED = (talk: TalkDef) => Object.keys(talk.claims).filter((p) => PEOPLE_SCHEMA[p]);

/** A line said: who, to whom (if anyone), the words, and the moment it answers. */
export interface Said {
  readonly speaker: string;
  readonly to?: string;
  readonly text: string;
  readonly moment?: SayWhen;
  /** What follows once it is said (a night's sleep after a room is taken): the talk is over. */
  readonly then?: () => void;
  /** Coins they hand the hero with it (a house repaying one of theirs freed). */
  readonly coins?: number;
  /** It tells the hero something they asked after (where someone is, a claim with something in it): worth writing down. */
  readonly told?: boolean;
  /** Where foes keep that it told of: for the hero's map. */
  readonly marks?: readonly TalkMark[];
}

/** A camp told of to the hero (world x, z): what keeps there (plural, "bandits"), and whom they took, if that is why it was told. */
export interface TalkMark {
  readonly x: number;
  readonly z: number;
  readonly what: string;
  readonly took?: string;
}

/** A camp within this of where a raid's taken are held is the one their trail leads to (m). */
const TRAIL = 40;
/** What one talking with the hero may be about and still be free to talk: answering, along with them, or come up to them. */
const AT_HEROS_SIDE = new Set(['greet', 'follow', 'won_beside', 'freed_beside', 'ask_hero', 'thank_hero']);

/**
 * What the hero can have of those who keep a trade for travellers (the game's side, src/game/upkeep.ts): a room at an
 * inn of this town, mending at the smith's. Each says what the keeper answers.
 */
export interface Dealings {
  /** The labels of the hero's asks in a talk. */
  readonly roomTopic: string;
  readonly mendTopic: string;
  /** The hero takes a room at inn `building` of town `town`: the keeper's words, and the night that follows (none: the purse is too light). */
  room(town: string, building: number): { readonly text: string; readonly then?: () => void };
  /** The smith mends what the hero wears, as far as the purse goes: their words. */
  mend(): string;
  /** An innkeeper asked for food or drink: what it costs (with a room). */
  supper(): string;
}

/** A choice the hero can make in a talk: what the hero says, and what it asks. */
export interface Topic {
  readonly label: string;
  readonly act: Act;
  /** Ends the talk. */
  readonly ends?: boolean;
  /**
   * A deed in words, not a question: the hero offers to go after `about` (one taken or missing) or tries to talk them
   * out of going after `about` (their takers, one who wronged them). The answer is what they make of it.
   */
  readonly deed?: { readonly kind: 'help' | 'dissuade' | 'join' | 'part' | 'room' | 'mend' | 'free' | 'tellFreed'; readonly about: string };
}

export class Talks {
  readonly barks: Barks<SayWhen>;
  readonly speaking: Speaking;
  private readonly world: ConversationWorld;
  private readonly entities = new Set<string>();
  private readonly added = new Set<string>();
  private readonly defs: ReadonlyMap<string, InhabitantDef>;
  readonly predicates: string[];
  /** The game minute the current lines are said at (picks and memory read it). */
  now = 0;
  /** Where the hero stands (world x, z), when the game says: whether lines to them may say "come in". */
  heroAt?: () => { readonly x: number; readonly z: number };
  /** How seasoned the hero looks (their level, as the game knows it): what they would make of a camp for them. */
  heroLevel?: () => number;
  /** Are a held one's takers about them at (x, z) (the game says: living foes near)? */
  guardedAt?: (x: number, z: number) => boolean;
  /** What the hero has heard lately (line as written, game minute): another line is said in its place where there is one. */
  private readonly heard = new Map<string, number>();
  /** The line as written that each text said came from. */
  private readonly written = new Map<string, string>();

  /** The hero heard `text` at game minute `t` (each line in it, where a turn of talk strings several together). */
  hear(text: string, t: number): void {
    this.heard.set(this.written.get(text) ?? text, t);
    for (const [said, line] of this.written) if (said !== text && said.length > 3 && text.includes(said)) this.heard.set(line, t);
  }

  constructor(readonly society: Society, readonly talk: TalkDef, readonly seed: number) {
    const defs = new Map<string, InhabitantDef>();
    for (const r of society.residents.values()) defs.set(r.def.id, r.def);
    this.defs = defs;
    this.barks = new Barks(talk.barks, { seed: deriveSeed(seed, 'barks') });
    this.predicates = TALKED(talk);
    this.speaking = this.makeSpeaking();
    const predicates = Object.fromEntries(this.predicates.map((p) => [p, { roles: { ...PEOPLE_SCHEMA[p].roles }, keyRoles: [...PEOPLE_SCHEMA[p].keyRoles] }]));
    this.world = createConversationWorld({
      predicates,
      profiles: [
        ...[...this.defs.values()].map((d) => ({
          id: d.id, temperament: conversationTemperament(d.traits),
          pursuits: (d.voice?.topics ?? []).map((_, i) => `topic${i}`),
        })),
        { id: 'hero', temperament: 'warm' as const },
      ],
    });
    for (const id of [...this.defs.keys(), 'hero']) this.entities.add(id);
  }

  /** The moment person `id` speaks in at game minute `t` (to `to`, if anyone): the hour, the rain, who is out of doors. */
  momentOf(id: string, t: number, to?: string): Moment {
    const s = this.society, w = s.whereabouts(id, t);
    const inside = w.walking ? undefined : s.placeOf(w.view.place).inside;
    const outdoors = inside === undefined;
    let toOutdoors: boolean | undefined;
    if (to === 'hero') { const h = this.heroAt?.(); if (h) toOutdoors = !s.insideAt(h.x, h.z); }
    else if (to && s.residents.has(to)) { const o = s.whereabouts(to, t); toOutdoors = o.walking || s.placeOf(o.view.place).inside === undefined; }
    const inn = w.view.place === 'inn' || (inside !== undefined && s.town.furnished().open.get(inside)?.building.kind === 'inn');
    return { hour: ((t / 60) % 24 + 24) % 24, wet: s.world.rain(w.x, w.z, t) >= RAINING, outdoors, inn, ...(toOutdoors !== undefined ? { toOutdoors } : {}) };
  }

  /** The lines of `def` at `moment` that fit moment `m`, those the hero has not heard lately first (else all of them). */
  private fitting(def: InhabitantDef, moment: SayWhen, m: Moment, t: number): readonly string[] {
    // Their own lines first; once the hero has heard all of those lately (from them or anyone), their temperament's.
    const sources = linesFrom(this.talk, def, moment, (l) => fitsMoment(l, this.talk.fits, m));
    for (const fit of sources) {
      const fresh = fit.filter((l) => { const h = this.heard.get(l); return h === undefined || t - h > HEARD_AGAIN; });
      if (fresh.length) return fresh;
    }
    return sources[0] ?? [];
  }

  /** The words of person `id` at `moment`, slots filled, not said again too soon (recorded as said). */
  lineOf(id: string, moment: SayWhen, slots: Slots & { readonly to?: string; readonly avoid?: string } = {}): string {
    const def = this.defs.get(id);
    const them = slots.them ?? (slots.to ? this.addressOf(id, slots.to) : undefined);
    const m = this.momentOf(id, this.now, slots.to);
    const fitting = def ? this.fitting(def, moment, m, this.now) : [];
    // Not naming the one asked about as a way out ("I can ask Tamsin!" when it is Tamsin who is sought).
    const avoid = slots.avoid;
    const all = avoid && fitting.some((l) => !l.includes(avoid)) ? fitting.filter((l) => !l.includes(avoid)) : fitting;
    // With nobody to name, the lines that need no name ("Aye." rather than "Aye, {them}.").
    const fit = them ? all : all.filter((l) => !l.includes('{them}')).concat(all.filter((l) => l.includes('{them}') && /\w/.test(l.replace(/\{them\}/g, ''))));
    const picked = this.barks.pick(id, fit.length ? fit : all, this.now, moment) ?? '...';
    this.barks.mark(id, picked, this.now);
    const text = spoken(picked, { ...slots, them });
    this.written.set(text, picked);
    return text;
  }

  /**
   * A bark of person `id` at game minute `t`, if the rules give one: prompted by `cue`, with `near` before them. The
   * line is in their voice; `{them}` is whom they face as they would name them.
   */
  /** The camp of `by` that the raiders' trail with `who` led to (followed the morning after as far as anyone dared; the word of it went round with the word of the taking), while they are held. */
  trailOf(who: string, by: string): Wild | null {
    const s = this.society, trail = s.captive(who)?.midst;
    return trail ? s.campsNear(trail.x, trail.z, TRAIL).find((w) => w.foe === by) ?? null : null;
  }

  bark(id: string, t: number, cue: Cue, near?: string): Said | null {
    this.now = t;
    const def = this.defs.get(id);
    if (!def) return null;
    // One held by raiders says nothing of the weather or their day: only, to the hero come near, their plea.
    const held = this.society.captive(id);
    if (held) {
      if (near !== 'hero' || cue === 'tick') return null;
      const w = this.society.whereabouts(id, t), moment: SayWhen = this.guardedAt?.(w.x, w.z) ? 'notYet' : 'heldPlea';
      return { speaker: id, to: 'hero', text: this.lineOf(id, moment, { to: 'hero', foe: this.speaking.name(held.by) }), moment };
    }
    const facts = factsOf(this.society, id, t, cue, near);
    const at = this.momentOf(id, t, near);
    const got = this.barks.say(id, facts, t, (m) => this.fitting(def, m, at, t));
    if (!got) return null;
    const worried = typeof facts.askingFor === 'string' ? this.speaking.name(facts.askingFor) : typeof facts.worriedFor === 'string' ? this.speaking.name(facts.worriedFor) : undefined;
    const foe = Array.isArray(facts.foes) && facts.foes.length ? this.speaking.name(String(facts.foes[0])) : undefined;
    const text = spoken(got.line, { them: near ? this.addressOf(id, near) : undefined, who: worried, foe });
    this.written.set(text, got.line);
    // (Begging the hero's help for one taken: where the raiders' trail led goes with it, for the hero's map.)
    const asked = near === 'hero' && got.rule.say === 'askHelp' ? this.society.askingAbout(id, t) : null;
    const camp = asked ? this.trailOf(asked.who, asked.by) : null;
    const marks = camp ? [{ x: camp.x, z: camp.z, what: this.speaking.name(asked!.by), took: this.speaking.name(asked!.who) }] : null;
    return { speaker: id, ...(near ? { to: near } : {}), text, moment: got.rule.say, ...(marks ? { told: true, marks } : {}) };
  }

  /**
   * Whom person `id` knows who would go out with the hero to a camp: one who adventures, else one going after their own
   * (the best known first). Null: nobody they know.
   */
  companionFor(id: string, t: number): string | null {
    const s = this.society, c = s.community;
    let best: { who: string; score: number } | null = null;
    for (const r of [...s.residents.values()].sort((a, b) => (a.def.id < b.def.id ? -1 : 1))) {
      const who = r.def.id;
      if (who === id || !s.mayAskAlong(who, t)) continue;
      // (Known to them, or not known but of the house of one they know was taken: the whole place knows whose that was.)
      const rel = c.relation(id, who, t), held = s.kinHeld(who, t);
      const known = rel && rel.familiarity >= LEAD_KNOWN ? rel.familiarity : null;
      if (known === null && !(held && s.knowsTaken(id, held, t))) continue;
      const score = (known ?? 0) + (s.isAdventurer(who) ? 0.5 : 0);
      if (!best || score > best.score) best = { who, score };
    }
    return best?.who ?? null;
  }

  /**
   * Whom person `id` would send someone to who asks after `predicate` (with `args`; `$var` ones open) at game minute `t`:
   * someone they know who has word of it, the best known first, those where word gathers before others. Null: nobody
   * they know has it, and they would only guess.
   */
  leadFor(id: string, predicate: string, args: Record<string, unknown>, t: number): string | null {
    const s = this.society, c = s.community;
    const bound = Object.fromEntries(Object.entries(args).filter((e): e is [string, string] => typeof e[1] === 'string'));
    let best: { who: string; score: number } | null = null;
    for (const r of [...s.residents.values()].sort((a, b) => (a.def.id < b.def.id ? -1 : 1))) {
      const who = r.def.id;
      if (who === id || s.isVisitor(who) || s.captive(who)) continue;
      const rel = c.relation(id, who, t);
      if (!rel || rel.familiarity < LEAD_KNOWN) continue;
      if (!c.beliefs(who, { predicate, args: bound }, t).some((b) => b.atom.polarity !== false && b.confidence >= 0.5)) continue;
      const score = rel.familiarity + (r.def.tags.some((x) => WORD_GATHERS.includes(x)) ? 0.5 : 0);
      if (!best || score > best.score) best = { who, score };
    }
    return best?.who ?? null;
  }

  /**
   * Where `who` is, as person `id` knows or can guess at game minute `t`: in sight now; seen lately (told so, or
   * talked with them there); or, for those who know them well, where their day has them at this hour. Null: no idea.
   */
  whereIs(id: string, who: string, t: number): { moment: 'seesThem' | 'sawThem' | 'guessThem'; place?: string } | null {
    const s = this.society, c = s.community;
    // In sight: near, and under the same roof or both out of doors.
    const a = s.whereabouts(id, t), b = s.whereabouts(who, t);
    const roof = (w: typeof a) => (w.walking ? undefined : s.placeOf(w.view.place).inside);
    if (!a.hidden && !b.hidden && roof(a) === roof(b) && Math.hypot(a.x - b.x, a.z - b.z) < IN_SIGHT) return { moment: 'seesThem' };
    // Told where they were, lately.
    let told: Belief | undefined;
    for (const x of c.beliefs(id, { predicate: 'located_at', args: { subject: who }, polarity: true }, t)) if (t - x.aboutTime < SEEN_LATELY && (!told || x.aboutTime > told.aboutTime)) told = x;
    const toldAt = told && this.placeWords(String(told.atom.args.place));
    if (toldAt) return { moment: 'sawThem', place: toldAt };
    // Talked with them somewhere, lately.
    const met = s.exchangesSince(t - SEEN_LATELY).filter((e) => e.t <= t && ((e.a === id && e.b === who) || (e.a === who && e.b === id))).pop();
    const metAt = met && this.placeWords(met.place);
    if (metAt) return { moment: 'sawThem', place: metAt };
    // Those close to them know their days (and of a house one was taken from, all the place knows where they keep).
    const rel = c.relation(id, who, t), r = s.residents.get(who), held = s.kinHeld(who, t);
    const close = !!rel && (rel.familiarity >= KNOWS_THEIR_DAYS || rel.ties.length > 0);
    if (!r || !(close || (held && s.knowsTaken(id, held, t)))) return null;
    const habits = DAYS[r.def.day];
    if (!habits) return null;
    const hour = ((t / 60) % 24 + 24) % 24 - (r.def.keeps ?? 0) / 60;
    const likely = Object.entries(habits).map(([k, h]) => [k, curveAt({ kind: 'points', points: h.hours, wrap: 24 }, (hour + 24) % 24)] as const).sort((x, y) => y[1] - x[1])[0]?.[0];
    // (Someone from another settlement, out of the inn: away home.)
    const place = this.placeWords(likely === 'market' || likely === 'inn' ? likely : 'road' in r.home ? 'away' : `home:${r.home.building.id}`);
    return place ? { moment: 'guessThem', place } : null;
  }

  /** A place as people say it ("the inn", "the market", "Brannoc's house"), or null for a spot nobody would name. */
  placeWords(place: string): string | null {
    const s = this.society, words = this.talk.names;
    if (place === 'inn' || place === 'market' || place === 'well') return words[place] ?? `the ${place}`;
    if (place === 'away' || place.startsWith('road:')) return words.away ?? 'home, down the road';
    if (place.startsWith('home:')) return this.speaking.name(place);
    const m = /^spot:(.+)\|\d+\|\d+$/.exec(place);
    if (!m || !s.things.has(m[1])) return null;
    const area = s.things.get(m[1]).area ?? '', house = /#(\d+)$/.exec(area);
    if (house) return this.speaking.name(`home:${house[1]}`);
    const kind = m[1].split(':')[0];
    return kind === 'market' || kind === 'well' ? words[kind] ?? `the ${kind}` : null;
  }

  /** How `id` names `other` to their face: by name if they know them, the hero by nothing (they have not said it). */
  addressOf(id: string, other: string): string | undefined {
    const def = this.defs.get(other);
    if (!def) return undefined;
    const rel = this.society.community.relation(id, other, this.now);
    return rel && (rel.familiarity > 0.05 || rel.ties.length) ? def.name : undefined;
  }

  /** Whether `id` knows the hero (has talked with them before). */
  knowsHero(id: string, t: number): boolean {
    const rel = this.society.community.relation(id, 'hero', t);
    return !!rel && rel.familiarity > 0.05;
  }

  /** What of `told` is news people talk about (not where a mug stands). */
  newsIn(told: readonly Telling[]): Telling[] {
    return told.filter((x) => this.predicates.includes(x.atom.predicate));
  }

  /**
   * People `a` and `b` talking among themselves at game minute `t`. The news in it is what the one told the other
   * then (`told`, from the society's own talk, `Society.exchangesSince`): what is heard is what was passed on. With
   * nothing told, small talk only.
   */
  among(a: string, b: string, t: number, told: readonly Telling[] = [], maxTurns = 14): Among {
    this.now = t;
    this.learn([a, b], t);
    // As they were just before: the hearer not yet knowing what they are about to be told.
    const session = this.session([a, b], told.length ? t - BEFORE : t);
    const topics = this.newsIn(told).slice(0, 2)
      .map((x): Act => ({ function: 'ask', query: { predicate: x.atom.predicate, args: wildcard(x.atom.args, PEOPLE_SCHEMA[x.atom.predicate].keyRoles) } }));
    // Greetings, a topic of their own, and each piece of news with how they know it.
    const turns = Math.min(maxTurns, 7 + 4 * topics.length);
    const conversation = session.conversation({ seed: deriveSeed(this.seed, 'among', a, b), occasion: Math.floor(t), maxTurns: turns, topics });
    return new Among(this, conversation);
  }

  /** The hero talking with person `id` from game minute `t`. */
  withHero(id: string, t: number): HeroTalk {
    this.now = t;
    this.learn([id], t);
    const session = this.session([id, 'hero'], t);
    return new HeroTalk(this, session, id);
  }

  /** A Conversations party of `who` at game minute `t`, knowing what each of them believes. */
  private session(who: string[], t: number): PartySession {
    const session = this.world.createSession({ participants: who, languageModule: adventronEnglish(this.speaking), resources: this.resources() });
    // Its clock runs in game minutes from the start: what they learned until now is theirs to say.
    session.core.advance(Math.max(0, t));
    session.syncKnowledge();
    return session;
  }

  /** Set the clock lines are picked by. */
  at(t: number): void { this.now = t; }

  /** Each of `who`'s talkable beliefs into Conversations' catalog, known by them, once each. */
  private learn(who: readonly string[], t: number): void {
    for (const id of who) {
      const facts = conversationFacts(this.society.community, id, t).filter((f) => this.predicates.includes(f.atom.predicate));
      const fresh = facts.filter((f) => !this.added.has(`${id}|${f.origin.evidence}`));
      if (!fresh.length) continue;
      const ents: Record<string, { type: string }> = {};
      for (const f of fresh) {
        const roles = PEOPLE_SCHEMA[f.atom.predicate].roles;
        for (const [role, v] of Object.entries(f.atom.args)) if (roles[role] === 'entity' && !this.entities.has(String(v))) { this.entities.add(String(v)); ents[String(v)] = { type: 'place' }; }
      }
      if (Object.keys(ents).length) this.world.addEntities(ents);
      this.world.addFacts(fresh.map((f) => ({ ...f, id: `${id}|${f.origin.evidence}`, validFrom: Math.max(0, f.validFrom), knownBy: [id] })));
      for (const f of fresh) this.added.add(`${id}|${f.origin.evidence}`);
    }
  }

  /** English names and claim templates for everything in the catalog (for reading what the hero types). */
  private resources() {
    const entities: Record<string, { name: string; type?: string; aliases?: string[] }> = {};
    for (const id of this.entities) {
      const def = this.defs.get(id);
      entities[id] = def ? { name: def.name, type: 'person', aliases: [def.known] } : { name: this.speaking.name(id), type: id === 'hero' ? 'person' : this.society.things.has(id) || id.startsWith('lost:') ? 'thing' : 'place' };
    }
    const predicates = Object.fromEntries(this.predicates.map((p) => [p, { positive: this.talk.claims[p].says }]));
    return { ...createEnglishResources({ entities, predicates }), constructions: readings(this.predicates) };
  }

  /** What this settlement is called, as its people say it. */
  townName(): string {
    const d = this.society.town.decision, words = this.talk.settlements;
    return words ? settlementName(this.seed, d.id, !!this.society.town.plan.harbour, words) : 'here';
  }

  /** What kind of place it is: a town, a village or a hamlet. */
  townKind(): string {
    return placeKinds(this.society.town.plan)[0];
  }

  /** The house `id` lives and works in (none for one away from home). */
  houseOf(id: string): { readonly id: number; readonly kind: string } | undefined {
    const h = this.society.residents.get(id)?.home;
    return h && 'building' in h ? h.building : undefined;
  }

  /** Whether `id` keeps `place` for travellers: one of the inn's people for the inn, the smith for the smithy. */
  keeps(id: string, place: 'inn' | 'smithy'): boolean {
    const r = this.society.residents.get(id), b = this.houseOf(id);
    if (!r || !b) return false;
    const tags = r.def.tags;
    if (place === 'inn') return b.kind === 'inn' && (tags.includes('innkeeper') || tags.includes('inn-staff') || tags.includes('potboy'));
    return b.kind === 'smithy' && tags.includes('smith');
  }

  /** Those of this town keeping `place`, not `but`. */
  keepersOf(place: 'inn' | 'smithy', but?: string): string[] {
    return [...this.society.residents.keys()].filter((id) => id !== but && this.keeps(id, place) && !('road' in (this.society.residents.get(id)!.home)));
  }

  /**
   * Where `place` (a `TalkDef.seek` place) is, nearest to (x, z): its middle, and the house it is (if a house). Null:
   * there is none here.
   */
  placeNear(place: string, x: number, z: number): { readonly x: number; readonly z: number; readonly house?: number } | null {
    const plan = this.society.town.plan;
    const nearest = (list: { x: number; z: number }[]) => list.sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0] ?? null;
    const middle = (poly: readonly number[]) => { const [mx, mz] = polyCentroid(poly as number[]); return { x: mx, z: mz }; };
    if (place === 'market') return plan.market?.length ? middle(plan.market) : null;
    if (place === 'well') return nearest(plan.fixtures.filter((f) => f.kind === 'well').map((f) => ({ x: f.x, z: f.z })));
    if (place === 'harbour') return plan.harbour?.quay.length ? middle(plan.harbour.quay) : null;
    const [building, trade] = place.split(':');
    const b = homeBuilding(plan, { building, ...(trade ? { trade } : {}) } as never);
    return b ? { ...middle(b.poly), house: b.id } : null;
  }

  /** Those one may ask after by name (id, name). */
  askable(): { id: string; name: string }[] {
    return [...this.defs.values()].map((d) => ({ id: d.id, name: d.name }));
  }

  private makeSpeaking(): Speaking {
    const things = this.society.things;
    // A house: the inn, the smithy, or whose house it is (the first of those living there).
    const house = (id: string): string | undefined => {
      if (!id.startsWith('home:')) return undefined;
      const r = [...this.society.residents.values()].find((x) => 'building' in x.home && `home:${x.home.building.id}` === id);
      return !r ? 'a house in town' : this.talk.names[r.def.home.building] ?? `${r.def.name}'s house`;
    };
    // A spot out in the land (`at:x,z`: where someone is held): which way from town and how far, as one would say it.
    const out = (id: string): string | undefined => {
      const m = /^at:(-?[\d.]+),(-?[\d.]+)$/.exec(id);
      if (!m) return undefined;
      const [cx, cz] = this.society.town.plan.centre, dx = Number(m[1]) - cx, dz = Number(m[2]) - cz;
      // (North is −z, east +x.)
      const way = quarter(dx, dz);
      const far = Math.hypot(dx, dz);
      return far < 250 ? `just ${way} of town` : far < 1500 ? `out in the fields ${way} of town` : `a long way ${way} of here`;
    };
    const named = (id: string): string => this.defs.get(id)?.name ?? this.talk.names[id] ?? house(id) ?? out(id)
      // A thing (a purse dropped in the lane, a notice): by its kind; one gone from the world is 'something'.
      ?? (things.has(id) ? this.talk.names[things.kindOf(id).id] ?? 'something' : id.startsWith('lost:') ? 'something' : undefined)
      ?? (id.startsWith('town:') ? 'town' : id.replace(/^\w+:/, '').replace(/[-_]/g, ' '));
    const fill = (template: string, args: Record<string, unknown>) => template.replace(/\{(\w+)\}/g, (_, k: string) => (args[k] === undefined || typeof args[k] === 'object' ? 'anyone' : named(String(args[k]))));
    return {
      line: (speaker, moment, slots) => this.lineOf(speaker, moment, slots ?? {}),
      low: (speaker) => this.society.community.affect(speaker, this.now).mood.pleasure < -0.15,
      topic: (speaker, id) => this.defs.get(speaker)?.voice?.topics[Number(id.replace('topic', ''))] ?? null,
      firstTopic: (speaker) => (this.defs.get(speaker)?.voice?.topics.length ? 'topic0' : null),
      claim: (atom) => {
        const c = this.talk.claims[atom.predicate];
        if (atom.polarity === false && c?.not) return fill(c.not, atom.args);
        const text = c ? fill(c.says, atom.args) : 'something happened';
        return atom.polarity === false ? `it's not so that ${text}` : text;
      },
      ask: (q) => fill(this.talk.claims[q.predicate]?.asks ?? 'Heard anything?', q.args),
      name: named,
      choose: (speaker, options, key) => {
        const picked = this.barks.pick(speaker, options, this.now, key) ?? options[0];
        this.barks.mark(speaker, picked, this.now);
        return picked;
      },
    };
  }
}

/** Which way (dx, dz) lies, as one says it: north is -z, east +x. */
export function quarter(dx: number, dz: number): string {
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((Math.atan2(dx, -dz) / (Math.PI * 2)) * 8 + 8) % 8];
}

/** The key roles kept, the rest asked for: "where is Wenna?" from "Wenna is at the well". */
function wildcard(args: Readonly<Record<string, unknown>>, keep: readonly string[]): Record<string, string | { $var: string }> {
  return Object.fromEntries(Object.entries(args).map(([k, v]) => [k, keep.includes(k) ? String(v) : { $var: k }]));
}

/** Two people's talk, a turn at a time. */
export class Among {
  constructor(private readonly talks: Talks, private readonly conversation: NPCConversation) {}

  /** The next turn at game minute `t`, or null when the talk is over. */
  turn(t: number): Said | null {
    this.talks.at(t);
    const turn = this.conversation.next();
    return turn ? { speaker: turn.speaker, ...(turn.to ? { to: turn.to } : {}), text: turn.pieces.join(' ') } : null;
  }

  stop(): void { this.conversation.stop('parted'); }
  get over(): boolean { return this.conversation.status !== 'active'; }
}

/**
 * The hero talking with someone: topics to pick (A12: guided), or a typed line read by Conversations' bounded parser.
 * Either way the person answers from what they believe, in their own voice.
 */
export class HeroTalk {
  private lastWasClaim = false;
  /** What the hero has asked already (by its words; not offered twice). */
  private readonly asked = new Set<string>();
  ended = false;
  /** The hero asked, in so many words, to buy or sell from one keeping their stall: the game opens its counter (app/voices.ts). */
  tradeAsked = false;
  /** Where the hero stands (world x, z): the one spoken to turns to them. */
  from?: { readonly x: number; readonly z: number };
  private held = -Infinity;
  /** What travellers can have of those who keep a trade for them (the game's), when the game offers it. */
  deals?: Dealings;
  /** Are the takers of one held still about them (the game says: living foes near)? Then the hero cannot free them yet. */
  guarded: () => boolean = () => false;

  constructor(private readonly talks: Talks, private readonly session: PartySession, readonly person: string) {}

  /** While the talk goes on, at `t`: they stay stopped and turned to the hero (each game minute, a word renews it). */
  hold(t: number): void {
    if (this.ended || t - this.held < 1) return;
    this.held = t;
    this.talks.society.addressed(this.person, t, this.from);
  }

  /** The hero greets them at `t`: their answer (a stranger greeted as one). They come to know the hero. */
  open(t: number): Said {
    this.talks.at(t);
    this.held = t;
    this.talks.society.addressed(this.person, t, this.from);
    const s = this.talks.society;
    // Held by raiders: a plea to be got out.
    if (s.captive(this.person)) {
      s.community.acquaint(this.person, { other: 'hero', familiarity: 0.2 }, t);
      // (Their takers still about them: hush, not yet; else, their plea.)
      const moment: SayWhen = this.guarded() ? 'notYet' : 'heldPlea';
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, moment, { to: 'hero', foe: this.talks.speaking.name(s.captive(this.person)!.by) }), moment };
    }
    // Set on something that cannot wait (a fight, fleeing): they say so and go on. (Not one with the hero, or come up to them.)
    if (!AT_HEROS_SIDE.has(s.whereabouts(this.person, t).activity)) {
      this.ended = true;
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, 'busy', { to: 'hero' }), moment: 'busy' };
    }
    // The hero freed one of their house: thanks, and what they can give.
    const owes = s.owesHero(this.person, t, true);
    if (owes) {
      s.community.acquaint(this.person, { other: 'hero', familiarity: 0.4 }, t);
      const moment: SayWhen = owes.whom === this.person ? 'repayMe' : 'repay';
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, moment, { to: 'hero', who: this.talks.speaking.name(owes.whom) }), moment, coins: owes.coins };
    }
    const moment: SayWhen = this.talks.knowsHero(this.person, t) ? 'greet' : 'greetStranger';
    const text = this.talks.lineOf(this.person, moment, { to: 'hero' });
    s.community.acquaint(this.person, { other: 'hero', familiarity: 0.2 }, t);
    return { speaker: this.person, to: 'hero', text, moment };
  }

  /** What the hero can say now. */
  topics(t: number): Topic[] {
    // Held: only getting them out.
    if (this.talks.society.captive(this.person)) return [{ label: 'Come with me. I\'ll get you out of here.', act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'free', about: this.person } }];
    const c = this.talks.society.community, talk = this.talks.talk;
    const out: Topic[] = [
      { label: 'How are you keeping?', act: { function: 'social', topic: 'wellbeing' } },
      { label: 'What keeps you busy?', act: { function: 'social', topic: 'activity' } },
    ];
    if (talk.claims.foes_at) out.push({ label: 'Any trouble about? Foes, beasts?', act: { function: 'ask', query: { predicate: 'foes_at', args: { foe: { $var: 'foe' }, place: { $var: 'place' } } } } });
    if (talk.claims.hands_wanted) out.push({ label: 'Is anyone looking for help?', act: { function: 'ask', query: { predicate: 'hands_wanted', args: { place: { $var: 'place' }, by: { $var: 'by' } } } } });
    if (talk.claims.taken) out.push({ label: 'Has anyone been taken?', act: { function: 'ask', query: { predicate: 'taken', args: { who: { $var: 'who' }, by: { $var: 'by' } } } } });
    if (talk.claims.lost) out.push({ label: 'Has anyone lost anything?', act: { function: 'ask', query: { predicate: 'lost', args: { thing: { $var: 'thing' }, owner: { $var: 'owner' } } } } });
    if (talk.claims.weather_at) out.push({ label: 'How has the weather been?', act: { function: 'ask', query: { predicate: 'weather_at', args: { place: { $var: 'place' }, kind: { $var: 'kind' } } } } });
    // Their trouble, if it shows in what they are set on: offer to help, or try to talk them out of it.
    out.push(...this.troubleTopics(t));
    // What they keep for travellers: a room at the inn, mending at the smith's.
    const house = this.talks.houseOf(this.person);
    if (this.deals && house && this.talks.keeps(this.person, 'inn')) out.push({ label: this.deals.roomTopic, act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'room', about: String(house.id) } });
    if (this.deals && this.talks.keeps(this.person, 'smithy')) out.push({ label: this.deals.mendTopic, act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'mend', about: this.person } });
    // Going out together (plan 4c): ask them along, or let them go their own way.
    const s = this.talks.society;
    if (s.followers.includes(this.person)) out.push({ label: 'You can go your own way now. Thank you.', act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'part', about: this.person } });
    else if (s.mayAskAlong(this.person, t)) out.push({ label: 'Will you come along with me?', act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'join', about: this.person } });
    // The people they know, by name.
    for (const r of c.relations(this.person, t).filter((v) => v.other !== 'hero' && v.familiarity > 0.05).slice(0, 3)) {
      const name = this.talks.speaking.name(r.other);
      if (talk.claims.located_at && name !== r.other) out.push({ label: `Where might I find ${name}?`, act: { function: 'ask', query: { predicate: 'located_at', args: { subject: r.other, place: { $var: 'place' } } } } });
    }
    const fresh = out.filter((o) => !this.asked.has(o.label));
    if (this.lastWasClaim) fresh.push({ label: 'How do you know?', act: { function: 'ask_evidence' } });
    fresh.push({ label: 'Farewell.', act: { function: 'farewell' }, ends: true });
    return fresh;
  }

  /**
   * What the hero can say to the trouble they are set on now (their aim, aims `goal:key`): one taken or missing, an offer
   * to go after them; going after them, or after one who wronged them, words to hold them back.
   */
  private troubleTopics(t: number): Topic[] {
    const s = this.talks.society, asking = s.askingAbout(this.person, t), aim = s.people.get(this.person).now(t).aim ?? (asking ? `seek_help:${asking.who}` : ''), out: Topic[] = [];
    if (!aim) return out;
    for (const c of s.concerns(this.person, t)) {
      const who = String(c.args?.who ?? c.key);
      if (!s.residents.has(who) || !aim.endsWith(`:${c.key}`)) continue;
      // Already got out (they have not heard): the hero tells them so, rather than offering to go.
      if ((c.kind === 'taken' || c.kind === 'asked') && !s.captive(who) && s.community.belief(who, { predicate: 'freed', args: { who: 'hero', whom: who } }, t)) { out.push({ label: `${this.talks.speaking.name(who)} is free. I got them out; they're on their way home.`, act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'tellFreed', about: who } }); continue; }
      if (c.kind === 'taken' || c.kind === 'missing' || c.kind === 'asked') out.push({ label: `I'll go and look for ${this.talks.speaking.name(who)}.`, act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'help', about: who } });
      if ((c.kind === 'taken' || c.kind === 'asked') && aim.startsWith('go_after:')) out.push({ label: 'Don\'t go out there yourself. Think again.', act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'dissuade', about: who } });
      if (c.kind === 'grudge') out.push({ label: `Let it rest with ${this.talks.speaking.name(who)}. It isn't worth it.`, act: { function: 'social', topic: 'wellbeing' }, deed: { kind: 'dissuade', about: who } });
    }
    return out;
  }

  /** The hero picks `topic` at `t`: the person's answer. */
  choose(topic: Topic, t: number): Said {
    this.asked.add(topic.label);
    if (topic.deed) return this.deed(topic.deed, t);
    return this.respond(topic.act, t, topic.ends);
  }

  /** The hero types `text` at `t`: read by the bounded parser; what it cannot read, the person did not follow. */
  hear(text: string, t: number): Said {
    this.talks.at(t);
    // Typed as one of the things on offer ("How are you keeping?"): that one.
    const plain = (x: string) => x.toLowerCase().replace(/[^a-z ]+/g, '').replace(/\s+/g, ' ').trim();
    const offered = this.topics(t).find((o) => plain(o.label) === plain(text));
    if (offered) return this.choose(offered, t);
    const asked = errand(text, this.talks.talk.seek ?? [], this.talks.askable());
    if (asked) {
      // (What tells the hero something is worth writing down: all but not knowing.)
      const r = this.errand(asked, t);
      return r.told || r.moment === 'dontKnow' || r.moment === 'noPlace' || r.moment === 'notFollowing' ? r : { ...r, told: true };
    }
    let act: Act;
    try {
      const ctx = { ...this.session.core.context(this.person), addressee: this.person };
      act = this.session.language.interpret(text, ctx) as Act;
      assertSemanticAct(act, this.session.core);
    } catch {
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, 'notFollowing', { to: 'hero' }), moment: 'notFollowing' };
    }
    return this.respond(act, t, act.function === 'farewell');
  }

  /**
   * Asked whether there is trouble about: what they know that touches them, in their own order. Someone taken (the
   * nearest to them first: their own house, a friend), then where foes keep nearest their own door. Null: nothing.
   */
  private troubleNear(t: number): { text: string; marks: TalkMark[] } | null {
    const s = this.talks.society, c = s.community, sp = this.talks.speaking, r = s.residents.get(this.person);
    if (!r) return null;
    const held = (b: { atom: { polarity?: boolean }; confidence: number }) => b.atom.polarity !== false && b.confidence >= 0.5;
    const taken = c.beliefs(this.person, { predicate: 'taken' }, t).filter(held)
      .map((b) => ({ b, care: (c.relation(this.person, String(b.atom.args.who), t)?.familiarity ?? 0) + (s.residents.get(String(b.atom.args.who))?.home.household === r.home.household ? 1 : 0) }))
      .sort((a, b) => b.care - a.care || b.b.aboutTime - a.b.aboutTime)[0]?.b;
    const home = 'building' in r.home ? s.placeOf(`home:${r.home.building.id}`) : s.whereabouts(this.person, t);
    // The camp they name: if someone was taken, the one the raiders' trail led to (followed the morning after as far as
    // anyone dared; the word of it went round with the word of the taking), else the nearest they know of.
    const trailed = taken ? this.trailOf(String(taken.atom.args.who), String(taken.atom.args.by)) : null;
    const knownAll = c.beliefs(this.person, { predicate: 'camp_at' }, t).filter(held)
      .map((b) => ({ b, at: s.placeOf(String(b.atom.args.place)), wild: s.campAt(String(b.atom.args.place)) }))
      .sort((a, b) => Math.hypot(a.at.x - home.x, a.at.z - home.z) - Math.hypot(b.at.x - home.x, b.at.z - home.z) || (a.b.key < b.b.key ? -1 : 1));
    // Of those they know, the nearest that suits the hero as they look (one they could see off alone, else one for company):
    // the word they give is for the one asking, at whatever strength (the land's checks: tools/audit/ladder.ts).
    const level = this.talks.heroLevel?.();
    const suits = (risk: number) => (risk === 0 || risk === -1 ? 0 : risk === 1 ? 1 : 2);
    const fitting = level === undefined ? undefined : knownAll.filter((k) => k.wild && suits(campRisk(k.wild, level)) < 2)
      .sort((a, b) => suits(campRisk(a.wild!, level)) - suits(campRisk(b.wild!, level)))[0]?.b;
    const known = fitting ?? knownAll[0]?.b;
    const camp = trailed ? { predicate: 'camp_at', args: { foe: trailed.foe, place: trailed.place } } : known?.atom;
    // The takers' camp named, and one that suits the hero too when it is another (a hero may want to start with less).
    const also = trailed && known && String(known.atom.args.place) !== trailed.place ? known.atom : null;
    const parts = taken ? [sentence(sp.claim(taken.atom as never, this.person))] : [];
    const marks: TalkMark[] = [];
    for (const a of [camp, also]) {
      if (!a) continue;
      parts.push(sentence(sp.claim(a as never, this.person)));
      const wild = s.campAt(String(a.args.place));
      if (!wild) continue;
      const foe = sp.name(String(a.args.foe));
      marks.push({ x: wild.x, z: wild.z, what: foe, ...(a === camp && trailed && taken ? { took: sp.name(String(taken.atom.args.who)) } : {}) });
      const size = this.sizeUp(wild, foe, a === camp);
      if (size) parts.push(size);
    }
    if (!parts.length) return null;
    return { text: parts.join(' '), marks };
  }

  private trailOf(who: string, by: string): Wild | null { return this.talks.trailOf(who, by); }

  /** What they make of a camp for the hero, as they see them: a few they could see off, too many for one, or death; and (`mates`) who might go along. */
  private sizeUp(camp: Wild, foe: string, mates = true): string | null {
    const level = this.talks.heroLevel?.();
    if (level === undefined) return null;
    const risk = campRisk(camp, level);
    const said = this.talks.lineOf(this.person, risk <= 0 ? 'foesFew' : risk === 1 ? 'foesMany' : 'foesDeadly', { to: 'hero', foe });
    // Too many for one: whom they know who would go with the hero, if anyone (far too many even for two: nobody is sent to die with them).
    const mate = risk >= 1 && risk <= MATE_HELPS && mates ? this.talks.companionFor(this.person, this.talks.now) : null;
    if (!mate) return said;
    const who = this.talks.speaking.name(mate), where = this.talks.whereIs(this.person, mate, this.talks.now);
    return `${said} ${this.talks.lineOf(this.person, 'goWith', { to: 'hero', who })}${where ? ` ${this.talks.lineOf(this.person, where.moment, { to: 'hero', who, place: where.place })}` : ''}`;
  }

  /** Camps that `plan`'s answer names (camp_at), for the hero's map, each with what they make of it. */
  private campsIn(results: readonly { primary?: { atom?: { predicate?: string; args?: Record<string, unknown> } } }[]): { marks: TalkMark[]; size: string | null } {
    const marks: TalkMark[] = [];
    let size: string | null = null;
    for (const g of results.slice(0, 2)) {
      const a = g.primary?.atom;
      if (a?.predicate !== 'camp_at') continue;
      const wild = this.talks.society.campAt(String(a.args?.place)), foe = this.talks.speaking.name(String(a.args?.foe));
      if (!wild) continue;
      marks.push({ x: wild.x, z: wild.z, what: foe });
      size ??= this.sizeUp(wild, foe);
    }
    return { marks, size };
  }

  /** The hero offers help or tries to hold them back (`Topic.deed`): done in the world, and they answer to it. */
  private deed(d: NonNullable<Topic['deed']>, t: number): Said {
    this.talks.at(t);
    this.held = t;
    this.talks.society.addressed(this.person, t, this.from);
    const s = this.talks.society;
    let moment: SayWhen;
    if (d.kind === 'room' || d.kind === 'mend') {
      this.lastWasClaim = false;
      if (!this.deals) return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, 'notFollowing', { to: 'hero' }), moment: 'notFollowing' };
      if (d.kind === 'mend') return { speaker: this.person, to: 'hero', text: this.deals.mend() };
      const night = this.deals.room(s.town.decision.id, Number(d.about));
      if (night.then) this.ended = true;
      return { speaker: this.person, to: 'hero', text: night.text, ...(night.then ? { then: night.then } : {}) };
    }
    if (d.kind === 'help') { s.offerHelp(this.person, d.about, 'hero', t); moment = 'helpThanks'; }
    else if (d.kind === 'join') moment = s.askAlong(this.person, t) ? 'joinYes' : 'joinNo';
    else if (d.kind === 'part') { s.partFromHero(this.person, t); moment = 'parted'; }
    else if (d.kind === 'free') {
      if (this.guarded()) moment = 'notYet';
      else { moment = s.freedByHero(this.person, t) ? 'freedThanks' : 'notYet'; this.ended = moment === 'freedThanks'; }
    }
    else if (d.kind === 'tellFreed') moment = s.toldFreed(this.person, d.about, t) ? 'toldFreed' : 'notFollowing';
    else moment = s.dissuade(this.person, d.about, 'hero', t) ? 'talkedOut' : 'notTalkedOut';
    this.lastWasClaim = false;
    return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, moment, { to: 'hero', who: this.talks.speaking.name(d.about) }), moment };
  }

  /**
   * A stranger's errand, typed: who they are, what this place is, work, the way somewhere (or what is had there, from
   * one who keeps it: a room, mending, wares), where someone is. Said from what they know and see, in their voice.
   */
  private errand(e: Errand, t: number): Said {
    const talks = this.talks, s = talks.society, me = this.person;
    this.held = t;
    s.addressed(me, t, this.from);
    this.lastWasClaim = false;
    const say = (moment: SayWhen, slots: Parameters<Talks['lineOf']>[2] = {}): Said => ({ speaker: me, to: 'hero', text: talks.lineOf(me, moment, { to: 'hero', ...slots }), moment });
    const def = s.residents.get(me)!.def;
    if (e.kind === 'who') return say('whoIAm', { who: def.name, thing: def.known });
    if (e.kind === 'town') return say('townIs', { place: talks.townName(), thing: talks.townKind() });
    if (e.kind === 'person') return this.respond({ function: 'ask', query: { predicate: 'located_at', args: { subject: e.id, place: { $var: 'place' } } } } as Act, t);
    if (e.kind === 'work') {
      // What they know of anyone wanting hands; else who would hear of it first.
      if (talks.talk.claims.hands_wanted) {
        try {
          const plan = this.session.core.respond(me, { function: 'ask', query: { predicate: 'hands_wanted', args: { place: { $var: 'place' }, by: { $var: 'by' } } }, speaker: 'hero' } as never);
          if (plan.results.length) { this.lastWasClaim = true; return { speaker: me, to: 'hero', text: sentence(answer(talks.speaking, plan as never, me, 'hero')), told: true }; }
        } catch { /* nothing known */ }
      }
      const keeper = talks.keepersOf('inn', me).find((id) => s.residents.get(id)!.def.tags.includes('innkeeper')) ?? talks.keepersOf('inn', me)[0];
      if (keeper) return say('noWork', { who: s.residents.get(keeper)!.def.name, place: talks.placeWords('inn') ?? 'the inn', });
      return say('dontKnow');
    }
    // What they keep themselves: had of them here and now.
    const house = talks.houseOf(me);
    if (this.deals && house && (e.wants === 'room' || e.wants === 'food') && talks.keeps(me, 'inn')) {
      if (e.wants === 'food') return { speaker: me, to: 'hero', text: this.deals.supper() };
      return this.deed({ kind: 'room', about: String(house.id) }, t);
    }
    if (this.deals && e.wants === 'mend' && talks.keeps(me, 'smithy')) return this.deed({ kind: 'mend', about: me }, t);
    if (e.wants === 'trade' && s.dealsIn(me, t)) { this.tradeAsked = true; return say('showWares'); }
    // Else the way there, from where they stand.
    const w = s.whereabouts(me, t), at = talks.placeNear(e.place, w.x, w.z);
    const name = talks.placeWords(e.place) ?? talks.talk.names[e.place] ?? `the ${e.place.split(':').pop()}`;
    if (!at) return say('noPlace', { thing: e.place.split(':').pop() });
    const inside = w.walking ? undefined : s.placeOf(w.view.place).inside;
    const far = Math.hypot(at.x - w.x, at.z - w.z);
    if ((at.house !== undefined && inside === at.house) || (at.house === undefined && far < 10)) return say('pointHere', { place: name });
    const way = quarter(at.x - w.x, at.z - w.z);
    if (far < 22) return say('pointNear', { place: name, way });
    return say('pointWay', { place: name, way, far: far < 60 ? 'not far at all' : far < 150 ? 'a short walk' : far < 400 ? 'a fair walk' : 'a long walk' });
  }

  private respond(act: Act, t: number, ends = false): Said {
    this.talks.at(t);
    // Spoken to, they stay to answer (and go back to what they were doing once the hero is done).
    if (!ends) { this.held = t; this.talks.society.addressed(this.person, t, this.from); }
    if (act.function === 'greet') {
      const moment: SayWhen = this.talks.knowsHero(this.person, t) ? 'greet' : 'greetStranger';
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, moment, { to: 'hero' }), moment };
    }
    // Where someone is: from what they see, saw, or know of that one's days.
    const q = (act as { query?: { predicate?: string; args?: Record<string, unknown> } }).query;
    const subject = act.function === 'ask' && q?.predicate === 'located_at' ? q.args?.subject : undefined;
    if (typeof subject === 'string' && subject !== this.person && this.talks.society.residents.has(subject)) {
      const where = this.talks.whereIs(this.person, subject, t), who = this.talks.speaking.name(subject);
      this.lastWasClaim = false;
      if (ends) this.ended = true;
      const moment: SayWhen = where?.moment ?? 'dontKnow';
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, moment, { to: 'hero', who, place: where?.place, avoid: who }), moment, ...(where?.place ? { told: true } : {}) };
    }
    let text: string, led = false, marks: TalkMark[] = [];
    try {
      let plan = this.session.core.respond(this.person, { ...structuredClone(act), speaker: 'hero' });
      // Foes about: none seen lately, then where they are known to keep.
      if (act.function === 'ask' && q?.predicate === 'foes_at' && !plan.results.length && this.talks.predicates.includes('camp_at')) {
        const foe = q.args?.foe;
        plan = this.session.core.respond(this.person, { function: 'ask', speaker: 'hero', query: { predicate: 'camp_at', args: { foe: typeof foe === 'string' ? foe : { $var: 'foe' }, place: { $var: 'place' } } } } as never);
      }
      text = answer(this.talks.speaking, plan as never, this.person, 'hero');
      this.lastWasClaim = ['ask', 'verify', 'opinion'].includes(String(plan.function)) && plan.results.length > 0;
      if (this.lastWasClaim) { const camps = this.campsIn(plan.results as never); marks = camps.marks; if (camps.size) text = `${text} ${camps.size}`; }
      // Who was taken: where the trail of each still held led, marked for the hero, and what they make of it.
      if (act.function === 'ask' && q?.predicate === 'taken' && plan.results.length) {
        for (const g of (plan.results as readonly { primary?: { atom?: { args?: Record<string, unknown> } } }[]).slice(0, 2)) {
          const who = String(g.primary?.atom?.args?.who ?? ''), by = String(g.primary?.atom?.args?.by ?? ''), camp = who && by ? this.trailOf(who, by) : null;
          if (!camp) continue;
          const foe = this.talks.speaking.name(camp.foe);
          marks.push({ x: camp.x, z: camp.z, what: foe, took: this.talks.speaking.name(who) });
          text = `${text} ${sentence(this.talks.speaking.claim({ predicate: 'camp_at', args: { foe: camp.foe, place: camp.place } } as never, this.person))}`;
          const size = this.sizeUp(camp, foe, false);
          if (size) text = `${text} ${size}`;
        }
      }
      // Trouble about, in general: what weighs on them most (someone taken), and the foes nearest their own door.
      if (act.function === 'ask' && q?.predicate === 'foes_at' && typeof q.args?.foe !== 'string') {
        const mine = this.troubleNear(t);
        if (mine) { text = mine.text; marks = mine.marks; this.lastWasClaim = false; led = true; }
      }
      // Asked what they have no word of: whom they would send the hero to, if anyone they know has it.
      if (act.function === 'ask' && q?.predicate && !plan.results.length && !led) {
        const lead = this.talks.leadFor(this.person, q.predicate === 'foes_at' ? 'camp_at' : q.predicate, q.args ?? {}, t);
        if (lead) {
          const who = this.talks.speaking.name(lead), found = this.talks.whereIs(this.person, lead, t), r = this.talks.society.residents.get(lead);
          // (Their own house said as one would: "at home", not "at Malkin's house".)
          const own = r && 'building' in r.home ? this.talks.speaking.name(`home:${r.home.building.id}`) : null;
          const where = found && own && found.place === own ? { ...found, place: 'home' } : found;
          led = true;
          text = this.talks.lineOf(this.person, 'pointTo', { to: 'hero', who })
            + (where ? ` ${this.talks.lineOf(this.person, where.moment, { to: 'hero', who, place: where.place })}` : '');
        }
      }
    } catch {
      text = this.talks.lineOf(this.person, 'notFollowing', { to: 'hero' });
      this.lastWasClaim = false;
    }
    if (ends) this.ended = true;
    return { speaker: this.person, to: 'hero', text: sentence(text), ...(this.lastWasClaim || led ? { told: true } : {}), ...(marks.length ? { marks } : {}) };
  }
}
