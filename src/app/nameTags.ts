/**
 * Names over heads: everyone who comes near enough (a person of a settlement, one out with the hero, a creature of the
 * wild) has a name over them, clearer the nearer they are, gone when they are behind a wall or off the screen.
 *
 * A person by their name, and under it what they do when the hero has dealings with it (people/overHead.ts: Arnd chose
 * convenient over realistic, so names are not first learned). A creature by what it is, in the colour of
 * how it stands against the hero (D69 con), as the fight's hud names it. A name sits just over the head; a speaker's
 * words (app/speech.ts) take its place while they show, and no name lies over anyone's words.
 */
import { Vector3, type Camera } from 'three/webgpu';
import { overlay } from './dom';
import { behindWall, fromEye, nearestFirst, onScreen, overlaps, type Floors, type ScreenBox, type Solid } from './sight';
import './hud.css';

/** Where someone stands (their feet), and how high over them the top of their head is as drawn (m); null: gone. */
export type TagWhere = () => { x: number; y: number; z: number; head?: number } | null;

/** Someone near who may be named. */
export interface Tagged {
  /** Who it is (the same from look to look; a person's is their speech bubble's key, `p:<id>`). */
  readonly key: string;
  readonly text: string;
  /** What they do, written smaller under the name ("Smith"). */
  readonly what?: string;
  /** How it is written: a person, a creature (in `colour`). */
  readonly kind: 'person' | 'creature';
  readonly colour?: string;
  readonly where: TagWhere;
  /** The top of them over their feet when `where` does not say (m). */
  readonly top: number;
}

/** Those near enough to be looked for: each source adds those within `r` of (x, z). */
export type TagSource = (x: number, z: number, r: number, out: Tagged[]) => void;

/** People are named out to this far from the camera (m), fully up to the first; creatures further (they are a danger). */
const PERSON: readonly [number, number] = [13, 21], CREATURE: readonly [number, number] = [22, 34];
/** Those near are looked for again this often (s), and at most this many are named at once, the nearest. */
const SCAN_EVERY = 0.25, MOST = 24;
/** How often each one named is looked for behind walls (s). */
const SIGHT_EVERY = 0.3;
/** A name floats this far over the top of the head (m). */
const LIFT = 0.12;
/** Names keep this far apart on the screen (px), and this far below its top (the hud). */
const GAP_PX = 2, TOP_PX = 56;
/** A speech bubble's tail hangs this far under its box (px, hud.css): names keep clear of it too. */
const TAIL_PX = 10;

interface Tag {
  readonly el: HTMLDivElement;
  who: Tagged;
  /** Its box (px), measured when its text was set. */
  w: number;
  h: number;
  look: number;
  hidden: boolean;
  /** The opacity last written (written again only when changed). */
  shown: number;
}

export class NameTags {
  private readonly box = overlay('names', 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:5') as HTMLDivElement;
  private readonly tags = new Map<string, Tag>();
  private readonly sources: TagSource[] = [];
  private readonly at = new Vector3();
  private readonly found: Tagged[] = [];
  private scan = 0;
  /** Whether something solid stands at a point: one behind it is not named. */
  solid: Solid | null = null;
  /** Whether a floor lies between the eye and a point (one of them upstairs). */
  floors: Floors | null = null;
  /** Names shown at all (the settings may turn them off). */
  on = true;

  constructor(private readonly camera: Camera, private readonly speech: { readonly placed: readonly ScreenBox[]; readonly showing: ReadonlySet<string> }) {
    // (Measured again once the book hand has come: measured in the fallback face, a name's box is too wide and crowds others out.)
    document.fonts?.addEventListener?.('loadingdone', () => { for (const t of this.tags.values()) t.w = 0; });
  }

  /** Those of `source` are named when near. */
  add(source: TagSource): void { this.sources.push(source); }

  /** How many are named this frame (for the checks). */
  get count(): number { let n = 0; for (const t of this.tags.values()) if (t.shown > 0) n++; return n; }

  /** The names shown, nearest first (for the checks). */
  get names(): string[] { return [...this.tags.values()].filter((t) => t.shown > 0).map((t) => t.who.text); }

  /** Each frame, after the speech bubbles are placed: the names put over those near. */
  overHeads(dt: number): void {
    const cam = this.camera.position;
    if (!this.on) { for (const t of this.tags.values()) this.hide(t); return; }
    if ((this.scan -= dt) <= 0) { this.scan = SCAN_EVERY; this.lookAbout(cam.x, cam.z); }
    // (The camera as it is this frame; Speech.hover brought its matrices on.)
    const shown: { t: Tag; x: number; y: number; far: number; a: number }[] = [];
    for (const t of this.tags.values()) {
      const p = t.who.where();
      const reach = t.who.kind === 'creature' ? CREATURE : PERSON;
      const far = p ? fromEye(this.camera, p) : Infinity;
      // Their words show over them: the name gives way to them.
      if (!p || far > reach[1] || this.speech.showing.has(t.who.key)) { this.hide(t); continue; }
      const top = p.head ?? t.who.top;
      if ((t.look -= dt) <= 0) { t.look = SIGHT_EVERY; t.hidden = behindWall(cam, this.solid, p.x, p.y + top * 0.9, p.z, p.y + Math.min(1, top * 0.6), this.floors); }
      if (t.hidden) { this.hide(t); continue; }
      // In front of the camera and on the screen.
      const v = this.at;
      if (!onScreen(this.camera, v, p.x, p.y + top + LIFT, p.z)) { this.hide(t); continue; }
      const a = far <= reach[0] ? 1 : 1 - (far - reach[0]) / (reach[1] - reach[0]);
      shown.push({ t, x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, far, a });
    }
    // Nearest first: a name lying over a nearer one's, or over anyone's words, is not shown.
    nearestFirst(shown);
    const placed: ScreenBox[] = [];
    const crowds = (k: ScreenBox, o: ScreenBox) => overlaps(k, o, GAP_PX, GAP_PX);
    for (const s of shown) {
      // (Measured when first shown: a name made while the overlays were hidden has no size yet.)
      if (!s.t.w) this.measure(s.t);
      // Kept whole on the screen: one at its edge has their name just inside it.
      s.x = Math.min(innerWidth - s.t.w / 2 - GAP_PX, Math.max(s.t.w / 2 + GAP_PX, s.x));
      const k = { l: s.x - s.t.w / 2, r: s.x + s.t.w / 2, t: s.y - s.t.h, b: s.y };
      if (k.t < TOP_PX || placed.some((o) => crowds(k, o)) || this.speech.placed.some((o) => overlaps(k, o, GAP_PX, TAIL_PX))) { this.hide(s.t); continue; }
      placed.push(k);
      s.t.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`;
      this.fade(s.t, Math.round(s.a * 20) / 20);
    }
  }

  /** Those near the camera looked for again: the nearest named, the rest let go. */
  private lookAbout(x: number, z: number): void {
    const found = this.found;
    found.length = 0;
    for (const s of this.sources) s(x, z, CREATURE[1], found);
    const groundFar = (w: Tagged) => { const p = w.where(); return p ? Math.hypot(p.x - x, p.z - z) : Infinity; };
    const near = nearestFirst(found.map((w) => ({ w, far: groundFar(w) })).filter((n) => n.far <= (n.w.kind === 'creature' ? CREATURE : PERSON)[1])).slice(0, MOST);
    const keep = new Set<string>();
    for (const { w } of near) {
      keep.add(w.key);
      const t = this.tags.get(w.key);
      if (!t) { this.newTag(w); continue; }
      if (t.who.text !== w.text || t.who.what !== w.what || t.who.kind !== w.kind || t.who.colour !== w.colour) this.write(t, w);
      t.who = w;
    }
    for (const [key, t] of this.tags) if (!keep.has(key)) { t.el.remove(); this.tags.delete(key); }
  }

  private newTag(w: Tagged): void {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:0;top:0;opacity:0';
    this.box.appendChild(el);
    // (Looked for behind walls at once, then in turn: not all on the same frame.)
    const t: Tag = { el, who: w, w: 0, h: 0, look: 0, hidden: false, shown: 0 };
    this.write(t, w);
    this.tags.set(w.key, t);
  }

  /** Its text and hand set, and its box measured (once, not every frame). */
  private write(t: Tag, w: Tagged): void {
    t.el.className = `name-tag ${w.kind}`;
    t.el.textContent = w.text;
    if (w.what) t.el.appendChild(Object.assign(document.createElement('div'), { className: 'what', textContent: w.what }));
    t.el.style.color = w.colour ?? '';
    this.measure(t);
  }

  private measure(t: Tag): void {
    t.w = t.el.offsetWidth;
    t.h = t.el.offsetHeight;
  }

  private fade(t: Tag, a: number): void {
    if (t.shown === a) return;
    t.shown = a;
    t.el.style.opacity = String(a);
  }

  private hide(t: Tag): void { this.fade(t, 0); }
}
