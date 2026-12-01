// @ts-nocheck -- TSL node math; checked by rendering it (npm run shot).
/**
 * What the weather gives the shaders: uniforms the WeatherView and SkyView write each frame, the scene's
 * fog (haze everywhere plus mist lying in the low ground), rings where raindrops hit still water, and the
 * falling rain and snow around the camera.
 */
import { Color, DataTexture, DoubleSide, FloatType, MeshBasicNodeMaterial, NearestFilter, RedFormat, Vector2, Vector3, Vector4, type Texture } from 'three/webgpu';
import { skyToward } from '@futuremagic/sky/node';
import { fullSky } from '@futuremagic/sky/rig';
import {
  Fn, attribute, cameraPosition, clamp, cross, dot, exp, float, fog, fract, length, max, mix, mod, normalize, positionGeometry,
  positionWorld, select, sin, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { inRenderGroup } from '../renderGroup';

export const WEATHER = inRenderGroup({
  /** Seconds since start (real time: rain falls even when the clock stands still). */
  time: uniform(0),
  /** Precipitation 0..1, and the share of it that is snow. */
  rain: uniform(0),
  snow: uniform(0),
  /** Wet ground 0..1, and snow lying on it 0..1. */
  wet: uniform(0),
  lying: uniform(0),
  /** Wind strength 0..1 and the unit direction it blows to (xz). */
  wind: uniform(0),
  windDir: uniform(new Vector2(1, 0)),
  /** How far the air has moved (m, xz): gust patterns ride on it, so a turning wind never makes them jump. */
  drift: uniform(new Vector2()),
  /** Light on the falling drops and flakes. */
  light: uniform(new Color(0.5, 0.5, 0.5)),
  /** The floating origin (render/origin.ts) modulo the box of drops (`precipShift`): the drops stay put in the world when it steps. */
  precipShift: uniform(new Vector3()),
});

/**
 * The scene's fog: exponential-squared haze (as three's FogExp2) plus exponential height mist below
 * `mistBase`, integrated along the view ray so it pools in valleys and over still water.
 */
export const FOG = inRenderGroup({
  color: uniform(new Color(0xbfd0e0)),
  density: uniform(0.00004),
  /** Mist density at its base (per metre), the base height and how fast it thins above (per metre). */
  mist: uniform(0),
  mistBase: uniform(0),
  mistFalloff: uniform(1 / 14),
  /** 1: one colour everywhere (`color`: under water, below ground); 0: the sky's colour toward each view. */
  flat: uniform(0),
});

/**
 * The fog node for `scene.fogNode` (set before the warm-up: it is part of every shader's key). `env` is the
 * sky's environment map: distant land fades into the sky behind it (aerial perspective), warm toward the
 * sun, blue away from it, grey in overcast (the sky turns grey itself).
 */
/** Haze colour: linear up to FOG_KNEE, then levelling off toward FOG_PEAK (before exposure). */
export const FOG_KNEE = 0.8, FOG_PEAK = 1.25;

/** How much of a fragment's colour the fog and mist hide on the way to the eye, 0..1 (TSL; fogNode and lit windows). */
export const fogFactor = Fn(() => {
  const ray = positionWorld.sub(cameraPosition);
  const dist = length(ray);
  const haze = FOG.density.mul(dist);
  // Mist: ∫ a·e^(-b(y - base)) along the ray, y rising by k per metre.
  const k = ray.y.div(max(dist, 1e-3));
  const x = clamp(FOG.mistFalloff.mul(k).mul(dist), -30, 60);
  const f = select(x.abs().lessThan(1e-3), float(1), float(1).sub(exp(x.negate())).div(x));
  const start = FOG.mist.mul(exp(FOG.mistFalloff.mul(cameraPosition.y.sub(FOG.mistBase)).negate().min(2)));
  const mist = start.mul(dist).mul(f);
  return exp(haze.mul(haze).add(mist).negate()).oneMinus();
});

export function fogNode(env: Texture) {
  // The sky's colour toward the view, a shade darker than the sky itself so far hills stay hills.
  const raw = fullSky(skyToward(env, positionWorld.sub(cameraPosition))).mul(0.75);
  // Toward the sun the blurred env map holds the sun disc's own energy, many times the sky's: a soft knee
  // that levels off at FOG_PEAK, so haze toward a low sun glows but never washes the land out to white.
  const peak = max(raw.x, max(raw.y, raw.z));
  const over = FOG_PEAK - FOG_KNEE;
  const kneed = float(FOG_KNEE).add(exp(peak.sub(FOG_KNEE).div(over).negate()).oneMinus().mul(over));
  const toward = select(peak.greaterThan(FOG_KNEE), raw.mul(kneed.div(peak)), raw);
  return fog(mix(toward, FOG.color, FOG.flat), fogFactor());
}

const hash2 = (c) => fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))).mul(43758.5453));

/**
 * Rain on still water: each cell of a small grid takes a drop now and then, and a ring spreads from it.
 * Returns the tilt (xz) to add to a surface normal; zero when dry. Two offset grids, so rings overlap.
 */
export function rainRings(p) {
  let tilt = vec2(0);
  for (const [cell, rate, off] of [[0.42, 1.1, 0.0], [0.31, 1.45, 0.37]]) {
    const q = p.div(cell).add(off);
    const id = q.floor();
    const h = hash2(id);
    const phase = fract(WEATHER.time.mul(rate).add(h.x));
    // Not every cell every time: more drops the harder it rains.
    const falls = select(fract(h.y.add(WEATHER.time.mul(rate).add(h.x).floor().mul(0.618))).lessThan(WEATHER.rain.mul(1.1)), float(1), float(0));
    const centre = id.add(h.mul(0.5).add(0.25));
    const d = q.sub(centre);
    const r = length(d);
    const front = r.sub(phase.mul(0.45)).div(0.07);
    const wave = sin(front.mul(3.85)).mul(exp(front.mul(front).negate()));
    tilt = tilt.add(d.div(max(r, 1e-3)).mul(wave).mul(phase.oneMinus()).mul(falls));
  }
  return tilt.mul(0.3).mul(smoothstep(0.0, 0.08, WEATHER.rain)).mul(WEATHER.snow.oneMinus());
}

/** Box of falling drops around the camera: half width and height (m). */
export const PRECIP_HALF = 18, PRECIP_HEIGHT = 22;

/** The shelter map's texels across (it covers the box of drops and a little more), and a texel's size (m). */
export const SHELTER_N = 64, SHELTER_CELL = 0.6;
/** No roof over a texel: drops fall all the way down. */
export const OPEN_SKY = -1e5;

/**
 * Where drops stop falling round the camera: the underside of the roofs over each texel (world y; OPEN_SKY under the
 * open sky), so no rain falls inside a house seen through its door. WeatherView fills it as the camera moves.
 */
export const SHELTER = {
  map: new DataTexture(new Float32Array(SHELTER_N * SHELTER_N).fill(OPEN_SKY), SHELTER_N, SHELTER_N, RedFormat, FloatType),
  /** The map's corner (x, z) relative to the floating origin, and 1 / its width (m). */
  at: inRenderGroup(uniform(new Vector4(0, 0, 1 / (SHELTER_N * SHELTER_CELL), 0))),
};
SHELTER.map.magFilter = SHELTER.map.minFilter = NearestFilter;
SHELTER.map.generateMipmaps = false;
SHELTER.map.needsUpdate = true;

/** `WEATHER.precipShift` for an origin at (x, z): its remainder in the box (the box's y is not shifted: the origin's y is 0). */
export function precipShift(x: number, z: number, out: Vector3): Vector3 {
  const w = PRECIP_HALF * 2, r = (v: number) => ((v % w) + w) % w;
  return out.set(r(x), 0, r(z));
}

/**
 * Rain and snow: one shader. Each instance is a drop at a seeded spot in a box that wraps around the
 * camera; it falls with the wind, drawn as a thin streak along its motion (rain) or a soft flake (snow).
 */
export function createPrecipMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true, side: DoubleSide });
  const drop = attribute('pDrop', 'vec4'); // spot in the box 0..1 (xyz), a random number
  const across = positionGeometry.x, along = positionGeometry.y; // -1..1 across, 0..1 along
  const W = WEATHER, snow = W.snow, r = drop.w;
  // Rain falls ~9 m/s (big drops faster), snow ~1.2 m/s and wanders.
  const fall = mix(mix(8.0, 10.5, r), mix(0.9, 1.6, r), snow);
  const push = W.wind.mul(mix(float(7), float(4), snow));
  const vel = vec3(W.windDir.x.mul(push), fall.negate(), W.windDir.y.mul(push));
  const wander = vec3(sin(W.time.mul(mix(0.7, 1.3, r)).add(r.mul(40.0))), 0, sin(W.time.mul(mix(0.5, 1.1, r)).add(r.mul(17.0)).add(1.3))).mul(snow.mul(0.6));
  const size = vec3(PRECIP_HALF * 2, PRECIP_HEIGHT, PRECIP_HALF * 2);
  // Relative to the floating origin (the mesh is pinned): the box wraps around the camera as it would in world
  // coordinates, the origin's share of the wrap given by `precipShift`, so nothing large enters the math.
  const lo = cameraPosition.sub(vec3(PRECIP_HALF, PRECIP_HEIGHT * 0.4, PRECIP_HALF));
  const p0 = drop.xyz.mul(size).add(vel.mul(W.time)).add(wander);
  const centre = mod(p0.sub(W.precipShift).sub(lo), size).add(lo);
  // Streak along the motion (motion blur), turned to face the camera.
  const toCam = cameraPosition.sub(centre);
  const dist = length(toCam);
  const axis = normalize(mix(vel, vec3(0, -1, 0), snow));
  const side = normalize(cross(axis, toCam));
  // Flakes: the falling axis turned square to the view (it points down, like the streaks).
  const down = normalize(cross(toCam, side));
  // Thin far away would alias: wider and fainter instead.
  const minW = dist.mul(0.0012);
  const rainW = max(float(0.006), minW), rainL = length(vel).mul(0.045);
  const flake = mix(0.035, 0.06, r);
  // Under a roof (SHELTER) a drop is gone: nothing of it is drawn.
  const roof = texture(SHELTER.map, centre.xz.sub(SHELTER.at.xy).mul(SHELTER.at.z)).level(0).x;
  const open = select(centre.y.greaterThan(roof), float(1), float(0));
  const halfW = mix(rainW, max(flake, minW), snow).mul(open), len = mix(rainL, flake.mul(2), snow).mul(open);
  const dir = mix(axis, down, snow);
  m.positionNode = centre.add(side.mul(across.mul(halfW))).add(dir.mul(along.sub(0.5).mul(len)));
  // Fragment: faint streaks; flakes soft round dots. Nothing right at the lens or underground of the box.
  const thin = float(0.006).div(rainW);
  const streak = across.abs().oneMinus().mul(sin(along.mul(Math.PI))).mul(thin).mul(0.16);
  const v = along.sub(0.5).mul(2);
  const dot2 = across.mul(across).add(v.mul(v));
  const flakeA = smoothstep(0.2, 1.0, dot2).oneMinus().mul(0.9).mul(flake.div(halfW).pow(2));
  const a = mix(streak, flakeA, snow).mul(smoothstep(0.4, 1.6, dist)).mul(smoothstep(PRECIP_HALF * 0.75, PRECIP_HALF, dist).oneMinus());
  // Flakes in the air read grey against a bright sky and snow (as they do), drops a touch lighter.
  m.colorNode = vec4(W.light.mul(mix(float(1.0), float(0.7), snow)), 1);
  m.opacityNode = a.min(1);
  return m;
}
