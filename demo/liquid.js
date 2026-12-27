// Draws a graph as lit liquid in light and dark, then screens it into six inks, like the film.
export const INK = [[8, 6, 7], [52, 4, 14], [122, 10, 28], [220, 31, 58], [255, 104, 122], [246, 238, 226]];

const QUAD = `#version 300 es
precision highp float;
layout(location=0) in vec2 corner;
layout(location=1) in vec4 shape;   // wire: both ends. box: middle and half size
layout(location=2) in vec4 look;    // radius, heat, lift, kind (0 wire, 1 box, 2 container)
layout(location=3) in vec2 along;   // length of the path up to this wire, and its pulse
uniform vec2 size;
out vec2 p; flat out vec4 s; flat out vec4 l; flat out vec2 a;
void main() {
  float m = look.x * 1.6 + 16.0;
  vec2 lo, hi;
  if (look.w < 0.5) { lo = min(shape.xy, shape.zw) - m; hi = max(shape.xy, shape.zw) + m; }
  else { lo = shape.xy - shape.zw - 18.0; hi = shape.xy + shape.zw + 18.0; }
  p = mix(lo, hi, corner); s = shape; l = look; a = along;
  gl_Position = vec4(p / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const FIELD = `#version 300 es
precision highp float;
in vec2 p; flat in vec4 s; flat in vec4 l; flat in vec2 a;
uniform float time;
out vec4 o; // height, heat, glow, flat tone
void main() {
  float d, r = l.x;
  if (l.w < 0.5) {
    vec2 v = s.zw - s.xy; float q = dot(v, v);
    float t = q > 0.0 ? clamp(dot(p - s.xy, v) / q, 0.0, 1.0) : 0.0;
    float at = a.x + t * sqrt(q);
    float w = fract((at - time * 70.0) / 190.0) - 0.5;
    r *= 1.0 + a.y * exp(-w * w * 160.0);
    d = length(p - s.xy - v * t) - r;
  } else {
    vec2 q = abs(p - s.xy) - s.zw + r;
    d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  if (l.w > 1.5) {
    float line = 1.0 - smoothstep(0.4, 1.3, abs(d + 1.0));
    o = vec4(0, 0, 0, d < 0.0 ? max(0.12, line * 0.5) : 0.0);
    return;
  }
  float in_ = clamp(-d / r, 0.0, 1.0);
  float h = d < 0.0 ? sqrt(1.0 - (1.0 - in_) * (1.0 - in_)) * r + l.z : 0.0;
  o = vec4(h, d < 0.7 ? l.y : 0.0, exp(-max(d, 0.0) / 6.0) * min(r / 6.0, 1.0), 0);
}`;

const FULL = `#version 300 es
layout(location=0) in vec2 corner;
void main() { gl_Position = vec4(corner * 2.0 - 1.0, 0, 1); }`;

const INKS = `#version 300 es
precision highp float;
uniform sampler2D field; uniform vec2 size; uniform float time; uniform vec3 ink[6]; uniform float pool;
out vec4 o;
const float STOP[6] = float[6](0.03, 0.17, 0.34, 0.60, 0.88, 1.08);
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float wave(vec2 p) {
  vec2 w = vec2(noise(p * 0.7 + time * 0.05), noise(p * 0.7 + 9.0 - time * 0.04));
  return noise(p + w * 3.2) * 0.65 + noise(p * 2.1 + w * 4.0) * 0.35;
}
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
  // The pool: slow dark liquid that catches light in thin bright folds, stronger near the bottom.
  vec2 u = vec2(q.x * 0.0042, q.y * 0.0105);
  float e = 0.035, w = wave(u);
  vec2 g = vec2(wave(u + vec2(e, 0)) - w, wave(u + vec2(0, e)) - w) / e;
  vec3 n = normalize(vec3(-g * 0.95, 1));
  float shine = pow(max(dot(n, normalize(vec3(-0.35, 0.62, 0.72))), 0.0), 22.0);
  float y = q.y / size.y;
  float depth = smoothstep(0.95, 0.0, y);
  float tone = (0.06 + 0.17 * depth + shine * (0.12 + 0.50 * depth * depth)) * pool;
  // Liquid is darker close to the graph, so the graph stays readable.
  tone *= 1.0 - 0.75 * clamp(f.b, 0.0, 1.0);
  tone = max(tone, 0.03) + f.b * 0.10;
  tone = max(tone, f.a);
  float h = high(q);
  if (f.r > 0.0) {
    vec2 k = vec2(high(q + vec2(1, 0)) - high(q - vec2(1, 0)), high(q + vec2(0, 1)) - high(q - vec2(0, 1))) * 0.5;
    vec3 m = normalize(vec3(-k * 0.9, 1));
    float lit = dot(m, normalize(vec3(-0.30, 0.55, 0.78)));
    float spec = pow(max(dot(m, normalize(vec3(-0.18, 0.62, 0.80))), 0.0), 60.0);
    tone = 0.10 + 0.84 * max(lit, 0.0) + spec * 0.50;
    tone = mix(tone, 0.62 + 0.52 * max(lit, 0.0), f.g);
  }
  int c = 0;
  for (int i = 1; i < 5; i++) if (tone >= STOP[i]) c = i;
  float t = (tone - STOP[c]) / (STOP[c + 1] - STOP[c]);
  o = vec4(ink[t > bayer(ivec2(q)) ? c + 1 : c], 1);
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
    this.shapes = program(gl, QUAD, FIELD);
    this.screen = program(gl, FULL, INKS);
    const at = (p, ...names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    this.u1 = at(this.shapes, "size", "time");
    this.u2 = at(this.screen, "size", "time", "ink", "pool");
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

  draw(time, pool) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    gl.viewport(0, 0, this.w, this.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.shapes);
    gl.uniform2f(this.u1.size, this.w, this.h);
    gl.uniform1f(this.u1.time, time);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    if (this.count) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.screen);
    gl.uniform2f(this.u2.size, this.w, this.h);
    gl.uniform1f(this.u2.time, time);
    gl.uniform1f(this.u2.pool, pool);
    gl.uniform3fv(this.u2.ink, INK.flat().map((v) => v / 255));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
