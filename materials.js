// Themes that draw the graph in another material than blood. Each has four rows of six inks: ground, box, wire and lit.
import { BLOOD_FIELD, BLOOD_INKS } from "./blood.js";
const hex = (row) => row.split(" ").map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));

export const MATERIALS = {
  rock: {
    round: 0.16, inks: ["#0d0a07 #241a10 #453220 #7a5a38 #b08a5c #e6cfa4", "#2a2016 #574430 #8e7352 #c4a578 #e4cfa6 #fbf1da", "#1c0d04 #45210c #7a4119 #a8622a #cc8a48 #eec088", "#5a2c02 #b0640a #eb9c1c #ffc845 #ffe794 #fffbe8"].map(hex),
    ground: `
  // Beds of rock, bent a little, and broken once by a fault.
  float x = q.x * 0.006, side = step(q.x + q.y * 0.45, size.x * 0.62);
  float y = q.y + (noise(vec2(x, 3.0)) - 0.5) * 34.0 + (noise(vec2(x * 4.0, q.y * 0.02)) - 0.5) * 7.0 + side * 17.0 + q.x * 0.05;
  float bed = floor(y / 13.0 + noise(vec2(floor(y / 26.0), 1.0)) * 0.9), in_ = fract(y / 13.0 + noise(vec2(floor(y / 26.0), 1.0)) * 0.9);
  float tone = 0.07 + 0.25 * pow(hash(vec2(bed, 7.0)), 1.6) + (noise(q * vec2(0.18, 0.9)) - 0.5) * 0.09;
  tone -= 0.07 * smoothstep(0.86, 1.0, in_);
  if (hash(vec2(bed, 2.0)) > 0.72) tone += 0.16 * step(0.80, noise(q * 0.42 + bed));
  float crack = abs(q.x + q.y * 0.45 - size.x * 0.62 + (noise(vec2(q.y * 0.08, 5.0)) - 0.5) * 8.0);
  tone *= smoothstep(0.0, 2.2, crack) * 0.85 + 0.15;`,
    box: `tone += (noise(q * vec2(0.10, 0.95)) - 0.5) * 0.20;`,
    wire: `tone += (hash(floor(q)) - 0.5) * 0.16;`,
  },
  ice: {
    round: 0.36, inks: ["#050a12 #0a1a2c #12395a #2a78a6 #7cc4e4 #eefaff", "#0f3048 #2b6d92 #62aed0 #a5dbef #d8f3fb #ffffff", "#061c2e #0e3f60 #1c6792 #3a94c4 #74bfe2 #bfe8f8", "#3a5a68 #7fb6c8 #c6ecf6 #ecfcff #ffffff #ffffff"].map(hex),
    ground: `
  // An ice core: a thin line for each summer, air that was caught, and light that comes from above.
  float y = q.y + (noise(vec2(q.x * 0.004, 2.0)) - 0.5) * 16.0;
  float up = q.y / size.y;
  float year = y / mix(9.0, 24.0, up);
  float tone = 0.06 + 0.17 * up * up + 0.10 * noise(vec2(floor(year), 4.0));
  tone += 0.13 * smoothstep(0.84, 0.97, fract(year)) * (0.35 + 0.65 * noise(vec2(q.x * 0.013, floor(year))));
  vec2 u = vec2(q.x * 0.006 + q.y * 0.004, q.y * 0.002);
  tone += 0.20 * up * pow(wave(u), 3.0) * 1.8;
  vec2 cell = floor(q / 11.0), at_ = fract(q / 11.0) - 0.5; float seed = hash(cell + 3.0);
  vec2 off = (vec2(hash(cell), hash(cell + 9.0)) - 0.5) * 0.6;
  if (seed > 0.90) tone += 0.42 * step(length((at_ - off) * 11.0), 0.6 + 1.5 * (seed - 0.90) * 10.0);`,
    box: `float vein = abs(fract((q.x * 0.55 + q.y + (noise(q * 0.05) - 0.5) * 40.0) / 61.0) - 0.5);
    tone = tone * 0.94 + 0.05 + 0.22 * smoothstep(0.045, 0.0, vein);`,
    wire: ``,
  },
  loom: {
    round: 0.10, inks: ["#cdbf9f #d9ccae #e3d8bd #ece3cc #f3ecdc #fbf6ea", "#141a45 #1c2660 #2a3780 #3f4f9e #6d7cc0 #aab4e0", "#1a2256 #26327a #38489a #5868b6 #8d9ad2 #c3cbec", "#7a2604 #a83a0a #d1551a #ea7a35 #f7a566 #ffd3ac"].map(hex),
    ground: `
  // Plain linen: one thread over, one under. No thread is even.
  vec2 cloth = floor(q / 3.0), i = fract(q / 3.0);
  float over = mod(cloth.x + cloth.y, 2.0);
  float slub = over > 0.5 ? noise(vec2(cloth.x * 0.9, q.y * 0.02)) : noise(vec2(q.x * 0.02, cloth.y * 0.9 + 40.0));
  float tone = 0.80 + 0.17 * (slub - 0.5) + (over > 0.5 ? 0.04 : -0.05) - 0.10 * step(0.67, over > 0.5 ? i.x : i.y);
  tone -= f.b * 0.14;`,
    box: `float rib = fract((q.x + abs(mod(q.y, 12.0) - 6.0) * 1.0) / 4.0);
    tone = 0.30 + 0.26 * step(0.5, rib) * tone + 0.12 * (tone - 0.6);`,
    wire: `tone = tone * 0.72 + 0.20 * step(0.5, fract((q.x + q.y) / 5.0)) - 0.02;`,
  },
  circuit: {
    round: 0.10, inks: ["#04100a #0a2417 #0f3a25 #1a5a3b #2f8a5c #7fd9ab", "#070b09 #111815 #1d2722 #2c3932 #4b5c53 #8fa399", "#0a2417 #14492f #1f7a50 #33b277 #74e6ae #e2fff0", "#4a3208 #8a6312 #cf9a2a #f4c84f #ffe9a6 #fffdf0"].map(hex),
    // Chips have pins and a dot at the first one. A signal is light and not a bulge.
    field: (code) => code.replace("r *= 1.0 + a.y * 0.8 * exp(-w * w * 160.0);", "signal = min(a.y, 0.5) * exp(-w * w * 420.0);").replace("float d, r = l.x;", "float d, signal = 0.0, r = l.x;")
      .replace("l.w > 0.5 && d < 0.0 ? 2.0 : 0.0);", "l.w > 0.5 && d < 0.0 ? 2.0 : d < 0.0 ? signal : 0.0);\n" + `
  if (l.w > 0.5 && s.w > 7.0) {
    vec2 c = p - s.xy; float room = s.z - 4.0, pins = max(floor(room / 4.5), 1.0);
    float leg = abs(fract((c.x + room) / (2.0 * room) * pins) - 0.5);
    if (d >= 0.0 && d < 3.4 && abs(c.x) < room && abs(c.y) > s.w && leg < 0.22) o.a = 0.9;
    if (length(c - vec2(4.6 - s.z, s.w - 4.6)) < 1.5) o.a = 2.5;
  }`),
    ground: `
  // Traces of the layer below: each tile joins the middle of its sides, so every line goes on in the next one.
  float w = 26.0; vec2 cell = floor(q / w), i = fract(q / w) * w - w * 0.5;
  float kind = hash(cell + 1.7), line;
  if (kind < 0.42) { vec2 k = kind < 0.21 ? i : vec2(-i.x, i.y); line = abs(abs(k.x + k.y) - w * 0.5) * 0.707; }
  else if (kind < 0.62) line = abs(i.y);
  else if (kind < 0.80) line = abs(i.x);
  else line = min(max(abs(i.x), -9.0), abs(i.y));
  float tone = 0.20 + 0.03 * (noise(q * 0.02) - 0.5) + 0.015 * step(0.5, fract((q.x + q.y) / 4.0));
  tone += 0.13 * step(line, 1.6);
  float hole = length(i); if (kind > 0.90) tone = hole < 1.6 ? 0.04 : hole < 4.2 ? 0.46 : tone;`,
    box: `tone = f.g > 0.5 ? tone : f.a > 2.2 ? 0.10 : tone * 0.62;`,
    wire: `tone = 0.66 + 0.16 * lit + f.a * 1.1; if (f.a > 0.22) row = 2;`,
  },
};

// The shapes of the blood theme, but a box says that it is one, and a pulse is smaller.
export const FIELD = BLOOD_FIELD.replace("min(r / 6.0, 1.0), 0);", "min(r / 6.0, 1.0), l.w > 0.5 && d < 0.0 ? 2.0 : 0.0);").replace("1.0 + a.y * exp", "1.0 + a.y * 0.8 * exp");

export const inks = ({ ground, box, wire }) => BLOOD_INKS.slice(0, BLOOD_INKS.indexOf("void main")).replace("ink[6]", "ink[24]") + `void main() {
  vec2 q = gl_FragCoord.xy;
  vec4 f = at(q);
  ${ground}
  ${ground.includes("linen") ? "" : "tone *= 1.0 - 0.62 * clamp(f.b, 0.0, 1.0);"}
  int row = 0;
  if (f.a > 0.0 && f.a < 1.5) { tone = ${ground.includes("linen") ? "step(0.45, fract((q.x + q.y) / 9.0)) * step(0.2, f.a) > 0.5 ? 0.62 : tone; if (tone == 0.62) row = 2" : "f.a > 0.2 ? 0.50 : tone * 0.72"}; }
  // The pins of a chip.
  if (f.a > 0.8 && f.a < 1.5) { row = 3; tone = 0.52; }
  if (f.r > 0.0) {
    vec2 k = vec2(high(q + vec2(1, 0)) - high(q - vec2(1, 0)), high(q + vec2(0, 1)) - high(q - vec2(0, 1))) * 0.5;
    vec3 m = normalize(vec3(-k * 0.9, 1));
    float lit = max(dot(m, normalize(vec3(-0.30, 0.55, 0.78))), 0.0);
    float spec = pow(max(dot(m, normalize(vec3(-0.18, 0.62, 0.80))), 0.0), 60.0);
    tone = 0.10 + 0.84 * lit + spec * ${ground.includes("linen") ? "0.0" : "0.30"};
    if (f.a > 1.5) { row = 1; ${box} } else { row = 2; ${wire} }
  }
  float th = bayer(ivec2(q));
  if (f.r > 0.0 && f.g > th) row = 3;
  int c = 0;
  for (int i = 1; i < 5; i++) if (tone >= STOP[i]) c = i;
  float t = (tone - STOP[c]) / (STOP[c + 1] - STOP[c]);
  o = vec4(ink[row * 6 + (t > th ? c + 1 : c)], 1);
}`;
