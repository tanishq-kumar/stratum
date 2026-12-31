import { BLOOD_FIELD, BLOOD_INKS, POOL } from "./blood.js";
import { MATERIALS, FIELD as SHAPES, inks } from "./materials.js";

// Draws a graph in light and dark, then screens it into inks: grey for the graph, and blood for what matters.
const GREY = [[10, 10, 10], [19, 18, 17], [52, 50, 48], [108, 104, 99], [180, 176, 168], [242, 240, 234]];
const RED = [[10, 10, 10], [52, 4, 14], [122, 10, 28], [220, 31, 58], [255, 104, 122], [246, 238, 226]];

// The same inks on paper.
const PAPER = [[247, 245, 240], [238, 235, 227], [203, 198, 187], [138, 133, 123], [84, 80, 73], [20, 19, 15]];
const CRIMSON = [[110, 6, 26], [130, 8, 30], [160, 10, 36], [200, 16, 46], [240, 92, 110], [255, 250, 244]];
const HAZE = [[247, 245, 240], [248, 217, 217], [233, 138, 148], [200, 16, 46], [200, 16, 46], [200, 16, 46]];
const INK = { dark: { grey: GREY, red: RED, flat: RED }, light: { grey: PAPER, red: CRIMSON, flat: HAZE } };

const quad = (wire, box) => `#version 300 es
precision highp float;
layout(location=0) in vec2 corner;
layout(location=1) in vec4 shape;   // wire: both ends. box: middle and half size
layout(location=2) in vec4 look;    // radius, heat, lift, kind (0 wire, 1 box, 2 container)
layout(location=3) in vec2 along;   // length of the path up to this wire, and its pulse
uniform vec2 size;
out vec2 p; flat out vec4 s; flat out vec4 l; flat out vec2 a;
void main() {
  float m = look.x * 2.0 + ${wire};
  vec2 lo, hi;
  if (look.w < 0.5) { lo = min(shape.xy, shape.zw) - m; hi = max(shape.xy, shape.zw) + m; }
  else { float far = ${box}; lo = shape.xy - shape.zw - far; hi = shape.xy + shape.zw + far; }
  p = mix(lo, hi, corner); s = shape; l = look; a = along;
  gl_Position = vec4(p / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const FIELD = `#version 300 es
precision highp float;
in vec2 p; flat in vec4 s; flat in vec4 l; flat in vec2 a;
uniform float time;
out vec4 o; // height of the liquid, how red it is, smoke, flat tone
float hash(vec2 q) { q = fract(q * vec2(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
float noise(vec2 q) {
  vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float dome(float d, float r) { float k = 1.0 - clamp(-d / r, 0.0, 1.0); return sqrt(1.0 - k * k) * r; }
void main() {
  if (l.w < 0.5) {
    vec2 v = s.zw - s.xy; float q = dot(v, v);
    float t = q > 0.0 ? clamp(dot(p - s.xy, v) / q, 0.0, 1.0) : 0.0;
    float off = length(p - s.xy - v * t);
    // A drop runs along the wire. On a lit wire it is a bulge in the liquid.
    float w = (fract((a.x + t * sqrt(q) - time * 64.0) / 330.0) - 0.5) * 330.0;
    if (l.y > 0.5) {
      float r = l.x * (1.0 + 0.9 * a.y * exp(-w * w / 60.0));
      float d = off - r;
      o = vec4(d < 0.0 ? dome(d, r) + l.z : 0.0, d < 0.0 ? 1.0 : 0.0, 0, 0);
      return;
    }
    float r = 3.6 * a.y, d = length(vec2(off, w * (w > 0.0 ? 1.0 : 0.55))) - r;
    if (d < 0.0) { o = vec4(dome(d, r) + 1.0, 1, 0, 0); return; }
    o = vec4(0, 0, 0, off < max(l.x, 0.51) ? 0.60 : 0.0);
    return;
  }
  vec2 c = p - s.xy, q = abs(c) - s.zw + l.x;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - l.x;
  float line = d < 0.0 && d > -1.0 ? 1.0 : 0.0;
  if (l.w > 1.5) { o = vec4(0, 0, 0, line * 0.30); return; }
  if (s.w < 4.0) { o = vec4(0, l.y > 0.3 ? 1.0 : 0.0, 0, d < 0.4 ? 0.62 : 0.0); return; }
  float stamp = clamp(l.y * 2.0 - 1.0, 0.0, 1.0);
  if (d >= 0.0) {
    // Smoke rises from a box that waits to be clicked. The box under the pointer gives more.
    vec2 u = vec2(c.x, c.y + time * 16.0) * 0.085 + s.zw * 0.37;
    float puff = noise(u) * 0.65 + noise(u * 2.2 + 7.0) * 0.35;
    float reach = (l.z > 1.5 ? 24.0 : 17.0) * (c.y < 0.0 ? 1.25 : 0.7);
    float m = l.z > 0.0 ? smoothstep(1.0, 0.0, d / reach) * clamp(puff * 2.0 - 0.35, 0.0, 1.0) : 0.0;
    o = vec4(0, 0, m * (l.z > 1.5 ? 0.62 : 0.46), 0);
    return;
  }
  float edge = clamp(l.y * 2.0, 0.0, 1.0);
  // Light from above leaves a grain in the lower half.
  float grain = 0.17 + 0.14 * pow(clamp((c.y / s.w + 0.7) / 1.7, 0.0, 1.0), 1.5);
  o = vec4(0, max(stamp, line * edge), 0, max(mix(grain, 0.60, stamp), line * mix(0.34, 0.60, edge)));
}`;

const FULL = `#version 300 es
layout(location=0) in vec2 corner;
void main() { gl_Position = vec4(corner * 2.0 - 1.0, 0, 1); }`;

const INKS = `#version 300 es
precision highp float;
uniform sampler2D field; uniform vec2 size; uniform vec3 grey[6]; uniform vec3 red[6]; uniform vec3 flatred[6]; uniform float grid;
out vec4 o;
const float STOP[6] = float[6](0.03, 0.17, 0.34, 0.60, 0.88, 1.08);
vec4 at(vec2 q) { return texture(field, q / size); }
float high(vec2 q) {
  return at(q).r * 0.36 + (at(q + vec2(1, 0)).r + at(q - vec2(1, 0)).r + at(q + vec2(0, 1)).r + at(q - vec2(0, 1)).r) * 0.16;
}
float bayer(ivec2 q) {
  int v = 0, x = q.x ^ q.y, y = q.y;
  for (int i = 0; i < 3; i++) { v = (v << 2) | (((x >> i) & 1) << 1) | ((y >> i) & 1); }
  return (float(v) + 0.5) / 64.0;
}
void main() {
  vec2 q = gl_FragCoord.xy;
  vec4 f = at(q);
  float tone = max(f.a, 0.03);
  if (grid > 0.0 && f.a < 0.03 && all(lessThan(mod(vec2(q.x, size.y - q.y), grid), vec2(2)))) tone = 0.34;
  float hot = f.g;
  if (f.r <= 0.0 && f.a < 0.03 && f.b > 0.03) { tone = f.b; hot = 1.0; }
  if (f.r > 0.0) {
    vec2 k = vec2(high(q + vec2(1, 0)) - high(q - vec2(1, 0)), high(q + vec2(0, 1)) - high(q - vec2(0, 1))) * 0.5;
    vec3 m = normalize(vec3(-k * 0.9, 1));
    float lit = dot(m, normalize(vec3(-0.30, 0.55, 0.78)));
    float spec = pow(max(dot(m, normalize(vec3(-0.18, 0.62, 0.80))), 0.0), 40.0);
    tone = 0.14 + 0.66 * max(lit, 0.0) + spec * 0.34;
  }
  int c = 0;
  for (int i = 1; i < 5; i++) if (tone >= STOP[i]) c = i;
  float th = bayer(ivec2(q));
  int n = (tone - STOP[c]) / (STOP[c + 1] - STOP[c]) > th ? c + 1 : c;
  o = vec4(hot > th ? (f.r > 0.0 ? red[n] : flatred[n]) : grey[n], 1);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return p;
}

export const FLOATS = 10; // per shape

export class Liquid {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
    if (!gl || !gl.getExtension("EXT_color_buffer_float")) throw new Error("WebGL 2 is not available");
    this.gl = gl;
    this.count = 0;
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => { this.setup(); this.onrestore?.(); });
    this.setup();
  }

  setup() {
    const gl = this.gl;
    this.shapes = program(gl, quad("6.0", "look.z > 0.0 ? 34.0 : 3.0"), FIELD);
    this.bloodShapes = program(gl, quad("16.0", "18.0"), BLOOD_FIELD);
    this.bloodScreen = program(gl, FULL, BLOOD_INKS);
    this.screen = program(gl, FULL, INKS);
    this.made = {};
    this.uniforms = (p, ...names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    const at = (p, ...names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    this.u1 = at(this.shapes, "size", "time");
    this.u2 = at(this.screen, "size", "grey", "red", "flatred", "grid");
    this.u3 = at(this.bloodShapes, "size", "time");
    this.u4 = at(this.bloodScreen, "size", "time", "ink");
    const corner = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corner);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    [[1, 4, 0], [2, 4, 16], [3, 2, 32]].forEach(([i, n, offset]) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOATS * 4, offset);
      gl.vertexAttribDivisor(i, 1);
    });
    this.texture = gl.createTexture();
    this.target = gl.createFramebuffer();
    this.w = this.h = 0;
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    this.canvas.width = this.w = w;
    this.canvas.height = this.h = h;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
  }

  upload(data, count) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * FLOATS), gl.DYNAMIC_DRAW);
    this.count = count;
  }

  draw(time, grid = 0, theme = "dark") {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    const material = MATERIALS[theme];
    if (material && !this.made[theme]) {
      const [shapes, screen] = [program(gl, quad("16.0", "18.0"), material.field?.(SHAPES) ?? SHAPES), program(gl, FULL, inks(material))];
      this.made[theme] = { shapes, screen, u: this.uniforms(shapes, "size", "time"), v: this.uniforms(screen, "size", "time", "ink") };
    }
    const made = this.made[theme];
    const blood = theme === "blood" || Boolean(material);
    gl.viewport(0, 0, this.w, this.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const u = made ? made.u : blood ? this.u3 : this.u1;
    gl.useProgram(made ? made.shapes : blood ? this.bloodShapes : this.shapes);
    gl.uniform2f(u.size, this.w, this.h);
    gl.uniform1f(u.time, time);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    if (this.count) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (blood) {
      const v = made ? made.v : this.u4;
      gl.useProgram(made ? made.screen : this.bloodScreen);
      gl.uniform2f(v.size, this.w, this.h);
      gl.uniform1f(v.time, time);
      gl.uniform3fv(v.ink, (made ? material.inks.flat() : POOL).flat().map((v) => v / 255));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }
    gl.useProgram(this.screen);
    gl.uniform2f(this.u2.size, this.w, this.h);
    gl.uniform1f(this.u2.grid, grid);
    const ink = INK[theme];
    gl.uniform3fv(this.u2.grey, ink.grey.flat().map((v) => v / 255));
    gl.uniform3fv(this.u2.red, ink.red.flat().map((v) => v / 255));
    gl.uniform3fv(this.u2.flatred, ink.flat.flat().map((v) => v / 255));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
