/**
 * Speech bubbles (D52, C10; plan 3d): what someone says, over their head, following them on screen while they are in
 * view; it fades after a while. One bubble per speaker (a new line replaces their last); a foe's cry and the town's
 * talk alike. The game camera is in world coordinates, so world points project with it directly.
 */
import { Vector3, type Camera } from 'three/webgpu';
import { overlay } from './dom';
import './hud.css';

/** How long a line stays when not told (s), and how far over the ground it floats (m). */
const SHOWN = 5;
/** `hover` floats this far over the point it is given (the speaker's feet). */
export const OVER_HEAD = 2.2;
/** Beyond this from the camera a bubble is not drawn (m): too far to make out. */
const FAR = 40;
/** A bubble keeps this far inside the screen's edges (px), and this far below its top, clear of the hud and the minimap. */
const EDGE_PX = 8, TOP_PX = 56;
/** Bubbles keep this far apart (px); the hero's head is this tall on screen, about (px). */
const GAP_PX = 4, HEAD_PX = 40;

type Where = () => { x: number; y: number; z: number } | null;

interface Bubble {
  readonly el: HTMLDivElement;
  who: Where;
  left: number;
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
      b = { el, who, left: 0 };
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

  /** Each frame: follow the speakers; out of view or far, hidden; each fades at its end; none over another. */
  hover(dt: number): void {
    const shown: { b: Bubble; key: string; x: number; y: number; w: number; h: number; far: number }[] = [];
    for (const [key, b] of this.bubbles) {
      b.left = Math.max(0, b.left - dt);
      const p = b.left > 0 ? b.who() : null;
      const far = p ? this.camera.position.distanceTo(this.at.set(p.x, p.y, p.z)) : Infinity;
      if (!p || far > FAR) { b.el.style.display = 'none'; continue; }
      const v = this.at.set(p.x, p.y + OVER_HEAD, p.z).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { b.el.style.display = 'none'; continue; }
      b.el.style.display = 'block';
      b.el.style.opacity = String(Math.min(1, b.left / 0.6));
      shown.push({ b, key, x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, w: b.el.offsetWidth, h: b.el.offsetHeight, far });
    }
    // The hero's head on screen, and the chat's box: others' words keep off both.
    const hp = this.hero?.();
    const head = hp ? this.at.set(hp.x, hp.y + OVER_HEAD * 0.8, hp.z).project(this.camera) : null;
    const hx = head && head.z <= 1 ? ((head.x + 1) / 2) * innerWidth : NaN, hy = head ? ((1 - head.y) / 2) * innerHeight : NaN;
    const chat = document.querySelector('.chat')?.getBoundingClientRect();
    // Nearest first: theirs stays where it is; those behind give way upwards.
    shown.sort((a, c) => a.far - c.far);
    const placed: { l: number; r: number; t: number; b: number }[] = [];
    for (const s of shown) {
      let { x, y } = s;
      // Kept whole on the screen: a speaker at its edge has their words just inside it.
      const clampX = () => { x = Math.min(innerWidth - s.w / 2 - EDGE_PX, Math.max(s.w / 2 + EDGE_PX, x)); };
      clampX();
      if (s.key !== 'hero' && Math.abs(x - hx) < s.w / 2 + EDGE_PX && hy > y - s.h - EDGE_PX && hy < y + HEAD_PX) {
        x = s.x < hx ? hx - s.w / 2 - EDGE_PX : hx + s.w / 2 + EDGE_PX;
        clampX();
      }
      y = Math.min(innerHeight - EDGE_PX, Math.max(s.h + EDGE_PX + TOP_PX, y));
      const box = () => ({ l: x - s.w / 2, r: x + s.w / 2, t: y - s.h, b: y });
      const hits = (a: { l: number; r: number; t: number; b: number }, c: { l: number; r: number; t: number; b: number }) => a.l < c.r && c.l < a.r && a.t < c.b + GAP_PX && c.t < a.b + GAP_PX;
      for (let i = 0; i < 8; i++) {
        const k = box(), over = placed.find((o) => hits(k, o)) ?? (chat && hits(k, { l: chat.left, r: chat.right, t: chat.top, b: chat.bottom }) ? { t: chat.top } : undefined);
        if (!over) break;
        y = over.t - GAP_PX;
      }
      if (y - s.h < TOP_PX) { s.b.el.style.display = 'none'; continue; }
      placed.push(box());
      s.b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }
}
