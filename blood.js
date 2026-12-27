// The blood theme: the whole graph is lit liquid over a slow dark pool.
export const POOL = [[8, 6, 7], [52, 4, 14], [122, 10, 28], [220, 31, 58], [255, 104, 122], [246, 238, 226]];

export const BLOOD_FIELD = `#version 300 es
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

export const BLOOD_INKS = `#version 300 es
precision highp float;
uniform sampler2D field; uniform vec2 size; uniform float time; uniform vec3 ink[6];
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
  float tone = (0.06 + 0.17 * depth + shine * (0.12 + 0.50 * depth * depth));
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
