/**
 * The crowd's far tier (review P6/P11): everyone further off than the full bodies are drawn (PeopleBodies) is an
 * Actors crowd figure: the crowd level's merged body in one of a few kinds of dress (crowdKinds.ts), in their own
 * colours, skin, hair, height and build, walking where they walk (the walk clip at their pace), standing or sitting
 * where they stay. Every clip is baked once into a pose atlas and played on the GPU, so a figure costs no posing at all,
 * and every figure of a kind is one draw. They fade in and out (dithered, Actors') rather than pop.
 *
 * Baked once, in the background, with a character of its own as the workbench; nobody stands as a figure till then.
 * Instances are placed relative to an anchor near the eye, so their matrices stay exact far from the world's origin.
 */
import { Group, Quaternion, Vector3, type WebGPURenderer } from 'three/webgpu';
import { deriveSeed } from '@futuremagic/core';
import type { Stage } from '@futuremagic/stage';
import { Character, buildCrowdFigures } from '@actors/generator';
import type { CrowdFigures, CrowdMan } from '@actors/three';
import { createNodeCrowdFigureMaterial, nodeMaterials } from '@actors/three/webgpu';
import type { PersonLook } from '../../setting/classic/looks';
import { HUMAN_PACK, packLead, preparePeople } from '../hero/play';
import { CROWD_BUILDS, CROWD_CLIPS, CROWD_KINDS, type CrowdBuildId, type CrowdClip, crowdClipFor, crowdFigureOf } from './crowdKinds';

/** How long a figure takes to fade into view or out of it, s. */
const FADE = 0.4;
/** The anchor moves once the eye is this far from it, m. */
const ANCHOR_STEP = 256;
/** How quickly a figure's pace follows its moves (1/s). */
const PACE_EASE = 4;
/** A move this long in one frame (m) is a jump (put somewhere), not a pace. */
const JUMP = 3;

interface Figure {
  readonly man: CrowdMan;
  /** Height and girth against the build's. */
  readonly tall: number;
  readonly scale: number;
  readonly girth: number;
  /** Wanted this frame (else it fades away and is let go once faded). */
  wanted: boolean;
  /** When it is let go, s (of the tier's clock), once it fades out. */
  goneAt: number;
  x: number; y: number; z: number; yaw: number;
  /** Pace now (m/s, eased), sitting or not, and the clip it plays at what rate. */
  speed: number;
  sitting: boolean;
  clip: CrowdClip | null;
  rate: number;
}

const q = new Quaternion(), up = new Vector3(0, 1, 0), at = new Vector3(), size = new Vector3();

export class FarFigures {
  readonly group = new Group();
  private crowd: CrowdFigures | null = null;
  private baking: Promise<void> | null = null;
  /** Each build's standing height as baked, m. */
  private readonly tallOf = new Map<CrowdBuildId, number>();
  private readonly figures = new Map<string, Figure>();
  private anchor: { x: number; z: number } | null = null;
  private clock = 0;

  constructor() { this.group.name = 'far figures'; }

  /** How many figures stand now (for checks). */
  get count(): number { return this.figures.size; }

  /** Bakes the figures (once): the kinds' meshes and the clips, compiled before they are drawn. */
  bake(stage: Stage, renderer: WebGPURenderer): Promise<void> {
    this.baking ??= (async () => {
      const lead = await packLead(renderer);
      const bench = await Character.load({ pack: HUMAN_PACK, renderer, materials: nodeMaterials, clipLibraries: false, shareWith: lead });
      try {
        for (const [id, body] of Object.entries(CROWD_BUILDS) as [CrowdBuildId, (typeof CROWD_BUILDS)[CrowdBuildId]][]) {
          await bench.set({ body: { ...body }, outfit: [], hair: null, animation: null });
          this.tallOf.set(id, bench.height || 1.75);
        }
        const crowd = await buildCrowdFigures(bench, {
          material: createNodeCrowdFigureMaterial,
          builds: { man: { ...CROWD_BUILDS.man }, woman: { ...CROWD_BUILDS.woman } },
          kinds: CROWD_KINDS.map((k) => ({
            id: k.id, build: k.build, max: k.max, castShadow: false,
            look: { race: 'human', outfit: [...k.outfit], garmentColors: { ...k.colors }, anatomy: false },
            options: [...k.options], tints: k.tints.map((t) => [...t]),
          })),
          clips: [...CROWD_CLIPS],
        });
        crowd.object.name = 'crowd figures';
        await preparePeople(stage, crowd.object);
        this.group.add(crowd.object);
        this.crowd = crowd;
      } finally { bench.dispose(); }
    })().catch((e: unknown) => { console.warn('people: far figures not baked', e); });
    return this.baking;
  }

  /**
   * Person `id` in `look` stands as a figure this frame at (x, y, z) facing `yaw`, `sitting` or not; `atOnce`: shown
   * whole at once (they were drawn whole a moment ago).
   */
  standFigure(id: string, look: PersonLook, x: number, y: number, z: number, yaw: number, atOnce = false, sitting = false): void {
    const crowd = this.crowd;
    if (!crowd) return;
    let f = this.figures.get(id);
    if (!f) {
      const c = crowdFigureOf(look);
      const man = crowd.add(c.kind, { skin: c.skin, hair: c.hair, tints: c.tints, show: c.show });
      const tall = look.height;
      f = { man, tall, scale: tall / (this.tallOf.get(c.build) ?? 1.75), girth: c.girth, wanted: true, goneAt: Infinity, x, y, z, yaw, speed: 0, sitting, clip: null, rate: 1 };
      this.figures.set(id, f);
      crowd.fade(man, 0, 0);
      crowd.fade(man, 1, atOnce ? 0 : FADE);
      // (Each at their own point of the clip, so a crowd does not step as one.)
      this.play(f, (deriveSeed(0, 'figure', id) >>> 0) / 2 ** 32);
    } else {
      if (!f.wanted && f.goneAt < Infinity) { f.goneAt = Infinity; crowd.fade(f.man, 1, FADE); }
      const moved = Math.hypot(x - f.x, z - f.z);
      if (moved < JUMP && this.dt > 0) f.speed += (moved / this.dt - f.speed) * Math.min(1, this.dt * PACE_EASE);
      f.x = x; f.y = y; f.z = z; f.yaw = yaw;
    }
    f.sitting = sitting;
    f.wanted = true;
  }

  /** Plays what `f`'s pace and posture ask, when it changed (`share`: how far into the clip it starts, first time). */
  private play(f: Figure, share?: number): void {
    const want = crowdClipFor(f.speed, f.tall, f.sitting);
    if (want.clip === f.clip && Math.abs(want.speed - f.rate) < 0.08) return;
    const crowd = this.crowd!, first = f.clip === null;
    const dur = first ? (crowd.builds.get(f.man.kind.build.name)?.clips.get(want.clip)?.duration ?? 1) : 0;
    crowd.play(f.man, want.clip, { speed: want.speed, fade: first || want.clip === f.clip ? 0 : 0.3, ...(first ? { time: (share ?? 0) * dur } : {}) });
    f.clip = want.clip;
    f.rate = want.speed;
  }

  /** Person `id`'s figure goes at once (they are drawn whole now, or gone). */
  dropFigure(id: string): void {
    const f = this.figures.get(id);
    if (!f) return;
    this.figures.delete(id);
    this.crowd?.remove(f.man);
  }

  /** This frame's step, s (for the figures' paces). */
  private dt = 0;

  /** Starts a frame of `dt` s (before this frame's figures stand). */
  beginFrame(dt: number): void { this.dt = dt; this.clock += dt; }

  /** One frame seen from (`ex`, `ez`): figures faded in or out, the unwanted let go, every figure placed and played. */
  placeFigures(ex: number, ez: number): void {
    const crowd = this.crowd;
    if (!crowd) return;
    if (!this.anchor || Math.hypot(ex - this.anchor.x, ez - this.anchor.z) > ANCHOR_STEP) {
      this.anchor = { x: Math.round(ex), z: Math.round(ez) };
      this.group.position.set(this.anchor.x, 0, this.anchor.z);
      this.group.updateMatrix();
    }
    const a = this.anchor;
    for (const [id, f] of this.figures) {
      if (!f.wanted) {
        if (f.goneAt === Infinity) { f.goneAt = this.clock + FADE; crowd.fade(f.man, 0, FADE); }
        if (this.clock >= f.goneAt) { this.dropFigure(id); continue; }
      }
      f.wanted = false;
      this.play(f);
      q.setFromAxisAngle(up, f.yaw);
      at.set(f.x - a.x, f.y, f.z - a.z);
      size.set(f.scale * f.girth, f.scale, f.scale * f.girth);
      f.man.matrix.compose(at, q, size);
    }
    crowd.update(this.dt);
  }
}
