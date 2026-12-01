/**
 * Adventron's English for Conversations (solarpolis-dialogue; plan 3d, A12): its bounded parser reads what the hero
 * types, its core answers from each person's own evidence, and its turn policy runs people's talk among themselves;
 * the words are ours. Every line a person says comes from their own voice or their temperament's shared lines
 * (setting talk), and claims are put in the setting's words, so nothing modern or out of the world is ever said.
 *
 * The module wraps Conversations' English: interpreting stays theirs, realizing (`realize` for answers to the hero,
 * `realizeBubble` for turns among people) is the host's `Speaking`. Pure.
 */
import { englishModule, type EnglishResources } from 'solarpolis-dialogue/english';
import type { Atom, Evidence, LanguageAdapter, LanguageModule, LanguageSchema, Metadata, Plan } from 'solarpolis-dialogue';
import type { SayWhen } from '../../setting/contract';
import type { Slots } from './voice';

/** What the module asks of the host: a person's line at a moment, names, and a claim in words. */
export interface Speaking {
  /** `speaker`'s line at `moment` to `to`, slots filled, chosen so it is not said again too soon. */
  line(speaker: string, moment: SayWhen, slots?: Slots & { readonly to?: string }): string;
  /** How `speaker` is feeling: low (wellLow) or not. */
  low(speaker: string): boolean;
  /** The topics `speaker` likes to talk of (`cares` ids in their voice: name and why). */
  topic(speaker: string, id: string): { readonly name: string; readonly why: readonly string[] } | null;
  /** First topic of theirs, if any (id). */
  firstTopic(speaker: string): string | null;
  /** A claim as `speaker` says it (a clause, no full stop). */
  claim(atom: Atom, speaker: string): string;
  /** A claim as a question. */
  ask(atom: Atom | { predicate: string; args: Record<string, unknown> }, speaker: string): string;
  /** A name for `id` (a person, a place, a kind). */
  name(id: string): string;
  /** A seeded choice among `options` for `speaker`, by `key`. */
  choose(speaker: string, options: readonly string[], key: string): string;
}

/** A sentence: capital first, one full stop unless it ends in ! or ?. */
export const sentence = (s: string): string => {
  const t = s.trim();
  return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.') : t;
};

/** Pieces for a bubble: whole sentences, each at most 90 characters (Conversations' bubble contract). */
export function pieces(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(/[^.!?]+[.!?]+["'’”]*|[^.!?]+$/g) ?? []) {
    let piece = '';
    for (const w of raw.trim().split(/\s+/)) {
      if ((piece + ' ' + w).trim().length > 90) { if (piece) out.push(piece); piece = w; } else piece = (piece + ' ' + w).trim();
    }
    if (piece) {
      const last = out.length - 1;
      if (last >= 0 && out[last].length + 1 + piece.length <= 90 && /[.!?]["'’”]*$/.test(out[last])) out[last] += ' ' + piece;
      else out.push(piece);
    }
  }
  return out.length ? out : ['...'];
}

/** What one piece of evidence comes to in words: the claim, hedged when only heard or worked out. */
function said(s: Speaking, e: Evidence, speaker: string): string {
  const claim = s.claim(e.atom, speaker);
  return sentence(e.certainty === 'reported' ? `I heard ${claim}` : e.certainty === 'inferred' ? `I think ${claim}` : claim);
}

/** How `speaker` knows `e`: saw it, or who told them. */
function source(s: Speaking, e: Evidence | undefined, speaker: string, to?: string): string {
  const teller = e?.source?.speaker;
  if (e && e.certainty !== 'reported' && !teller) return s.line(speaker, 'sawIt', { to });
  return s.line(speaker, 'toldBy', { to, who: teller ? s.name(teller) : 'someone' });
}

/** An answer to the hero: the plan the core worked out from `speaker`'s own evidence, in their voice. */
export function answer(s: Speaking, plan: Plan & { social?: { topic: string; prompt?: string }; outcome?: string; plans?: Plan[]; report?: Evidence }, speaker: string, to: string): string {
  const fn = plan.function;
  if (fn === 'sequence' && plan.plans) return [...new Set(plan.plans.map((p) => answer(s, p, speaker, to)))].join(' ');
  if (fn === 'greet') return s.line(speaker, 'greet', { to });
  if (fn === 'farewell') return s.line(speaker, 'farewell', { to });
  if (fn === 'thank') return s.line(speaker, 'thanked', { to });
  if (fn === 'social' || plan.social) {
    const topic = plan.social?.topic ?? 'repair';
    if (topic === 'greeting') return s.line(speaker, 'greet', { to });
    if (topic === 'farewell') return s.line(speaker, 'farewell', { to });
    if (topic === 'wellbeing' || topic === 'reciprocal' || topic === 'wellbeing_reason') return `${s.line(speaker, s.low(speaker) ? 'wellLow' : 'wellGood', { to })} ${s.line(speaker, 'askBack', { to })}`;
    if (topic === 'user_state' || topic === 'appreciation') return s.line(speaker, 'heard', { to });
    if (['activity', 'interest', 'identity', 'interest_detail', 'activity_reason', 'interest_reason', 'reason'].includes(topic)) {
      const id = s.firstTopic(speaker);
      const t = id ? s.topic(speaker, id) : null;
      if (!t) return s.line(speaker, 'musing', { to });
      return `${s.line(speaker, 'talkOf', { to, thing: t.name })} ${t.why.length ? s.choose(speaker, t.why, `why:${id}`) : ''}`.trim();
    }
    return s.line(speaker, 'notFollowing', { to });
  }
  if (fn === 'ask_evidence') return plan.results.length ? source(s, plan.results[0].primary, speaker, to) : s.line(speaker, 'dontKnow', { to });
  if (fn === 'assert') return s.line(speaker, 'heard', { to });
  if (fn === 'verify') {
    if (plan.outcome === 'supported') return `${s.line(speaker, 'agree', { to })} ${plan.results.map((g) => said(s, g.primary, speaker)).join(' ')}`.trim();
    if (plan.outcome === 'opposed' || plan.outcome === 'conflicted') return plan.results.map((g) => said(s, g.primary, speaker)).join(' ') || s.line(speaker, 'dontKnow', { to });
    return s.line(speaker, 'dontKnow', { to });
  }
  if (fn === 'ask' || fn === 'opinion' || fn === 'ask_reason') {
    return plan.results.length ? plan.results.slice(0, 2).map((g) => said(s, g.primary, speaker)).join(' ') : s.line(speaker, 'dontKnow', { to });
  }
  return s.line(speaker, 'notFollowing', { to });
}

/** A turn of people's talk among themselves (Conversations' bubble moves), in the speaker's voice. */
export function bubble(s: Speaking, move: {
  kind: string; speaker?: string; to?: string; pursuit?: string; act?: { query?: { predicate?: string; args?: Record<string, unknown> } } | null;
  plan?: Plan | null; evidence?: Evidence;
}): string {
  const who = move.speaker ?? '', to = move.to;
  switch (move.kind) {
    case 'greeting': return s.line(who, 'greet', { to });
    case 'wellbeing': return `${s.line(who, s.low(who) ? 'wellLow' : 'wellGood', { to })} ${s.line(who, 'askBack', { to })}`;
    case 'reciprocal': return s.line(who, s.low(who) ? 'wellLow' : 'wellGood', { to });
    case 'pursuit': return s.line(who, 'talkOf', { to, thing: s.topic(who, move.pursuit ?? '')?.name ?? 'my work' });
    case 'pursuit-question': return s.line(who, 'askWhy', { to });
    case 'pursuit-answer': { const t = s.topic(who, move.pursuit ?? ''); return t?.why.length ? s.choose(who, t.why, `why:${move.pursuit}`) : s.line(who, 'musing', { to }); }
    case 'opinion': case 'reflection-response': case 'home-response': return s.line(who, 'agree', { to });
    case 'reflection': case 'home': return s.line(who, 'musing', { to });
    case 'question': return move.act?.query?.predicate ? s.ask(move.act.query as { predicate: string; args: Record<string, unknown> }, who) : s.line(who, 'musing', { to });
    case 'answer': return move.plan?.results.length ? move.plan.results.slice(0, 1).map((g) => said(s, g.primary, who)).join(' ') : s.line(who, 'dontKnow', { to });
    case 'source-question': return s.line(who, 'askSource', { to });
    case 'source': return source(s, move.evidence, who, to);
    case 'acknowledge': return s.line(who, 'heard', { to });
    case 'unknown-response': return s.line(who, 'agree', { to });
    default: return s.line(who, 'musing', { to });
  }
}

/** The language module: Conversations' English for reading, `speaking` for every word said. */
export function adventronEnglish(speaking: Speaking): LanguageModule<EnglishResources> {
  return {
    apiVersion: 1, locale: 'en',
    validateResources: (r: EnglishResources, schema: LanguageSchema) => englishModule.validateResources(r, schema),
    create(args: { resources: EnglishResources; schema: LanguageSchema; options?: Metadata }) {
      const base = englishModule.create(args) as LanguageAdapter & { interpret(text: string, ctx: unknown): unknown };
      const adapter = {
        locale: 'en',
        bubbleVersion: 1,
        interpret: (text: string, ctx: unknown) => base.interpret(text, ctx),
        name: (id: string) => speaking.name(id),
        label: (act: unknown) => base.label(act as never),
        npcLine: (...a: unknown[]) => (base.npcLine as (...x: unknown[]) => unknown)(...a),
        realize: (plan: Plan, actor: { id: string }) => answer(speaking, plan, actor.id, 'hero'),
        realizeBubble: (move: Parameters<typeof bubble>[1], actor: { id: string }) => pieces(bubble(speaking, { ...move, speaker: move.speaker ?? actor.id })),
      } as never;
      return adapter;
    },
  } as never;
}

/**
 * The setting's own readings for Conversations' bounded parser (its `constructions`, tried after greetings and thanks):
 * questions people here ask that its shared grammar does not read. Each gives a semantic act, never an answer.
 */
export function readings(predicates: readonly string[]): ((language: unknown, raw: string) => object | null)[] {
  const talked = (p: string) => predicates.includes(p);
  const free = (p: string, roles: string[]) => ({ function: 'ask', query: { predicate: p, args: Object.fromEntries(roles.map((r) => [r, { $var: r }])) } });
  const rules: [RegExp, () => object | null][] = [
    [/\b(what (do|did) you do|what('?s| is) your (work|trade|craft)|keeps? you busy|for a living|what are you doing)\b/, () => ({ function: 'social', topic: 'activity' })],
    [/\b(who are you|your name|what are you called)\b/, () => ({ function: 'social', topic: 'identity' })],
    [/\b(goblins?|wolf|wolves|bandits?|trolls?|undead|foes?|beasts?|monsters?|danger|trouble)\b/, () => (talked('foes_at') ? free('foes_at', ['foe', 'place']) : null)],
    [/\b(weather|rain(ing|ed|s)?|storms?|sunny|wet)\b/, () => (talked('weather_at') ? free('weather_at', ['place', 'kind']) : null)],
    [/\b(news|what'?s new|heard anything|anything happen|strangers?|newcomers?)\b/, () => (talked('stranger_at') ? free('stranger_at', ['who', 'place']) : null)],
  ];
  return [(_language: unknown, raw: string) => {
    const text = raw.toLowerCase();
    for (const [re, act] of rules) if (re.test(text)) return act();
    return null;
  }];
}
