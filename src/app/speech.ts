/**
 * Speech bubbles (D52, C10; plan 3d): what someone says, over their head, following them on screen while they are in
 * view; it fades after a while. One bubble per speaker (a new line replaces their last); a foe's cry and the town's
 * talk alike. The game camera is in world coordinates, so world points project with it directly.
 */
import { Vector3, type Camera } from 'three/webgpu';
import { overlay } from './dom';
import './hud.css';
import { behindWall, fromEye, nearestFirst, onScreen, overlaps, type Floors, type ScreenBox, type Solid } from './sight';

/** How long a line stays when not told (s), and how far over the ground it floats (m). */
const SHOWN = 5;
/**
 * `hover` puts a bubble's tail this far over the point it is given (the speaker's feet: about the top of their head),
 * the bubble's own few pixels of lift (hud.css) clear of it: the same small gap on the screen near or far.
 */
export const OVER_HEAD = 1.8;
/** A speaker's middle over their feet (m, at most half and a bit of their height as drawn): seen when it is on the screen. */
const BODY_MID = 1;
/** Beyond this from the camera a bubble is not drawn (m): too far to make out. */
const FAR = 40;
/** A bubble keeps this far inside the screen's edges (px), and this far below its top, clear of the hud and the minimap. */
const EDGE_PX = 8, TOP_PX = 56;
/**
 * Bubbles keep this far apart (px). Others' words keep out of the column over the hero's head: this far either side of
 * it, and this high over it (px), so that none reads as the hero's, even from someone standing right behind them.
 */
const GAP_PX = 10, HEAD_HALF_PX = 50, HEAD_PX = 320;
/** A bubble given way upwards more than this over its speaker's head (px) is not shown: it would read as nobody's. */
const DRIFT_PX = 150;
/** How often each bubble's speaker is looked for behind walls (s). */
const SIGHT_EVERY = 0.25;
/** What on the screen bubbles keep clear of: the chat and the minimap. */
const KEEP_CLEAR = ['.chat', '#compass'];

/** Where a speaker stands (their feet), and how high over them the top of their head is as drawn, when known (m). */
type Where = () => { x: number; y: number; z: number; head?: number } | null;

interface Bubble {
  readonly el: HTMLDivElement;
  who: Where;
  left: number;
  /** Seconds until its speaker is looked for again, and whether they were hidden (behind a wall) at the last look. */
  look: number;
  hidden: boolean;
}

export class Speech {
  private readonly bubbles = new Map<string, Bubble>();
  private readonly at = new Vector3();
  /** The last line said, for the checks. */
  private lastLine: string | null = null;
  private lastKey = '';

  constructor(private readonly camera: Camera) {}

  /**
   * `text` over the head of whoever `who` says stands where (their feet; null: gone), for `seconds` (a few, by
   * default). `key` names the speaker: their next line replaces this one.
   */
  say(text: string, who: Where, key = 'cry', seconds = SHOWN): void {
    let b = this.bubbles.get(key);
    if (!b) {
      const el = overlay(`speech-${key}`, 'position:fixed;left:0;top:0;pointer-events:none;display:none;z-index:6') as HTMLDivElement;
      el.className = 'speech';
      b = { el, who, left: 0, look: 0, hidden: false };
      this.bubbles.set(key, b);
    }
    b.el.textContent = text;
    b.who = who;
    b.left = seconds;
    this.lastLine = text;
    this.lastKey = key;
  }

  /** The latest line, if it still shows (the checks read it). */
  get line(): string | null { return (this.bubbles.get(this.lastKey)?.left ?? 0) > 0 ? this.lastLine : null; }

  /** Where the hero stands (their feet): others' words are kept off their head, so they do not read as the hero's. */
  hero: Where | null = null;
  /** Whether something solid stands at a point (a wall, a rock): a speaker behind one is not seen, nor their words. */
  solid: Solid | null = null;
  /** Whether a floor lies between the eye and a point (one of them upstairs). */
  floors: Floors | null = null;

  /** Where the bubbles were put this frame (px, the screen's), and whose they are: names over heads keep clear of them. */
  readonly placed: ScreenBox[] = [];
  /** The speakers whose bubbles show this frame (their keys). */
  readonly showing = new Set<string>();

  /** Each frame: follow the speakers; out of view or far, hidden; each fades at its end; none over another. */
  hover(dt: number): void {
    // (The camera as it is this frame: it is moved before it is drawn, and drawing is what brings its matrices on.)
    this.camera.updateMatrixWorld();
    const shown: { b: Bubble; key: string; x: number; y: number; w: number; h: number; far: number }[] = [];
    for (const [key, b] of this.bubbles) {
      b.left = Math.max(0, b.left - dt);
      const p = b.left > 0 ? b.who() : null;
      const far = p ? fromEye(this.camera, p) : Infinity;
      if (!p || far > FAR) { b.el.style.display = 'none'; continue; }
      // (Over the top of their head as drawn: lower for one sitting or bent over; else as tall as one standing.)
      const over = p.head ?? OVER_HEAD;
      // Only those seen: on the screen, and not behind a wall.
      if ((b.look -= dt) <= 0) { b.look = SIGHT_EVERY; b.hidden = key !== 'hero' && behindWall(this.camera.position, this.solid, p.x, p.y + over * 0.9, p.z, p.y + 1, this.floors); }
      // (Their body too, not only the air over their head: one standing below the camera's view has their words nowhere.)
      const mid = Math.min(BODY_MID, over * 0.55);
      if (b.hidden || !onScreen(this.camera, this.at, p.x, p.y + mid, p.z) || !onScreen(this.camera, this.at, p.x, p.y + over, p.z)) { b.el.style.display = 'none'; continue; }
      const v = this.at;
      b.el.style.display = 'block';
      // (Where it was put, for the play-through check: the speaker's feet and the bubble's anchor on the screen, -1..1.)
      b.el.dataset.at = `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`;
      b.el.dataset.ndc = `${v.x.toFixed(3)},${v.y.toFixed(3)}`;
      b.el.style.opacity = String(Math.min(1, b.left / 0.6));
      shown.push({ b, key, x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, w: b.el.offsetWidth, h: b.el.offsetHeight, far });
    }
    // The hero's head on screen, and the chat's box: others' words keep off both.
    const hp = this.hero?.();
    const head = hp && this.at.set(hp.x, hp.y + OVER_HEAD * 0.8, hp.z).applyMatrix4(this.camera.matrixWorldInverse).z < 0 ? this.at.set(hp.x, hp.y + OVER_HEAD * 0.8, hp.z).project(this.camera) : null;
    const hx = head && head.z <= 1 ? ((head.x + 1) / 2) * innerWidth : NaN, hy = head ? ((1 - head.y) / 2) * innerHeight : NaN;
    const clear = KEEP_CLEAR.map((q) => document.querySelector(q)?.getBoundingClientRect()).filter((r): r is DOMRect => !!r && r.width > 0)
      .map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }));
    // Nearest first: theirs stays where it is; those behind give way upwards.
    nearestFirst(shown);
    const placed = this.placed;
    placed.length = 0;
    this.showing.clear();
    for (const s of shown) {
      let { x, y } = s;
      // Kept whole on the screen: a speaker at its edge has their words just inside it.
      const clampX = () => { x = Math.min(innerWidth - s.w / 2 - EDGE_PX, Math.max(s.w / 2 + EDGE_PX, x)); };
      clampX();
      if (s.key !== 'hero' && Math.abs(x - hx) < s.w / 2 + HEAD_HALF_PX && hy > y - s.h - EDGE_PX && hy - y < HEAD_PX) {
        // (To the side the speaker stands on; kept on the screen, else to the other.)
        const left = hx - HEAD_HALF_PX - GAP_PX - s.w / 2, right = hx + HEAD_HALF_PX + GAP_PX + s.w / 2;
        const fitsLeft = left - s.w / 2 >= EDGE_PX, fitsRight = right + s.w / 2 <= innerWidth - EDGE_PX;
        x = (s.x < hx ? fitsLeft || !fitsRight : !fitsRight && fitsLeft) ? left : right;
        clampX();
      }
      y = Math.min(innerHeight - EDGE_PX, Math.max(s.h + EDGE_PX + TOP_PX, y));
      const box = () => ({ l: x - s.w / 2, r: x + s.w / 2, t: y - s.h, b: y });
      const hits = (a: ScreenBox, c: ScreenBox) => overlaps(a, c, 0, GAP_PX);
      for (let i = 0; i < 8; i++) {
        const k = box(), over = placed.find((o) => hits(k, o)) ?? clear.find((o) => hits(k, o));
        if (!over) break;
        y = over.t - GAP_PX;
      }
      // (Pushed up the stack so far it no longer reads as theirs, or into the hud: not shown till there is room.)
      if (y - s.h < TOP_PX || s.y - y > DRIFT_PX) { s.b.el.style.display = 'none'; continue; }
      placed.push(box());
      this.showing.add(s.key);
      s.b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }
}
