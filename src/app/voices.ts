/**
 * The town heard (plan 3d, A8, A12): people's barks, their talk among themselves and the hero's talks with them,
 * as bubbles over their heads and lines in the local chat while within earshot. What is said comes from
 * people/talk (rules over what each believes and feels; Conversations for talk); this only decides when, near the
 * hero, and shows it. Barks and people's talk among themselves change nothing in the world (the society's day is the
 * same heard or not); the hero speaking to someone is a happening: they stop to answer.
 */
import type { TalkDef } from '../setting/contract';
import type { Residents } from './residents';
import type { Society } from '../people/society';
import { Talks, type Among, type Dealings, type HeroTalk, type Said, type TalkMark, type Topic } from '../people/talk/talks';
import type { Speech } from './speech';
import { solidBetween } from './sight';
import type { LocalChat } from './chat';
import { yawTowards } from '../game/walker';

/** Within this of the hero, what is said is heard and written down (m); a little further, half heard. */
const EARSHOT = 16, EDGE = 24;
/** Barks: each person within earshot is minded to say something every this many game minutes, give or take half. */
const TICK = 18;
/** Activities said as they begin (a moment's reaction would end before the next tick). */
const AT_ONCE: ReadonlySet<string> = new Set(['won_beside', 'freed_beside', 'leave_hurt', 'leave_home', 'leave_night']);
/** Someone this near counts as passing (m). */
const PASS = 3.2;
/** One come up to thank the hero speaks to them from this close (m). */
const THANK_AT = 3;
/** Near enough to call their thanks to the hero (m), once they have tried to come up for this long (minutes) and cannot. */
const THANK_CALL = 12, THANK_WAIT = 1.5;
/** The hero can talk with someone this near (m), and the talk ends when they are this far apart. */
const TALK_NEAR = 4, TALK_FAR = 7;
/** Someone this far above or below the hero is on another storey (m). */
const STOREY = 2.2;
/** The hero walking this far from where a talk began ends it (m). */
const WALK_OFF = 1.5;
/** The one talked to moved on this far (m) from where they stood when the talk's view was chosen: it is chosen again. */
const REFRAME = 0.6;
/** The same words are not heard again within this many game minutes, from anyone. */
const NOT_AGAIN = 20;
/** Barks of a moment everyone shares (the rain, the hour) are heard from one person, not from each in turn, within this (game minutes). */
const SAME_MOMENT = 15;
const SHARED_MOMENTS = new Set(['rain', 'lateOut', 'morning', 'evening']);
/** People this near each other at the same thing talk among themselves (m), and not again with each other for a while (game minutes). */
const TOGETHER = 6, APART = 40;
/** Reading time (s): a moment, and a little for every character. */
const read = (text: string, pace = 1) => (1.6 + text.length / 16) * pace;

const PACE = { slow: 1.25, even: 1, quick: 0.85 } as const;

/**
 * What the hero comes to know by talk, for the journal (by person id): someone met, something they were told when they
 * asked (`asked`), the town's news overheard, their word given (`said`).
 */
export type VoiceNote =
  | { readonly kind: 'met'; readonly who: string }
  | { readonly kind: 'heard'; readonly who: string; readonly text: string; readonly asked?: string; readonly marks?: readonly TalkMark[] }
  | { readonly kind: 'promised'; readonly who: string; readonly text: string; readonly said: string };

export class Voices {
  private talks: Talks | null = null;
  private society: Society | null = null;
  private readonly nextTick = new Map<string, number>();
  private readonly wasNear = new Map<string, boolean>();
  private readonly lastActivity = new Map<string, string>();
  /** Since when (minutes) each one come to thank the hero has been near them without getting up to them. */
  private readonly thankingSince = new Map<string, number>();
  /** The talk among people being heard: `news` when it is one the society had (`Society.exchangesSince`), heard out even as they go. */
  private gathering: { a: string; b: string; among: Among; wait: number; news: boolean } | null = null;
  /** The game minute up to which the society's talks have been looked at. */
  private exchangesSeen = -Infinity;
  private readonly parted = new Map<string, number>();
  private hero: HeroTalk | null = null;
  /** Told of what the hero comes to know (the journal). */
  noted: ((n: VoiceNote) => void) | null = null;
  /** The hero got `who` free (said by them, `freedThanks`): the deed is the game's to count. */
  freed: ((who: string) => void) | null = null;
  /**
   * Dealing at a stall (app/stallWindow.ts): what the hero says to see a keeper's wares, offered while the one talked
   * with keeps their stall (Society.dealsIn), and what opens its counter.
   */
  dealing: { readonly ask: string; open(person: string, society: Society): void } | null = null;
  private now = 0;
  /** What travellers can have of the town's keepers (a room, mending): the game's, once it is up. */
  deals?: Dealings;
  private heroAt = { x: 0, y: 0, z: 0 };
  /** Which way the hero faces (the walker's yaw: 0 faces −z). */
  private heroYaw = 0;

  constructor(
    private readonly residents: Pick<Residents, 'societyNow' | 'standing' | 'drawnAt'> & { readonly company?: () => Pick<Residents, 'societyNow' | 'drawnAt'> | null; readonly knockedDown?: (id: string) => boolean },
    private readonly talk: TalkDef,
    private readonly seed: number,
    private readonly speech: Speech,
    private readonly chat: LocalChat,
    private readonly heroWhere: () => { x: number; y: number; z: number },
    /** The camera holds a talk's view of `who`, at `at`, past `others` (on), or trails the hero again (off). */
    private readonly frame: (on: boolean, at?: { x: number; z: number }, others?: readonly { x: number; z: number }[], who?: string) => void = () => {},
    /** The world round a talk: foes still about (x, z), coins handed to the hero, and how seasoned the hero looks. */
    private readonly around: { readonly guarded?: (x: number, z: number) => boolean; readonly given?: (coins: number, from: string) => void; readonly heroLevel?: () => number } = {},
  ) {
    speech.hero = heroWhere;
  }

  /** Where the hero stood when the talk began: walking off ends it. */
  private talkFrom = { x: 0, z: 0 };
  /** Lines lately said, by text (game minute): the same words are not heard twice in a row. */
  private readonly lately = new Map<string, number>();
  /** When each shared moment's bark was last heard (game minute). */
  private readonly momentHeard = new Map<string, number>();

  /** The talks of the residents' society now (made again when the day is laid out again). */
  private current(): Talks | null {
    const s = this.residents.societyNow;
    if (!s) return null;
    if (s !== this.society) {
      this.society = s;
      this.talks = new Talks(s, this.talk, this.seed);
      this.talks.heroAt = () => this.heroAt;
      if (this.around.heroLevel) this.talks.heroLevel = this.around.heroLevel;
      if (this.around.guarded) this.talks.guardedAt = this.around.guarded;
      this.exchangesSeen = this.now;
      this.gathering = null;
      this.endTalk(false);
    }
    return this.talks;
  }

  /** Each frame, after the residents: who says what near the hero at game minute `t`. */
  overhear(dt: number, t: number, hero: { x: number; y: number; z: number }, yaw = this.heroYaw): void {
    this.chat.tick(dt);
    const talks = this.current();
    if (!talks) return;
    this.now = t;
    this.heroAt = hero;
    this.heroYaw = yaw;
    const s = talks.society;
    const near: string[] = [];
    // In a talk, the one talked with is listened to: the rest of the town's chatter goes unheard.
    const listening = this.hero !== null;
    for (const id of s.residents.keys()) {
      const at = this.residents.standing(id);
      if (!at) { this.wasNear.delete(id); continue; }
      const d = Math.hypot(at.x - hero.x, at.z - hero.z);
      if (d > EDGE) { this.wasNear.delete(id); this.nextTick.delete(id); continue; }
      near.push(id);
      const w = s.whereabouts(id, t);
      // (Asleep, or knocked down in a fight beside the hero: no word.)
      if (w.activity === 'sleep' || listening || this.residents.knockedDown?.(id)) continue;
      if (this.hero?.person === id || this.gathering?.a === id || this.gathering?.b === id) { this.lastActivity.set(id, w.activity); continue; }
      // Come up to thank the hero for one of their house freed: at their side, they speak to the hero (their thanks, what they give).
      // Held off by a crowd, a doorway the hero stands in, a wall: after a while near by they call to the hero from where they are.
      if (w.activity === 'thank_hero' && d < THANK_CALL) {
        const since = this.thankingSince.get(id) ?? t;
        this.thankingSince.set(id, since);
        if ((d < THANK_AT && this.within(id, THANK_AT)) || t - since > THANK_WAIT) { this.thankingSince.delete(id); this.lastActivity.set(id, w.activity); this.openWith(talks, id); return; }
      } else this.thankingSince.delete(id);
      // A greeting stopped them: they say so.
      const was = this.lastActivity.get(id);
      this.lastActivity.set(id, w.activity);
      if (w.activity === 'greet' && was !== undefined && was !== 'greet') { this.show(talks.bark(id, t, 'greet', 'hero')); continue; }
      // Taken up with something they say as it begins (a word beside the hero, leaving them): said at once, not at the next tick.
      if (AT_ONCE.has(w.activity) && was !== undefined && was !== w.activity) { this.show(talks.bark(id, t, 'tick')); continue; }
      // The hero passing close.
      const close = d < PASS;
      if (close && !this.wasNear.get(id) && w.activity !== 'greet') this.show(talks.bark(id, t, 'pass', 'hero'));
      this.wasNear.set(id, close);
      // Now and then, a word of their own.
      const next = this.nextTick.get(id);
      if (next === undefined) { this.nextTick.set(id, t + TICK * (0.5 + talks.barks.draw(id, t, 'first'))); continue; }
      if (t >= next) {
        this.nextTick.set(id, t + TICK * (0.5 + talks.barks.draw(id, t, 'tick')));
        this.show(talks.bark(id, t, 'tick'));
      }
    }
    if (!listening) this.company(t);
    if (!listening) this.among(dt, t, near);
    else if (this.gathering) this.part(this.gathering, t);
    if (this.hero) {
      this.hero.hold(t);
      const at = this.residents.standing(this.hero.person);
      if (!at || Math.hypot(at.x - hero.x, at.z - hero.z) > TALK_FAR || Math.hypot(this.talkFrom.x - hero.x, this.talkFrom.z - hero.z) > WALK_OFF) this.endTalk(false);
      else if (Math.hypot(at.x - this.framedAt.x, at.z - this.framedAt.z) > REFRAME && talks) this.frameTalk(talks, this.hero.person, at);
    }
  }

  /** The talks of those out with the hero when their settlement is not the one in focus (a camp holding someone of another place). */
  private companyTalks: Talks | null = null;

  /**
   * Those out with the hero whose settlement is not the one in focus (the hero at a camp where someone of another place is
   * held): what they say as it begins (a fight won, one got free, leaving) is said all the same.
   */
  private company(t: number): void {
    // (One just gone from the hero's side is no follower any more, and with the last of them gone there is no company:
    // their leaving is said all the same.)
    const r = this.residents.company?.() ?? this.companyLeft?.r, s = r?.societyNow;
    if (!r || !s || s === this.talks?.society) { this.companyLeft = null; return; }
    if (this.companyTalks?.society !== s) {
      this.companyTalks = new Talks(s, this.talk, this.seed);
      this.companyTalks.heroAt = () => this.heroAt;
    }
    const ids = new Set([...s.followers, ...(this.companyLeft?.r === r ? this.companyLeft.ids : [])]), still = new Set<string>();
    for (const id of [...ids].sort()) {
      const w = s.whereabouts(id, t), was = this.lastActivity.get(id);
      this.lastActivity.set(id, w.activity);
      if (s.followers.includes(id) || AT_ONCE.has(w.activity)) still.add(id);
      if (this.residents.knockedDown?.(id)) continue;
      if (AT_ONCE.has(w.activity) && was !== undefined && was !== w.activity) this.show(this.companyTalks.bark(id, t, 'tick'), { talks: this.companyTalks, speakerAt: () => r.drawnAt(id) });
    }
    this.companyLeft = still.size ? { r, ids: still } : null;
  }

  /** Those of the company's settlement last heard as with the hero or leaving them. */
  private companyLeft: { readonly r: Pick<Residents, 'societyNow' | 'drawnAt'>; readonly ids: ReadonlySet<string> } | null = null;

  /**
   * The hero got someone free (`freedThanks`, from the one freed): those out with them saw it, of whatever settlement
   * they are (one held at a camp may be of another place than those who came along).
   */
  private sawFree(said: Said): void {
    if (said.moment !== 'freedThanks') return;
    this.freed?.(said.speaker);
    const own = this.talks?.society, company = this.residents.company?.()?.societyNow;
    if (company && company !== own) company.sawHeroFree(this.now);
  }

  /** People together at the same thing, near the hero, talk among themselves; one such talk at a time is heard. */
  private among(dt: number, t: number, near: readonly string[]): void {
    const talks = this.talks!, s = talks.society;
    const g = this.gathering;
    // The society's own talks near the hero: what they told each other is what is heard (one at a time).
    const fresh = s.exchangesSince(this.exchangesSeen);
    if (fresh.length) this.exchangesSeen = fresh[fresh.length - 1].t;
    const heard = fresh.filter((e) => talks.newsIn(e.told).length && this.within(e.a, EARSHOT) && this.within(e.b, EARSHOT) && this.hero?.person !== e.a && this.hero?.person !== e.b).pop();
    if (heard && !g?.news) {
      if (g) this.part(g, t);
      this.gathering = { a: heard.a, b: heard.b, among: talks.among(heard.a, heard.b, heard.t, heard.told), wait: 0, news: true };
      return;
    }
    if (g) {
      const wa = s.whereabouts(g.a, t), wb = s.whereabouts(g.b, t);
      const apart = g.news ? !this.within(g.a, EDGE) || !this.within(g.b, EDGE) : wa.walking || wb.walking || wa.activity !== wb.activity || !near.includes(g.a) || !near.includes(g.b);
      if (apart) { this.part(g, t); return; }
      if ((g.wait -= dt) > 0) return;
      const said = g.among.turn(t);
      if (!said) { this.part(g, t); return; }
      g.wait = this.show(said);
      // The town's news, heard out (not their small talk).
      if (g.news && this.within(said.speaker, EARSHOT)) this.noted?.({ kind: 'heard', who: said.speaker, text: said.text });
      return;
    }
    for (const a of near) for (const b of near) {
      if (a >= b || this.hero?.person === a || this.hero?.person === b) continue;
      if ((this.parted.get(`${a}|${b}`) ?? -Infinity) > t) continue;
      const wa = s.whereabouts(a, t), wb = s.whereabouts(b, t);
      if (wa.walking || wb.walking || wa.activity !== wb.activity || wa.activity === 'sleep' || wa.hidden || wb.hidden) continue;
      if (Math.hypot(wa.x - wb.x, wa.z - wb.z) > TOGETHER) continue;
      this.gathering = { a, b, among: talks.among(a, b, t), wait: 0, news: false };
      return;
    }
  }

  /**
   * Where person `id` is drawn, when the hero could see them there: under the same roof, or both out of doors (null:
   * not drawn, or in a room the hero is not in, or out while the hero is in one). Nobody's words come through a house.
   */
  private seen(id: string): { x: number; y: number; z: number; head?: number } | null {
    const at = this.residents.drawnAt(id), s = this.residents.societyNow;
    if (!at || !s) return at;
    const hero = this.heroWhere();
    return s.houseRoomAt(at.x, at.z) === s.houseRoomAt(hero.x, hero.z) ? at : null;
  }

  /** Whether person `id` is seen within `r` of the hero. */
  private within(id: string, r: number): boolean {
    const at = this.seen(id);
    return !!at && Math.hypot(at.x - this.heroAt.x, at.z - this.heroAt.z) <= r;
  }

  private part(g: NonNullable<Voices['gathering']>, t: number): void {
    g.among.stop();
    this.parted.set(`${g.a}|${g.b}`, t + APART);
    this.gathering = null;
  }

  /** T: talk with whoever is nearest in front of the hero, or end the talk. */
  /** A fight broke in on the talk: it ends where it is, without farewells. */
  breakOff(): void { if (this.hero) this.endTalk(false); }

  toggleTalk(): void {
    if (this.hero) { this.endTalk(true); return; }
    const talks = this.current(), best = this.talkable();
    if (talks && best) this.openWith(talks, best);
  }

  /**
   * Who T would talk with now (their id), out of a talk: of those awake within reach and seen, the nearest in front of
   * the hero (one beside or behind counts as if twice or three times as far), and a stall's keeper across its counter
   * before a buyer at the hero's elbow.
   */
  talkable(): string | null {
    const s = this.talks?.society;
    if (!s || this.hero) return null;
    const hero = this.heroAt, fx = -Math.sin(this.heroYaw), fz = -Math.cos(this.heroYaw);
    let best: string | null = null, bestD = Infinity;
    for (const id of s.residents.keys()) {
      const at = this.residents.standing(id);
      // (Not through a floor: someone on the storey above or below is out of reach.)
      if (!at || s.whereabouts(id, this.now).activity === 'sleep' || Math.abs(at.y - hero.y) > STOREY) continue;
      const dx = at.x - hero.x, dz = at.z - hero.z, d = Math.hypot(dx, dz);
      if (d > TALK_NEAR) continue;
      // (At a counter, its keeper before a buyer standing at it beside the hero.)
      const ahead = d > 0.01 ? (dx * fx + dz * fz) / d : 1, keeper = ahead > 0.3 && s.dealsIn(id, this.now) ? 0.4 : 1;
      // (One held, bound at a camp, before whoever came along with the hero and is always at their elbow: the hero has come
      // to cut them loose. One along is talked to by facing them.)
      const held = s.captive(id) ? 0.4 : 1, along = s.followers.includes(id) && !(ahead > 0.6) ? 2.5 : 1;
      const score = d * keeper * held * along * (ahead > 0.6 ? 1 : ahead > 0 ? 2 : 3);
      if (score < bestD && !this.walledOff(at)) { best = id; bestD = score; }
    }
    return best;
  }

  /** Whether a wall, a rock or a floor stands between the hero's head and someone at `at` (their feet): nobody is talked to through one. */
  private walledOff(at: { x: number; y: number; z: number }): boolean {
    const h = this.heroAt, s = this.speech, eye = { x: h.x, y: h.y + 1.5, z: h.z }, them = { x: at.x, y: at.y + 1.5, z: at.z };
    return !!s.floors?.(eye.x, eye.y, eye.z, at.x, at.y + 1, at.z) || (!!s.solid && solidBetween(eye, them, s.solid, 0.3, h.y + 1.2));
  }

  /** Where the one talked to stood when the talk's view was chosen: once they have moved on from there (still stopping, turning to the hero), it is chosen again. */
  private framedAt = { x: 0, z: 0 };

  /** The talk's view of `id`, standing `at`, past the others about. */
  private frameTalk(talks: Talks, id: string, at: { x: number; z: number }): void {
    const others: { x: number; z: number }[] = [];
    for (const o of talks.society.residents.keys()) {
      const p = o === id ? null : this.residents.standing(o);
      if (p && Math.hypot(p.x - at.x, p.z - at.z) < EARSHOT) others.push(p);
    }
    this.framedAt = { x: at.x, z: at.z };
    this.frame(true, at, others, id);
  }

  /** The hero greets `id` and the talk with them is open. */
  private openWith(talks: Talks, id: string): void {
    if (this.gathering && (this.gathering.a === id || this.gathering.b === id)) this.part(this.gathering, this.now);
    this.hero = talks.withHero(id, this.now);
    this.hero.deals = this.deals;
    this.hero.from = { x: this.heroAt.x, z: this.heroAt.z };
    this.hero.guarded = () => { const at = this.residents.standing(id); return !!at && !!this.around.guarded?.(at.x, at.z); };
    this.talkFrom = { x: this.heroAt.x, z: this.heroAt.z };
    const at = this.residents.standing(id);
    if (at) this.frameTalk(talks, id, at);
    this.noted?.({ kind: 'met', who: id });
    // (To one tied up at a raiders' camp, the hero does not pass the time of day.)
    this.heroSays(talks.society.captive(id) ? 'Easy. I\'m here to help.' : 'Good day.');
    this.show(this.hero.open(this.now));
    if (this.hero.ended) { this.endTalk(false); return; }
    this.offerTopics();
  }

  /** The hero typed a line: to whoever they talk with (or the nearest, who is then talked with), else said aloud. */
  typed(text: string): void {
    if (!this.hero) {
      this.toggleTalk();
      if (!this.hero) { this.heroSays(text); return; }
    }
    this.heroSays(text);
    const h = this.hero!;
    this.answered(h, h.hear(text, this.now), text);
  }

  /**
   * What `h`'s person said to the hero (`asked`: the hero's words; `deed`: their word given): shown and, if it tells
   * something or holds the hero's word, written in the journal; then the talk goes on, or ends (and what follows it, a
   * night's sleep, comes).
   */
  private answered(h: HeroTalk, said: Said, asked: string, deed?: Topic['deed']): void {
    this.show(said);
    this.sawFree(said);
    if (deed && (deed.kind === 'help' || deed.kind === 'dissuade' || deed.kind === 'join')) this.noted?.({ kind: 'promised', who: h.person, said: asked, text: said.text });
    else if (said.told) this.noted?.({ kind: 'heard', who: h.person, text: said.text, asked, ...(said.marks?.length ? { marks: said.marks } : {}) });
    // (Asked in so many words to buy or sell, one keeping their stall opens its counter.)
    if (h.tradeAsked) { h.tradeAsked = false; this.openCounter(h.person); }
    if (h.ended) this.endTalk(false); else this.offerTopics();
    said.then?.();
  }

  /** The counter of the stall `person` keeps, if they keep it now. */
  private openCounter(person: string): void {
    const s = this.talks?.society;
    if (this.dealing && s?.dealsIn(person, this.now)) this.dealing.open(person, s);
  }

  /** In a talk: what the hero can say now, offered in the chat. */
  private offerTopics(): void {
    const h = this.hero;
    if (!h) { this.chat.showChoices(null); return; }
    // One keeping their stall: first of all, their wares.
    const deal = this.dealing, sells = deal && this.talks?.society.dealsIn(h.person, this.now);
    const wares = deal && sells ? [{ label: deal.ask, pick: () => { if (this.hero !== h) return; this.heroSays(deal.ask); this.openCounter(h.person); } }] : [];
    this.chat.showChoices([...wares, ...h.topics(this.now).map((topic) => ({
      label: topic.label,
      farewell: !!topic.ends,
      pick: () => {
        if (this.hero !== h) return;
        this.heroSays(topic.label);
        this.answered(h, h.choose(topic, this.now), topic.label, topic.deed);
      },
    }))]);
  }

  private endTalk(sayFarewell: boolean): void {
    const h = this.hero;
    this.hero = null;
    this.chat.showChoices(null);
    if (h) this.frame(false);
    if (h && sayFarewell && !h.ended) {
      this.heroSays('Farewell.');
      this.show(h.choose({ label: 'Farewell.', act: { function: 'farewell' }, ends: true }, this.now));
    }
  }

  /** `person` says `text` to the hero (over their head, in the chat), as in a talk. */
  keeperSays(person: string, text: string): void {
    this.show({ speaker: person, to: 'hero', text });
  }

  private heroSays(text: string): void {
    this.speech.say(text, () => this.heroWhere(), 'hero', read(text));
    this.chat.heard('You', text, 'hero');
  }

  /** A line said: over the speaker's head, and in the chat if within earshot. How long it is shown (s). */
  /** `of`: the talks and the body of one whose settlement is not the one in focus (one out with the hero, app/peopleNear.ts `company`). */
  private show(said: Said | null, of?: { readonly talks: Talks; readonly speakerAt: () => { x: number; y: number; z: number } | null }): number {
    if (!said) return 0;
    // Barks the same as words lately heard (from them or another) are let go.
    if (said.to !== 'hero' || this.hero?.person !== said.speaker) {
      const last = this.lately.get(said.text);
      if (last !== undefined && this.now - last < NOT_AGAIN) return 0;
    }
    if (said.moment && SHARED_MOMENTS.has(said.moment)) {
      const last = this.momentHeard.get(said.moment);
      if (last !== undefined && this.now - last < SAME_MOMENT) return 0;
    }
    this.lately.set(said.text, this.now);
    // Only those seen are heard (nobody speaks from where no body is, or through a house's walls), except words to the hero
    // from the one they talk with or one handing them something: those are by the hero, wherever their body is drawn.
    const byHero = !of && said.to === 'hero' && (!!said.coins || this.hero?.person === said.speaker);
    const talks = of?.talks ?? this.talks;
    const seen = () => (of ? of.speakerAt() : this.seen(said.speaker) ?? (byHero ? this.residents.drawnAt(said.speaker) ?? this.residents.standing(said.speaker) ?? this.heroWhere() : null));
    const def = talks?.society.residents.get(said.speaker)?.def;
    if (said.coins) this.around.given?.(said.coins, def?.name ?? said.speaker);
    const secs = read(said.text, PACE[def?.voice?.pace ?? 'even']);
    const at = seen();
    const d = at ? Math.hypot(at.x - this.heroAt.x, at.z - this.heroAt.z) : Infinity;
    if (d > EDGE) return secs;
    talks?.hear(said.text, this.now);
    if (said.moment && SHARED_MOMENTS.has(said.moment)) this.momentHeard.set(said.moment, this.now);
    this.speech.say(said.text, seen, `p:${said.speaker}`, secs);
    // (By name, as over their head: convenient over realistic, Arnd 2 Dec.)
    const name = def?.name ?? said.speaker;
    this.chat.heard(name, said.text, d > EARSHOT ? 'far' : 'say');
    // (Said to the hero unasked, a plea naming where the raiders keep: written down as what the hero was told. In a talk,
    // `answered` writes it.)
    if (said.to === 'hero' && said.marks?.length && this.hero?.person !== said.speaker) this.noted?.({ kind: 'heard', who: said.speaker, text: said.text, marks: said.marks });
    return secs;
  }

  /**
   * For screenshots (`talk=<person>&topics=1,3`): the hero is put before `person` and talks with them, picking the
   * topics given (by their number) one after another. True once done (the person is drawn and the talk open).
   */
  stage(person: string, topics: readonly string[], put: (x: number, y: number, z: number, yaw: number) => void): boolean {
    const talks = this.current();
    const at = this.residents.standing(person);
    if (!talks || !at || !talks.society.residents.has(person)) return false;
    // Two metres before them, where they look (so in the same room or yard as they are), facing them.
    const yaw = talks.society.whereabouts(person, this.now).yaw;
    const x = at.x - Math.sin(yaw) * 2, z = at.z - Math.cos(yaw) * 2;
    put(x, at.y, z, yawTowards(at.x - x, at.z - z));
    this.heroAt = { x, y: at.y, z };
    if (this.hero) this.endTalk(false);
    this.openWith(talks, person);
    for (const n of topics) {
      const h = this.hero;
      if (!h) break;
      const topic = h.topics(this.now)[Number(n) - 1];
      if (!topic) continue;
      this.heroSays(topic.label);
      this.show(h.choose(topic, this.now));
      if (h.ended) this.endTalk(false);
    }
    this.offerTopics();
    return true;
  }

  /** The talk the hero is in, with whom (for the checks). */
  get talkingWith(): string | null { return this.hero?.person ?? null; }
}
