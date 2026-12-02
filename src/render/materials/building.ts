// @ts-nocheck -- TSL node math; checked by rendering it (npm run shot).
/**
 * The town's buildings: one shader for every building mesh (TownView). Each vertex names its material
 * (`mat`, @futuremagic/settlement's BuildingMat: plaster, rubble, oak, thatch, tile ...), which picks the
 * layer of the town texture array; `tint` (sRGB) colours it: lime washes, timber stains, glass. Texture
 * coordinates are in metres and scaled per layer. Rain darkens and wets the walls and roofs.
 */
import { BufferAttribute, BufferGeometry, Color, MeshPhysicalNodeMaterial, Sphere, Vector3, type Mesh } from 'three/webgpu';
import { abs, attribute, fwidth, dot, float, floor, fract, int, mix, normalMap, pow, round, sin, smoothstep, step, uniform, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { BuildingMat, INSIDE_LEVELS, INSIDE_LIGHT, type BuildingMesh } from '@futuremagic/settlement';
import { CAVE_ROCK, defineKind, kindMesh } from '../materials';
import { TOWN_TILE_METERS } from '../terrain/groundTextures';
import { townTextureNodes } from './townGround';
import { WEATHER, fogFactor } from './weather';
import { floatsOf, sphereOf, windowRolls, type ReadyMesh } from '../../world/townMesh';
import { inRenderGroup } from '../renderGroup';

/**
 * Lit windows after dusk (sky.ts sets them): `glow` 0 by day .. 1 at night, `share` of the rooms with a
 * light on (most in the evening, few after midnight).
 */
export const WINDOWS = inRenderGroup({ glow: uniform(0), share: uniform(0.7) });

/**
 * The sky's light inside an open building (@futuremagic/settlement INSIDE_LIGHT): its inside faces get the
 * share their windows and door let in, times `gain`, plus `fill` (light thrown about by the room and its
 * lamps). The sun's comes in through the openings by itself (the walls cast shadows); `bounce` is what
 * it throws about the room one is in (game/roomLight.ts: irradiance, coloured as the sun; black at night
 * and outdoors), lighting every inside face a little.
 */
export const ROOM_LIGHT = inRenderGroup({ gain: uniform(1), fill: uniform(0.05), bounce: uniform(new Color(0, 0, 0)) });

/** How bright a lit window glows at night (linear). */
const WINDOW_GLOW = 0.35;
/**
 * How far a lit window's glow shows through rain, fog and mist: the haze hides only (1 - fog)^THROUGH_HAZE of it, not
 * all the fog does of the wall round it (a light in the murk is still seen where the lit wall is lost).
 */
const THROUGH_HAZE = 0.45;
/** How bright a pane seen from the room glows by full day (linear). */
const PANE_DAY = 0.6;
/**
 * Leaded windows: diamond panes this wide (m, corner to corner along the wall), the lead between them this wide (m),
 * and how far each small pane of old crown glass leans off the wall (normal-map units: the sky in them breaks up
 * pane by pane, where one flat grey sheet showed nothing).
 */
const DIAMOND = 0.17, LEAD = 0.014, PANE_TILT = 0.14;

export const BUILDING = defineKind('building', ['position', 'normal', 'uv', 'mat', 'tint'], () => {
  const { albedo: A, normal: N } = townTextureNodes();
  const m = new MeshPhysicalNodeMaterial({ roughness: 0.9, metalness: 0, specularIntensity: 0.35 });
  // `mat` holds the material and, on inside faces, a daylight level (INSIDE_LIGHT): split per vertex, so the
  // material comes through unblended and the daylight smoothly.
  const mat = attribute('mat', 'float');
  const layer = int(round(varying(mat.mod(INSIDE_LIGHT))));
  const level = varying(floor(mat.div(INSIDE_LIGHT)).div(INSIDE_LEVELS));
  const inside = step(0.5 / INSIDE_LEVELS, level);
  const scale = uniformArray(TOWN_TILE_METERS.map((w) => 1 / w), 'float');
  const st = attribute('uv', 'vec2').mul(scale.element(layer));
  const a = A.sample(st).depth(layer), n = N.sample(st).depth(layer);
  // Tint is sRGB (0..1 after normalising); the texture is already linear.
  const tint = pow(attribute('tint', 'vec3'), vec3(2.2));
  // Dry indoors.
  const wet = WEATHER.wet.mul(float(1).sub(inside));
  m.colorNode = a.rgb.mul(tint).mul(mix(float(1), float(0.65), wet)).mul(n.a.mul(0.6).add(0.4));
  m.roughnessNode = mix(a.a, a.a.mul(0.75), wet);
  m.aoNode = n.a.mul(mix(float(1), level.mul(level).mul(ROOM_LIGHT.gain).add(ROOM_LIGHT.fill).min(1), inside));
  // Glass: leaded diamond panes (in the wall's metres), each pane of crown glass a little tilted and tinted, smooth
  // and shiny, so the sky and the street show in it pane by pane; the lead is dull and dark.
  const glass = float(1).sub(step(0.5, layer.sub(BuildingMat.Glass).abs().toFloat()));
  const uvm = attribute('uv', 'vec2');
  const dia = vec2(uvm.x.add(uvm.y), uvm.x.sub(uvm.y)).div(DIAMOND);
  const cell = floor(dia), f = fract(dia);
  const edge = abs(f.sub(0.5));
  // Antialiased: the lead's edge softens by the panes' size on screen, and far off, where a pane is a few pixels,
  // the lead goes over to its share of the window (it broke into dots and moire across a room).
  const px = fwidth(dia).length();
  const half = LEAD / DIAMOND;
  const sharp = smoothstep(float(0.5 - half).sub(px), float(0.5 - half).add(px), edge.x.max(edge.y));
  const leaded = mix(sharp, float(half * 4), smoothstep(0.12, 0.35, px));
  const lead = glass.mul(leaded);
  const paneRnd = fract(sin(dot(cell, vec2(127.1, 311.7))).mul(43758.5453));
  const paneRnd2 = fract(paneRnd.mul(17.31));
  const paneOn = glass.sub(lead);
  m.colorNode = mix(m.colorNode, mix(mix(vec3(0.037, 0.049, 0.045), vec3(0.062, 0.081, 0.075), paneRnd), vec3(0.035, 0.032, 0.03), leaded), glass);
  m.roughnessNode = mix(m.roughnessNode, mix(float(0.04), float(0.75), leaded), glass);
  m.specularIntensityNode = mix(float(0.35), float(1), paneOn);
  const tilt = vec2(paneRnd, paneRnd2).sub(0.5).mul(PANE_TILT).mul(paneOn);
  const nxy = mix(n.xy, tilt.add(0.5), glass);
  const xy = nxy.mul(2).sub(1);
  const z = float(1).sub(xy.dot(xy)).max(0).sqrt();
  m.normalNode = normalMap(vec3(nxy, z.mul(0.5).add(0.5)));
  // Candle and hearth light behind the glass: window by window (each street-side window's own roll, in its tint's
  // red: world/townMesh.ts windowRolls), some dark. Not bright: the night exposure is high, and brighter glows go
  // white under AgX (0.12 was lost in the dark of 3 a.m.). Each small pane a little brighter or dimmer.
  const roll = attribute('tint', 'vec3').x;
  const warm = mix(vec3(1.0, 0.42, 0.13), vec3(1.0, 0.55, 0.22), fract(roll.mul(7.3)));
  // The sun thrown about the room, on its inside faces (Lambert: albedo x irradiance / pi).
  const bounce = m.colorNode.mul(ROOM_LIGHT.bounce).mul(n.a).mul(inside).mul(1 / Math.PI);
  // A pane seen from the room glows with the day outside and goes dark with the night (it was a hole onto the
  // street, lit as bright as the room's eye made it); a lit room's warm glow is for the street.
  const pane = paneOn.mul(inside);
  const through = pow(float(1).sub(fogFactor()).max(0.08), THROUGH_HAZE - 1);
  m.emissiveNode = warm.mul(paneOn.sub(pane)).mul(through).mul(step(roll, WINDOWS.share)).mul(WINDOWS.glow).mul(mix(float(0.7), float(1.15), paneRnd)).mul(WINDOW_GLOW).add(bounce).add(tint.mul(pane).mul(float(1).sub(WINDOWS.glow)).mul(PANE_DAY));
  return m;
});

/** A building-format mesh's geometry: position, normal and tint, and its uv and material if `full`. */
/** (Made ready in a worker, world/townMesh.ts `readyMesh`: its floats and sphere are taken as they are.) */
function buildingGeometry(m: BuildingMesh | ReadyMesh, full: boolean): BufferGeometry {
  const g = new BufferGeometry(), ready = (m as Partial<ReadyMesh>).tintF ? (m as ReadyMesh) : null;
  g.setAttribute('position', new BufferAttribute(m.position, 3));
  g.setAttribute('normal', new BufferAttribute(m.normal, 3));
  if (full) {
    g.setAttribute('uv', new BufferAttribute(m.uv, 2));
    // Floats: WebGPU has no 1- or 3-byte vertex formats.
    g.setAttribute('mat', new BufferAttribute(ready?.matF ?? floatsOf(m.mat, 1), 1));
  }
  g.setAttribute('tint', new BufferAttribute(ready?.tintF ?? windowRolls(m.mat, m.position, floatsOf(m.tint, 1 / 255)), 3));
  g.setIndex(new BufferAttribute(m.index, 1));
  const [x, y, z, r] = ready?.sphere ?? sphereOf(m.position);
  g.boundingSphere = new Sphere(new Vector3(x, y, z), r);
  return g;
}

/** A natural cave's rock (world/dungeon/caveRock.ts, building format) with the cave rock shader, at (x, y, z). */
export function caveRockMeshAt(m: BuildingMesh, x: number, y: number, z: number): Mesh {
  const mesh = kindMesh(buildingGeometry(m, false), CAVE_ROCK, x, y, z);
  mesh.name = 'rock';
  return mesh;
}

/** A mesh in the building format (@futuremagic/settlement) as a three mesh with the building shader, at (x, y, z). */
export function buildingMeshAt(m: BuildingMesh | ReadyMesh, x: number, y: number, z: number, name: string, yaw = 0): Mesh {
  const mesh = kindMesh(buildingGeometry(m, true), BUILDING, x, y, z);
  // Turned about +y (a barrow, a hold's gate); its matrix is fixed, so it is set here, once.
  mesh.rotation.y = yaw;
  mesh.updateMatrix();
  mesh.name = name;
  return mesh;
}
