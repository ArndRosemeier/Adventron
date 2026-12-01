/**
 * The town's talk (plan 3d, A8, A12): barks picked by rules (@futuremagic/barks) from what each person believes,
 * feels and does; people talking among themselves, and the hero talking with them, both through Conversations
 * (solarpolis-dialogue): its turn policy and bounded parser, its core answering only from the speaker's own
 * evidence (their mind's beliefs, @futuremagic/mind's bridge), and every word in the speaker's own voice.
 *
 * What people say among themselves is only shown: what they learn from each other is the society's affair
 * (`Community.meet`, the same watched or not, plan 2g). The hero talking to someone is a happening in the world: they
 * stop to answer, and come to know the hero.
 */
import { Barks } from '@futuremagic/barks';
import { conversationFacts } from '@futuremagic/mind';
import { deriveSeed } from '@futuremagic/core';
import { assertSemanticAct, createConversationWorld, type Act, type ConversationWorld, type NPCConversation, type PartySession } from 'solarpolis-dialogue';
import { createEnglishResources } from 'solarpolis-dialogue/english';
import type { InhabitantDef, SayWhen, TalkDef } from '../../setting/contract';
import type { Society } from '../society';
import { PEOPLE_SCHEMA } from '../schema';
import { factsOf, type Cue } from './facts';
import { conversationTemperament, linesOf, spoken, type Slots } from './voice';
import { adventronEnglish, answer, readings, sentence, type Speaking } from './words';

/** What people talk about: the predicates with words (the rest, where a bucket stands, is nobody's talk). */
const TALKED = (talk: TalkDef) => Object.keys(talk.claims).filter((p) => PEOPLE_SCHEMA[p]);

/** A line said: who, to whom (if anyone), the words, and the moment it answers. */
export interface Said {
  readonly speaker: string;
  readonly to?: string;
  readonly text: string;
  readonly moment?: SayWhen;
}

/** A choice the hero can make in a talk: what the hero says, and what it asks. */
export interface Topic {
  readonly label: string;
  readonly act: Act;
  /** Ends the talk. */
  readonly ends?: boolean;
}

export class Talks {
  readonly barks: Barks<SayWhen>;
  readonly speaking: Speaking;
  private readonly world: ConversationWorld;
  private readonly entities = new Set<string>();
  private readonly added = new Set<string>();
  private readonly defs: ReadonlyMap<string, InhabitantDef>;
  private readonly predicates: string[];
  /** The game minute the current lines are said at (picks and memory read it). */
  private now = 0;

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

  /** The words of person `id` at `moment`, slots filled, not said again too soon (recorded as said). */
  lineOf(id: string, moment: SayWhen, slots: Slots & { readonly to?: string } = {}): string {
    const def = this.defs.get(id);
    const them = slots.them ?? (slots.to ? this.addressOf(id, slots.to) : undefined);
    const all = def ? linesOf(this.talk, def, moment) : [];
    // With nobody to name, the lines that need no name ("Aye." rather than "Aye, {them}.").
    const fit = them ? all : all.filter((l) => !l.includes('{them}')).concat(all.filter((l) => l.includes('{them}') && /\w/.test(l.replace(/\{them\}/g, ''))));
    const picked = this.barks.pick(id, fit.length ? fit : all, this.now, moment) ?? '...';
    this.barks.mark(id, picked, this.now);
    return spoken(picked, { ...slots, them });
  }

  /**
   * A bark of person `id` at game minute `t`, if the rules give one: prompted by `cue`, with `near` before them. The
   * line is in their voice; `{them}` is whom they face as they would name them.
   */
  bark(id: string, t: number, cue: Cue, near?: string): Said | null {
    this.now = t;
    const def = this.defs.get(id);
    if (!def) return null;
    const facts = factsOf(this.society, id, t, cue, near);
    const got = this.barks.say(id, facts, t, (m) => linesOf(this.talk, def, m));
    if (!got) return null;
    const worried = typeof facts.worriedFor === 'string' ? this.speaking.name(facts.worriedFor) : undefined;
    const foe = Array.isArray(facts.foes) && facts.foes.length ? this.speaking.name(String(facts.foes[0])) : undefined;
    const text = spoken(got.line, { them: near ? this.addressOf(id, near) : undefined, who: worried, foe });
    return { speaker: id, ...(near ? { to: near } : {}), text, moment: got.rule.say };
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

  /** People `a` and `b` talking among themselves from game minute `t`: about what one knows and the other not. */
  among(a: string, b: string, t: number, maxTurns = 14): Among {
    this.now = t;
    this.learn([a, b], t);
    const session = this.session([a, b], t);
    const topics = this.newsBetween(a, b, t).concat(this.newsBetween(b, a, t)).slice(0, 2);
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

  /** What `from` believes and `to` does not, as questions to put (most recent first). */
  private newsBetween(from: string, to: string, t: number): Act[] {
    const theirs = new Set(this.society.community.beliefs(to, undefined, t).map((b) => b.key));
    return this.society.community.beliefs(from, undefined, t)
      .filter((b) => this.predicates.includes(b.atom.predicate) && !theirs.has(b.key))
      .sort((x, y) => y.aboutTime - x.aboutTime || (x.key < y.key ? -1 : 1))
      .slice(0, 1)
      .map((b) => ({ function: 'ask', query: { predicate: b.atom.predicate, args: wildcard(b.atom.args, PEOPLE_SCHEMA[b.atom.predicate].keyRoles) } }));
  }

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

  private makeSpeaking(): Speaking {
    const things = this.society.things;
    // A house: the inn, the smithy, or whose house it is (the first of those living there).
    const house = (id: string): string | undefined => {
      if (!id.startsWith('home:')) return undefined;
      const r = [...this.society.residents.values()].find((x) => `home:${x.home.building.id}` === id);
      return !r ? 'a house in town' : this.talk.names[r.def.home.building] ?? `${r.def.name}'s house`;
    };
    const named = (id: string): string => this.defs.get(id)?.name ?? this.talk.names[id] ?? house(id)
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
  /** Where the hero stands (world x, z): the one spoken to turns to them. */
  from?: { readonly x: number; readonly z: number };
  private held = -Infinity;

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
    // Set on something that cannot wait (a fight, fleeing): they say so and go on.
    if (this.talks.society.whereabouts(this.person, t).activity !== 'greet') {
      this.ended = true;
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, 'busy', { to: 'hero' }), moment: 'busy' };
    }
    const moment: SayWhen = this.talks.knowsHero(this.person, t) ? 'greet' : 'greetStranger';
    const text = this.talks.lineOf(this.person, moment, { to: 'hero' });
    this.talks.society.community.acquaint(this.person, { other: 'hero', familiarity: 0.2 }, t);
    return { speaker: this.person, to: 'hero', text, moment };
  }

  /** What the hero can say now. */
  topics(t: number): Topic[] {
    const c = this.talks.society.community, talk = this.talks.talk;
    const out: Topic[] = [
      { label: 'How are you keeping?', act: { function: 'social', topic: 'wellbeing' } },
      { label: 'What keeps you busy?', act: { function: 'social', topic: 'activity' } },
    ];
    if (talk.claims.foes_at) out.push({ label: 'Any trouble about? Foes, beasts?', act: { function: 'ask', query: { predicate: 'foes_at', args: { foe: { $var: 'foe' }, place: { $var: 'place' } } } } });
    if (talk.claims.hands_wanted) out.push({ label: 'Is anyone looking for help?', act: { function: 'ask', query: { predicate: 'hands_wanted', args: { place: { $var: 'place' }, by: { $var: 'by' } } } } });
    if (talk.claims.lost) out.push({ label: 'Has anyone lost anything?', act: { function: 'ask', query: { predicate: 'lost', args: { thing: { $var: 'thing' }, owner: { $var: 'owner' } } } } });
    if (talk.claims.weather_at) out.push({ label: 'How has the weather been?', act: { function: 'ask', query: { predicate: 'weather_at', args: { place: { $var: 'place' }, kind: { $var: 'kind' } } } } });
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

  /** The hero picks `topic` at `t`: the person's answer. */
  choose(topic: Topic, t: number): Said {
    this.asked.add(topic.label);
    return this.respond(topic.act, t, topic.ends);
  }

  /** The hero types `text` at `t`: read by the bounded parser; what it cannot read, the person did not follow. */
  hear(text: string, t: number): Said {
    this.talks.at(t);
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

  private respond(act: Act, t: number, ends = false): Said {
    this.talks.at(t);
    // Spoken to, they stay to answer (and go back to what they were doing once the hero is done).
    if (!ends) { this.held = t; this.talks.society.addressed(this.person, t, this.from); }
    if (act.function === 'greet') {
      const moment: SayWhen = this.talks.knowsHero(this.person, t) ? 'greet' : 'greetStranger';
      return { speaker: this.person, to: 'hero', text: this.talks.lineOf(this.person, moment, { to: 'hero' }), moment };
    }
    let text: string;
    try {
      const plan = this.session.core.respond(this.person, { ...structuredClone(act), speaker: 'hero' });
      text = answer(this.talks.speaking, plan as never, this.person, 'hero');
      this.lastWasClaim = ['ask', 'verify', 'opinion'].includes(String(plan.function)) && plan.results.length > 0;
    } catch {
      text = this.talks.lineOf(this.person, 'notFollowing', { to: 'hero' });
      this.lastWasClaim = false;
    }
    if (ends) this.ended = true;
    return { speaker: this.person, to: 'hero', text: sentence(text) };
  }
}
