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
import { Talks, type Among, type HeroTalk, type Said } from '../people/talk/talks';
import type { Speech } from './speech';
import type { LocalChat } from './chat';
import { yawTowards } from '../game/walker';

/** Within this of the hero, what is said is heard and written down (m); a little further, half heard. */
const EARSHOT = 16, EDGE = 24;
/** Barks: each person within earshot is minded to say something every this many game minutes, give or take half. */
const TICK = 18;
/** Someone this near counts as passing (m). */
const PASS = 3.2;
/** The hero can talk with someone this near (m), and the talk ends when they are this far apart. */
const TALK_NEAR = 4, TALK_FAR = 7;
/** The hero walking this far from where a talk began ends it (m). */
const WALK_OFF = 1.5;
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

export class Voices {
  private talks: Talks | null = null;
  private society: Society | null = null;
  private readonly nextTick = new Map<string, number>();
  private readonly wasNear = new Map<string, boolean>();
  private readonly lastActivity = new Map<string, string>();
  /** The talk among people being heard: `news` when it is one the society had (`Society.exchangesSince`), heard out even as they go. */
  private gathering: { a: string; b: string; among: Among; wait: number; news: boolean } | null = null;
  /** The game minute up to which the society's talks have been looked at. */
  private exchangesSeen = -Infinity;
  private readonly parted = new Map<string, number>();
  private hero: HeroTalk | null = null;
  /** Those the hero has talked with: named in the chat by name, the rest as a stranger sees them ("The smith"). */
  private readonly met = new Set<string>();
  private now = 0;
  private heroAt = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly residents: Pick<Residents, 'societyNow' | 'standing' | 'drawnAt'>,
    private readonly talk: TalkDef,
    private readonly seed: number,
    private readonly speech: Speech,
    private readonly chat: LocalChat,
    private readonly heroWhere: () => { x: number; y: number; z: number },
    /** The camera holds a talk's view of the one at `at` past `others` (on), or trails the hero again (off). */
    private readonly frame: (on: boolean, at?: { x: number; z: number }, others?: readonly { x: number; z: number }[]) => void = () => {},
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
      this.exchangesSeen = this.now;
      this.gathering = null;
      this.endTalk(false);
    }
    return this.talks;
  }

  /** Each frame, after the residents: who says what near the hero at game minute `t`. */
  overhear(dt: number, t: number, hero: { x: number; y: number; z: number }): void {
    this.chat.tick(dt);
    const talks = this.current();
    if (!talks) return;
    this.now = t;
    this.heroAt = hero;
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
      if (w.activity === 'sleep' || listening) continue;
      if (this.hero?.person === id || this.gathering?.a === id || this.gathering?.b === id) { this.lastActivity.set(id, w.activity); continue; }
      // A greeting stopped them: they say so.
      const was = this.lastActivity.get(id);
      this.lastActivity.set(id, w.activity);
      if (w.activity === 'greet' && was !== undefined && was !== 'greet') { this.show(talks.bark(id, t, 'greet', 'hero')); continue; }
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
    if (!listening) this.among(dt, t, near);
    else if (this.gathering) this.part(this.gathering, t);
    if (this.hero) {
      this.hero.hold(t);
      const at = this.residents.standing(this.hero.person);
      if (!at || Math.hypot(at.x - hero.x, at.z - hero.z) > TALK_FAR || Math.hypot(this.talkFrom.x - hero.x, this.talkFrom.z - hero.z) > WALK_OFF) this.endTalk(false);
    }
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

  /** Who has been heard as each stranger's title ("the sailor's wife"), in the order first heard. */
  private readonly titled = new Map<string, string[]>();

  /** How person `id`, not yet met, is named in the chat: by `known`, and two who share it told apart ("The other sailor's wife"). */
  private seenAs(id: string, known: string): string {
    const ids = this.titled.get(known) ?? [];
    if (!ids.includes(id)) { ids.push(id); this.titled.set(known, ids); }
    const i = ids.indexOf(id), bare = known.replace(/^(the|a|an) /i, '');
    const title = i === 0 ? known : i === 1 ? `the other ${bare}` : `a ${['third', 'fourth', 'fifth'][i - 2] ?? 'further'} ${bare}`;
    return title.replace(/^./, (c) => c.toUpperCase());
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
  toggleTalk(): void {
    if (this.hero) { this.endTalk(true); return; }
    const talks = this.current();
    if (!talks) return;
    const s = talks.society, hero = this.heroAt;
    let best: string | null = null, bestD = TALK_NEAR;
    for (const id of s.residents.keys()) {
      const at = this.residents.standing(id);
      if (!at || s.whereabouts(id, this.now).activity === 'sleep') continue;
      const d = Math.hypot(at.x - hero.x, at.z - hero.z);
      if (d < bestD) { best = id; bestD = d; }
    }
    if (best) this.openWith(talks, best);
  }

  /** The hero greets `id` and the talk with them is open. */
  private openWith(talks: Talks, id: string): void {
    if (this.gathering && (this.gathering.a === id || this.gathering.b === id)) this.part(this.gathering, this.now);
    this.hero = talks.withHero(id, this.now);
    this.hero.from = { x: this.heroAt.x, z: this.heroAt.z };
    this.met.add(id);
    this.talkFrom = { x: this.heroAt.x, z: this.heroAt.z };
    const at = this.residents.standing(id);
    if (at) {
      const others: { x: number; z: number }[] = [];
      for (const o of talks.society.residents.keys()) {
        const p = o === id ? null : this.residents.standing(o);
        if (p && Math.hypot(p.x - at.x, p.z - at.z) < EARSHOT) others.push(p);
      }
      this.frame(true, at, others);
    }
    this.heroSays('Good day.');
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
    this.show(h.hear(text, this.now));
    if (h.ended) this.endTalk(false); else this.offerTopics();
  }

  /** In a talk: what the hero can say now, offered in the chat. */
  private offerTopics(): void {
    const h = this.hero;
    if (!h) { this.chat.showChoices(null); return; }
    this.chat.showChoices(h.topics(this.now).map((topic) => ({
      label: topic.label,
      pick: () => {
        if (this.hero !== h) return;
        this.heroSays(topic.label);
        this.show(h.choose(topic, this.now));
        if (h.ended) this.endTalk(false); else this.offerTopics();
      },
    })));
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

  private heroSays(text: string): void {
    this.speech.say(text, () => this.heroWhere(), 'hero', read(text));
    this.chat.heard('You', text, 'hero');
  }

  /** A line said: over the speaker's head, and in the chat if within earshot. How long it is shown (s). */
  private show(said: Said | null): number {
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
    const def = this.talks?.society.residents.get(said.speaker)?.def;
    const secs = read(said.text, PACE[def?.voice?.pace ?? 'even']);
    // Only those seen are heard: nobody speaks from where no body is, or through a house's walls.
    const at = this.seen(said.speaker);
    const d = at ? Math.hypot(at.x - this.heroAt.x, at.z - this.heroAt.z) : Infinity;
    if (d > EDGE) return secs;
    this.talks?.hear(said.text, this.now);
    if (said.moment && SHARED_MOMENTS.has(said.moment)) this.momentHeard.set(said.moment, this.now);
    this.speech.say(said.text, () => this.seen(said.speaker), `p:${said.speaker}`, secs);
    const name = !def ? said.speaker : this.met.has(said.speaker) ? def.name : this.seenAs(said.speaker, def.known);
    this.chat.heard(name, said.text, d > EARSHOT ? 'far' : 'say');
    return secs;
  }

  /**
   * For screenshots (`talk=<person>&topics=1,3`): the hero is put before `person` and talks with them, picking the
   * topics given (by their number) one after another. True once done (the person is drawn and the talk open).
   */
  stage(person: string, topics: readonly string[], put: (x: number, z: number, yaw: number) => void): boolean {
    const talks = this.current();
    const at = this.residents.standing(person);
    if (!talks || !at || !talks.society.residents.has(person)) return false;
    // Two metres before them, where they look (so in the same room or yard as they are), facing them.
    const yaw = talks.society.whereabouts(person, this.now).yaw;
    const x = at.x - Math.sin(yaw) * 2, z = at.z - Math.cos(yaw) * 2;
    put(x, z, yawTowards(at.x - x, at.z - z));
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

  /** Whether the hero has talked with person `id` (and so knows their name). */
  hasMet(id: string): boolean { return this.met.has(id); }

  /** The talk the hero is in, with whom (for the checks). */
  get talkingWith(): string | null { return this.hero?.person ?? null; }
}
