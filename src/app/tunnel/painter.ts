/**
 * The loading tunnel's picture (docs/SHADER_REGISTRY.md, `tunnelPrograms()`): plain WebGL 2, no three.js, so it runs
 * from the first script on, in its own worker (tunnel.worker.ts) or on the page when a browser cannot hand a canvas
 * to a worker. Two passes:
 *
 * 1. The way itself, raymarched: a bending bore through rune-cut stone (the portal stone's violet and sea green),
 *    the pattern twisting along it, mist streaming past, the stone thinning to windows on the night between the
 *    worlds (the nebula), sparks rushing by, fog in the depth and the light of the far end, where the land waits
 *    (the title's painted still).
 * 2. The finish: bloom from the first pass's mipmaps, a touch of chromatic aberration at the edges, vignette, grain,
 *    and the burst of light the way ends in.
 *
 * `frame` takes the state the loop (tunnelLoop.ts) eases: how far the way has come, how fast, how near its end.
 */

const VERTEX = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const WAY = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec2 uRes;
uniform float uTime, uTravel, uSpeed, uNear, uBurst, uCalm;
uniform sampler2D uRune, uMist, uNebula, uLand;
uniform vec2 uLandAspect;

const float R = 1.15;
const float TAU = 6.28318530718;

// The bore's centre line: two slow bends, flattening as the way nears its end (the far light swings in front).
vec2 path(float z) {
  float bend = (1.0 - 0.75 * uNear) * (1.0 - uBurst);
  return bend * vec2(sin(z * 0.19) * 0.9 + sin(z * 0.071) * 0.6, cos(z * 0.157) * 0.7 + sin(z * 0.043 + 1.3) * 0.5);
}

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

// The night between the worlds, by the ray's direction (seen through the windows and past the far end).
vec3 beyond(vec3 rd, float t) {
  vec2 s = vec2(atan(rd.y, rd.x) / TAU, rd.z * 0.35 + 0.5);
  vec3 a = texture(uNebula, s * vec2(2.0, 1.0) + vec2(t * 0.004, uTravel * 0.002)).rgb;
  vec3 b = texture(uNebula, s * vec2(3.0, 1.6) - vec2(t * 0.006, uTravel * 0.003)).rgb;
  return mix(a, b, 0.4) * 1.25;
}

// A wall texture without a seam where the angle wraps: the detail follows whichever of the two measures round is smooth here.
vec4 wall(sampler2D s, vec2 uv, vec2 alt) {
  vec2 dx = dFdx(uv), dy = dFdy(uv), ax = dFdx(alt), ay = dFdy(alt);
  if (dot(ax, ax) + dot(ay, ay) < dot(dx, dx) + dot(dy, dy)) { dx = ax; dy = ay; }
  return textureGrad(s, uv, dx, dy);
}

void main() {
  vec2 p = (vUv * uRes - 0.5 * uRes) / uRes.y;
  float z0 = uTravel;
  vec3 ro = vec3(path(z0), z0);
  vec3 ahead = vec3(path(z0 + 2.5), z0 + 2.5);
  vec3 fw = normalize(ahead - ro);
  // The view rolls slowly with the swirl.
  float roll = sin(uTime * 0.13) * 0.35 + uTime * 0.05 * (1.0 - uCalm);
  vec3 up0 = vec3(sin(roll), cos(roll), 0.0);
  vec3 rt = normalize(cross(up0, fw));
  vec3 up = cross(fw, rt);
  float fov = 1.05 + 0.25 * uSpeed / 3.0 + 0.6 * uBurst * uBurst;
  vec3 rd = normalize(fw * fov + p.x * rt + p.y * up);

  // March to the wall (inside a bent tube the distance is about R less the distance off the centre line).
  float t = 0.05;
  vec3 pos = ro;
  for (int i = 0; i < 72; i++) {
    pos = ro + rd * t;
    float d = R - length(pos.xy - path(pos.z));
    if (d < 0.0015 * t) break;
    t += d * 0.7;
    if (t > 40.0) break;
  }
  // (A ray that ran out of steps grazes a wall: it shows the wall where it got to.)
  bool hit = t <= 40.0;

  // The wall's own coordinates (found for every pixel, so the texture lookups' derivatives stay defined): round the
  // bore and along it. The pattern twists along the way and turns slowly: the swirl. ALT measures round from the
  // other side, so the lookups pick their detail without a seam where the angle wraps.
  vec2 q = pos.xy - path(pos.z);
  float ang = atan(q.y, q.x) / TAU;
  float twist = pos.z * 0.035 + uTime * 0.015;
  float v = pos.z * 0.12;
  vec2 uv = vec2(ang + twist, v), alt = vec2(fract(ang + 1.0) + twist, v);
  vec3 stone = wall(uRune, uv * vec2(3.0, 1.0), alt * vec2(3.0, 1.0)).rgb;
  // The carving's relief: the stone's brightness a little further round and along (light from the far end grazes it).
  vec2 e = vec2(0.0025, 0.0);
  float l0 = dot(stone, vec3(0.333));
  float lu = dot(wall(uRune, uv * vec2(3.0, 1.0) + e.xy, alt * vec2(3.0, 1.0) + e.xy).rgb, vec3(0.333));
  float lv = dot(wall(uRune, uv * vec2(3.0, 1.0) + e.yx, alt * vec2(3.0, 1.0) + e.yx).rgb, vec3(0.333));
  vec2 flow = vec2(-uTime * 0.02, -uTime * 0.12 * (0.6 + uSpeed));
  vec3 mist = wall(uMist, uv * vec2(2.0, 0.6) + flow, alt * vec2(2.0, 0.6) + flow).rgb;
  vec2 slow = vec2(0.31, 0.17);
  float holes = dot(wall(uMist, uv * vec2(1.0, 0.18) + slow, alt * vec2(1.0, 0.18) + slow).rgb, vec3(0.333));

  vec3 fogCol = mix(vec3(0.05, 0.03, 0.10), vec3(0.03, 0.10, 0.10), 0.5 + 0.5 * sin(uTime * 0.21));
  // The far end: where the way leads, ever brighter as it nears; the land shows in it, faint, then clearer.
  float farGlow = pow(max(dot(rd, fw), 0.0), 30.0);
  vec3 farLight = mix(vec3(0.55, 0.35, 0.95), vec3(1.0, 0.86, 0.62), uNear) * (0.35 + 0.7 * uNear);
  vec2 lp = p * uLandAspect * (0.9 - 0.3 * uNear) + 0.5;
  vec3 land = texture(uLand, vec2(lp.x, 1.0 - lp.y)).rgb;
  // (Added over everything, wall or depth alike: a glow, never an edge.)
  vec3 glow = farLight * farGlow + land * (0.1 + 0.4 * uNear) * pow(farGlow, 0.6) * 0.5;
  vec3 col = fogCol;
  if (hit) {
    // The carved runes glow (their teal stands out of the grey), and breathe.
    float rune = smoothstep(0.03, 0.25, (stone.g + stone.b) * 0.5 - stone.r) * 0.9;
    float pulse = 0.65 + 0.35 * sin(uTime * 1.7 - pos.z * 0.6);
    vec3 runeCol = mix(vec3(0.25, 0.95, 0.80), vec3(0.65, 0.40, 1.0), 0.5 + 0.5 * sin(pos.z * 0.09 + uTime * 0.3));
    // Light: the far end ahead, a little from the eye; the bore's own curve shades it.
    vec3 n = normalize(vec3(-q, 0.0));
    float lit = 0.3 + 0.7 * max(dot(n, -rd), 0.0);
    // Grey stone, cut: the grooves' far sides catch the light, their near sides fall in shadow.
    float relief = clamp(1.0 + (lv - l0) * 9.0 + (lu - l0) * 3.0, 0.35, 1.8);
    vec3 grey = mix(vec3(l0), stone, 0.35) * vec3(0.78, 0.74, 0.86);
    col = grey * lit * relief * 1.25 + runeCol * rune * pulse * (0.8 + 0.6 * uNear);
    // Mist streaming over the stone, faster with the speed.
    col += mist * mist * 0.6;
    // Windows: where the slow mist is brightest the stone gives way to the night beyond (wider near the end).
    float open = smoothstep(0.34 - 0.12 * uNear, 0.62 - 0.12 * uNear, holes) * (1.0 - uCalm * 0.5);
    col = mix(col, beyond(rd, uTime) + farLight * 0.1, open * 0.8);
    // Depth fog into the dark of the far bore (the same as past the bore's end: no edge where it ends).
    float fog = max(1.0 - exp(-t * 0.06), smoothstep(24.0, 40.0, t));
    col = mix(col, fogCol, fog);
  }
  col += glow;

  // Sparks rushing past: points on planes ahead, stretched along their flight by the speed.
  if (uCalm < 0.5) {
    float spacing = 1.6;
    float base = floor(uTravel / spacing) * spacing;
    for (int k = 1; k <= 6; k++) {
      float pz = base + float(k) * spacing;
      float dz = pz - uTravel;
      if (dz < 0.15) continue;
      float s = dot(rd, fw);
      vec3 at = ro + rd * (dz / max(s, 0.05));
      vec2 local = (at.xy - path(at.z)) * 2.2;
      vec2 cell = floor(local);
      float h = hash(cell + pz * 1.7);
      if (h < 0.78) continue;
      vec2 c = cell + 0.5 + (vec2(hash(cell + 3.1 + pz), hash(cell + 7.7 + pz)) - 0.5) * 0.7;
      // (Not in the middle of the way, where one would fly into the eye.)
      if (length(c) < 1.1) continue;
      vec2 off = local - c;
      vec2 radial = normalize(c + 0.0001);
      float along = dot(off, radial), across = dot(off, vec2(-radial.y, radial.x));
      float stretch = 1.0 + uSpeed * 2.5;
      float spark = exp(-(along * along / (stretch * stretch) + across * across) * 900.0 * dz / 3.0);
      vec3 sc = mix(vec3(0.5, 1.0, 0.9), vec3(1.0, 0.85, 0.55), hash(cell + 11.0));
      col += sc * spark * (1.0 - dz / (spacing * 6.5)) * smoothstep(0.4, 1.6, dz) * 1.4;
    }
  }
  outColor = vec4(col, 1.0);
}`;

const FINISH = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uWay;
uniform vec2 uRes;
uniform float uTime, uSpeed, uFlash, uCalm;

float hash(vec2 p) { p = fract(p * vec2(443.89, 397.29)); p += dot(p, p + 19.19); return fract(p.x * p.y); }

void main() {
  vec2 c = vUv - 0.5;
  float edge = dot(c, c);
  // Chromatic aberration, growing to the edges and with the speed.
  vec2 ca = c * edge * (0.018 + 0.01 * uSpeed) * (1.0 - uCalm * 0.7);
  vec3 col = vec3(texture(uWay, vUv + ca).r, texture(uWay, vUv).g, texture(uWay, vUv - ca).b);
  // Bloom from the way's mipmaps: the bright parts, spread wide.
  vec3 b1 = textureLod(uWay, vUv, 2.0).rgb, b2 = textureLod(uWay, vUv, 4.0).rgb, b3 = textureLod(uWay, vUv, 6.0).rgb;
  vec3 bloom = max(b1 - 0.5, 0.0) * 0.35 + max(b2 - 0.4, 0.0) * 0.5 + max(b3 - 0.3, 0.0) * 0.6;
  col += bloom;
  // Tone (a soft shoulder), vignette, grain.
  col = 1.0 - exp(-col * 1.15);
  col *= 1.0 - edge * 1.1;
  col += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * 0.025;
  // The burst: the light the way ends in.
  col = mix(col, vec3(1.0, 0.95, 0.86), clamp(uFlash, 0.0, 1.0));
  outColor = vec4(col, 1.0);
}`;

/** What one frame shows. */
export interface WayState {
  /** Seconds since the tunnel began. */
  readonly time: number;
  /** How far along the way the view is (its units). */
  readonly travel: number;
  /** How fast it moves (units a second, about 0.5 to 6). */
  readonly speed: number;
  /** How near the end is (0 to 1: the load's progress, eased). */
  readonly near: number;
  /** The burst (0 to 1) and its flash (0 to 1). */
  readonly burst: number;
  readonly flash: number;
}

/** The pictures the walls and the far end are made of. */
export interface WayImages {
  readonly rune: TexImageSource;
  readonly mist: TexImageSource;
  readonly nebula: TexImageSource;
  readonly land: TexImageSource & { readonly width: number; readonly height: number };
}

type Gl = WebGL2RenderingContext;
/** KHR_parallel_shader_compile's query. */
const COMPLETION_STATUS = 0x91b1;

/** The tunnel's two shaders (the way and its finish), with their uniforms found. */
export function tunnelPrograms(gl: Gl): { way: Program; finish: Program } {
  const program = (fs: string): Program => {
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram()!;
    const vs = make(gl.VERTEX_SHADER, VERTEX), f = make(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, vs);
    gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    return { gl, p, vs, fs: f, at: new Map() };
  };
  return { way: program(WAY), finish: program(FINISH) };
}

interface Program { readonly gl: Gl; readonly p: WebGLProgram; readonly vs: WebGLShader; readonly fs: WebGLShader; readonly at: Map<string, WebGLUniformLocation | null> }

/** Whether a program linked; if not, why. Asked only once drawing begins (the driver compiles meanwhile, in parallel where it can). */
function linked(pr: Program): string | null {
  const { gl, p } = pr;
  if (gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  return `${gl.getShaderInfoLog(pr.fs) ?? ''} ${gl.getProgramInfoLog(p) ?? ''}`.trim();
}

function uniform(pr: Program, name: string): WebGLUniformLocation | null {
  if (!pr.at.has(name)) pr.at.set(name, pr.gl.getUniformLocation(pr.p, name));
  return pr.at.get(name)!;
}

export class TunnelPainter {
  private readonly way: Program;
  private readonly finish: Program;
  private readonly quad: WebGLVertexArrayObject;
  private readonly textures: WebGLTexture[] = [];
  private target: { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number } | null = null;
  private checked = false;
  private landAspect: [number, number] = [1, 1];
  /** The driver compiles the shaders in the background (KHR_parallel_shader_compile): no frame waits for them. */
  private readonly parallel: boolean;

  constructor(private readonly gl: Gl, private readonly calm: boolean) {
    this.parallel = !!gl.getExtension('KHR_parallel_shader_compile');
    ({ way: this.way, finish: this.finish } = tunnelPrograms(gl));
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  /** The pictures arrived: the walls' textures, repeated and mipmapped. */
  images(img: WayImages): void {
    const gl = this.gl;
    for (const [i, src] of [img.rune, img.mist, img.nebula, img.land].entries()) {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.generateMipmap(gl.TEXTURE_2D);
      const wrap = i < 3 ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.textures.push(t);
    }
    // The land's picture keeps its proportions in the far end (the view's units are its height).
    this.landAspect = [img.land.height / img.land.width, 1];
  }

  get ready(): boolean { return this.textures.length === 4; }

  /** True once a frame was drawn (its shaders built). */
  get built(): boolean { return this.checked; }

  /** Draws one frame at the canvas's size (`scale`: the way's share of it, the finish draws full size). */
  frame(s: WayState, w: number, h: number, scale: number): void {
    const gl = this.gl;
    if (!this.ready) return;
    if (!this.checked && this.parallel && !(gl.getProgramParameter(this.way.p, COMPLETION_STATUS) && gl.getProgramParameter(this.finish.p, COMPLETION_STATUS))) return;
    if (!this.checked) {
      this.checked = true;
      const bad = linked(this.way) ?? linked(this.finish);
      if (bad) throw new Error(`the tunnel's shaders: ${bad}`);
    }
    const tw = Math.max(16, Math.round(w * scale)), th = Math.max(16, Math.round(h * scale));
    const tgt = this.sized(tw, th);
    gl.bindVertexArray(this.quad);

    gl.bindFramebuffer(gl.FRAMEBUFFER, tgt.fb);
    gl.viewport(0, 0, tw, th);
    const way = this.way;
    gl.useProgram(way.p);
    gl.uniform2f(uniform(way, 'uRes'), tw, th);
    gl.uniform1f(uniform(way, 'uTime'), s.time);
    gl.uniform1f(uniform(way, 'uTravel'), s.travel);
    gl.uniform1f(uniform(way, 'uSpeed'), s.speed);
    gl.uniform1f(uniform(way, 'uNear'), s.near);
    gl.uniform1f(uniform(way, 'uBurst'), s.burst);
    gl.uniform1f(uniform(way, 'uCalm'), this.calm ? 1 : 0);
    gl.uniform2f(uniform(way, 'uLandAspect'), this.landAspect[0], this.landAspect[1]);
    ['uRune', 'uMist', 'uNebula', 'uLand'].forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i]);
      gl.uniform1i(uniform(way, n), i);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.activeTexture(gl.TEXTURE0 + 4);
    gl.bindTexture(gl.TEXTURE_2D, tgt.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    const fin = this.finish;
    gl.useProgram(fin.p);
    gl.uniform1i(uniform(fin, 'uWay'), 4);
    gl.uniform2f(uniform(fin, 'uRes'), w, h);
    gl.uniform1f(uniform(fin, 'uTime'), s.time);
    gl.uniform1f(uniform(fin, 'uSpeed'), s.speed);
    gl.uniform1f(uniform(fin, 'uFlash'), s.flash);
    gl.uniform1f(uniform(fin, 'uCalm'), this.calm ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The way's own target, made anew when the size changes. */
  private sized(w: number, h: number): { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number } {
    const gl = this.gl;
    if (this.target && this.target.w === w && this.target.h === h) return this.target;
    if (this.target) { gl.deleteTexture(this.target.tex); gl.deleteFramebuffer(this.target.fb); }
    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + 4);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    this.target = { tex, fb, w, h };
    return this.target;
  }
}
