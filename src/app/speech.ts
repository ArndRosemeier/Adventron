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

  /** Each frame: follow the speakers; out of view or far, hidden; each fades at its end. */
  hover(dt: number): void {
    for (const b of this.bubbles.values()) {
      b.left = Math.max(0, b.left - dt);
      const p = b.left > 0 ? b.who() : null;
      if (!p || this.camera.position.distanceTo(this.at.set(p.x, p.y, p.z)) > FAR) { b.el.style.display = 'none'; continue; }
      const v = this.at.set(p.x, p.y + OVER_HEAD, p.z).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { b.el.style.display = 'none'; continue; }
      b.el.style.display = 'block';
      b.el.style.opacity = String(Math.min(1, b.left / 0.6));
      // Kept whole on the screen: a speaker at its edge has their words just inside it.
      const w = b.el.offsetWidth, h = b.el.offsetHeight;
      const x = Math.min(innerWidth - w / 2 - EDGE_PX, Math.max(w / 2 + EDGE_PX, ((v.x + 1) / 2) * innerWidth));
      const y = Math.min(innerHeight - EDGE_PX, Math.max(h + EDGE_PX + TOP_PX, ((1 - v.y) / 2) * innerHeight));
      b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }
}
