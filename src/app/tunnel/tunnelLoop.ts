/**
 * The loading tunnel's own frame loop: fetches its pictures, draws the way (painter.ts) every frame, eases its speed
 * and how near the end looks to the load's progress, and runs the burst at the end. The same code runs in the tunnel's
 * worker (tunnel.worker.ts, so the page's own work never stutters it) and, where a canvas cannot be handed to a worker,
 * on the page.
 */
import { TunnelPainter, type WayImages } from './painter';

/** What the page tells the tunnel. */
export type TunnelOrder =
  | { readonly kind: 'start'; readonly canvas: OffscreenCanvas; readonly urls: TunnelUrls; readonly calm: boolean; readonly w: number; readonly h: number }
  | { readonly kind: 'size'; readonly w: number; readonly h: number }
  | { readonly kind: 'run' }
  | { readonly kind: 'progress'; readonly f: number }
  | { readonly kind: 'burst' }
  | { readonly kind: 'stop' };

/** What the tunnel tells the page: its first frame is drawn, the burst's light fills the view, or it failed. */
export type TunnelNews =
  | { readonly kind: 'shown' }
  // (With how smoothly it ran until then: frames drawn, their rate, the longest gap between two, ms.)
  | { readonly kind: 'peak'; readonly frames: number; readonly fps: number; readonly worst: number }
  | { readonly kind: 'failed'; readonly why: string };

export interface TunnelUrls { readonly rune: string; readonly mist: string; readonly nebula: string; readonly land: string }

/** Seconds the burst takes, from the rush to the full light. */
const BURST_SECONDS = 1.5;
/** The way's share of the canvas's pixels (its finish draws at full size). */
const WAY_SCALE = 0.75;

export class TunnelLoop {
  private readonly painter: TunnelPainter | null;
  private w: number;
  private h: number;
  private running = false;
  private stopped = false;
  private time = 0;
  private travel = 0;
  private speed = 0.6;
  private near = 0;
  private aim = 0;
  private burstAt = -1;
  private peaked = false;
  private shown = false;
  private last = 0;
  private frames = 0;
  private worst = 0;
  private drawing = 0;
  /** The last gap between two frames (ms), unclamped. */
  private gap = 0;

  constructor(private readonly canvas: OffscreenCanvas | HTMLCanvasElement, urls: TunnelUrls, private readonly calm: boolean, w: number, h: number, private readonly tell: (n: TunnelNews) => void) {
    this.w = w;
    this.h = h;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
    this.painter = gl ? new TunnelPainter(gl, calm) : null;
    if (!this.painter) { tell({ kind: 'failed', why: 'no WebGL 2' }); return; }
    void loadImages(urls).then((img) => this.painter!.images(img), (e: unknown) => tell({ kind: 'failed', why: e instanceof Error ? e.message : String(e) }));
  }

  order(o: TunnelOrder): void {
    if (o.kind === 'size') { this.w = o.w; this.h = o.h; }
    else if (o.kind === 'run') this.startFrames();
    else if (o.kind === 'progress') this.aim = Math.max(this.aim, Math.min(1, o.f));
    else if (o.kind === 'burst') { this.aim = 1; if (this.burstAt < 0) this.burstAt = this.time; }
    else if (o.kind === 'stop') this.stopped = true;
  }

  /** The tunnel shows: frames from now on (before, it only loads and compiles, so it is ready when wanted). */
  private startFrames(): void {
    if (this.running || !this.painter) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number) => {
      if (this.stopped) return;
      this.gap = Math.max(0, now - this.last);
      const dt = Math.min(0.1, this.gap / 1000);
      this.last = now;
      try {
        this.stepWay(dt);
      } catch (e) {
        this.stopped = true;
        this.tell({ kind: 'failed', why: e instanceof Error ? e.message : String(e) });
        return;
      }
      next(tick);
    };
    next(tick);
  }

  private stepWay(dt: number): void {
    const painter = this.painter!;
    if (!painter.ready) return;
    this.time += dt;
    // How near the end looks follows the load, eased (a step never shows as a jump).
    this.near += (this.aim - this.near) * (1 - Math.exp(-dt * 1.2));
    const k = this.burstAt < 0 ? 0 : Math.min(1, (this.time - this.burstAt) / BURST_SECONDS);
    const pace = this.calm ? 0.35 : 1;
    const want = (0.9 + 1.8 * this.near + 9 * k * k) * pace;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 2.5));
    this.travel += this.speed * dt;
    const flash = smooth(0.45, 1, k);
    const canvas = this.canvas;
    if (canvas.width !== this.w || canvas.height !== this.h) { canvas.width = this.w; canvas.height = this.h; }
    painter.frame({ time: this.time, travel: this.travel, speed: this.speed, near: this.near, burst: k, flash }, this.w, this.h, WAY_SCALE);
    if (!this.shown && painter.built) { this.shown = true; this.tell({ kind: 'shown' }); }
    if (this.shown) {
      // (The first frame's gap is the wait for it: not counted.)
      if (this.frames > 0) { this.worst = Math.max(this.worst, this.gap); this.drawing += this.gap / 1000; }
      this.frames++;
    }
    if (k >= 1 && !this.peaked) {
      this.peaked = true;
      this.tell({ kind: 'peak', frames: this.frames, fps: this.drawing > 0 ? (this.frames - 1) / this.drawing : 0, worst: this.worst });
    }
  }
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The next frame: the display's own beat where the scope has it (workers in current browsers do), else about 60 a second. */
function next(f: (now: number) => void): void {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(f);
  else setTimeout(() => f(performance.now()), 16);
}

async function loadImages(urls: TunnelUrls): Promise<WayImages> {
  const bitmap = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return createImageBitmap(await r.blob());
  };
  const [rune, mist, nebula, land] = await Promise.all([bitmap(urls.rune), bitmap(urls.mist), bitmap(urls.nebula), bitmap(urls.land)]);
  return { rune, mist, nebula, land };
}
