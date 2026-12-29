// The link to GitHub: letters and a small git branch, all one pool of blood. It drips, and reaches for the pointer.
// The shapes are drawn 236 by 72 and shown at K of that size.
const K = 0.7;
const [W, H] = [165, 50];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const INK = [[52, 4, 14], [122, 10, 28], [220, 31, 58], [255, 104, 122], [255, 232, 234]];
const DROPS = [[16, 14, 6.5], [16, 50, 6.5], [42, 22, 6.5]]; // the commits: x, y and size
const DRIPS = [[73, 47, 13, 0], [117, 48, 9, 2.9], [150, 48, 16, 1.4], [199, 47, 11, 3.8], [16, 55, 10, 4.6]]; // x, y, length and start
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
/** Joins two shapes the way liquid does. */
function melt(a, b, k) {
  const h = k - Math.abs(a - b);
  const m = a < b ? a : b;
  return h > 0 ? m - (h * h * 0.25) / k : m;
}
const reach = (x, y) => Math.sqrt(x * x + y * y);
/** The distance to a line that gets thicker or thinner along the way. */
function line(x, y, ax, ay, bx, by, ra, rb) {
  const [dx, dy] = [bx - ax, by - ay];
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - mix(ra, rb, t);
}
/** The branch leaves the trunk and curves up to its own commit. */
const curve = (t) => [mix(mix(16, 17, t), mix(17, 42, t), t), mix(mix(44, 33, t), mix(33, 24, t), t)];
const BRANCH = Array.from({ length: 9 }, (_, i) => curve(i / 8));

export async function bleed(link) {
  const canvas = link.querySelector("canvas");
  const image = new Image();
  image.src = "github.png";
  await image.decode();
  Object.assign(canvas, { width: W, height: H });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, W, H);
  // What does not move: the letters and the wires of the branch.
  const still = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const [x, y] = [(i % W) / K, Math.floor(i / W) / K];
    let d = (pixels.data[i * 4] - 128) / 10;
    if (x < 62) {
      d = Math.min(d, line(x, y, 16, 14, 16, 50, 1.8, 1.8));
      for (let k = 1; k < BRANCH.length; k++) d = Math.min(d, line(x, y, ...BRANCH[k - 1], ...BRANCH[k], 1.8, 1.8));
    }
    still[i] = d;
  }
  const field = new Float32Array(W * H);
  const swayY = new Float32Array(W);
  const hand = { x: 120, y: 36, tx: 120, ty: 36, on: 0, want: 0 };
  let [time, last, frame, visible] = [2.2, 0, 0, false];

  function paint() {
    const wave = 0.5 + hand.on * 1.3;
    const drips = DRIPS.map(([x, y, long, start]) => {
      const t = ((time + start) % 5.6) / 5.6;
      const grow = clamp(t / 0.6);
      const fall = clamp((t - 0.6) / 0.24);
      const at = y + long * grow ** 2 * (t < 0.6 ? 1 : 1 - fall);
      return { x, y, at, thick: 1.5 - 0.6 * grow, fall: t > 0.6 && fall < 1 ? y + long + fall * fall * 30 : 0 };
    });
    // Blood runs from commit to commit, and each one swells when it arrives.
    const go = (time * 0.55) % 1;
    const run = [[16, mix(50, 14, go)], curve(go)];
    const beat = (o) => 1.1 * Math.max(0, Math.cos((go - o) * Math.PI * 2)) ** 6;
    const size = [beat(1), beat(0), beat(1)];
    // Plain loops from here on: this runs for every dot, many times a second.
    const hot = hand.on > 0.01;
    for (let x = 0; x < W; x++) swayY[x] = Math.sin((x / K) * 0.13 + time * 1.7);
    for (let row = 0, i = 0; row < H; row++) {
      const y = row / K;
      const swayX = Math.sin(y * 0.23 + time * 2.1);
      for (let col = 0; col < W; col++, i++) {
        const x = col / K;
        // The surface sways, more so under the pointer.
        const far = hot ? (x - hand.x) ** 2 + (y - hand.y) ** 2 : 1e9;
        const near = far < 4000 ? hand.on * Math.exp(-far / 900) : 0;
        let d = still[i];
        if (d < 8) {
          const sway = 0.45 + near * 2.2;
          const sx = Math.min(Math.max(col + swayX * sway * K, 0), W - 1.001);
          const sy = Math.min(Math.max(row + swayY[col] * sway * K, 0), H - 1.001);
          const x0 = sx | 0;
          const y0 = sy | 0;
          const j = y0 * W + x0;
          const k = y0 + 1 < H ? j + W : j;
          const fx = sx - x0;
          const top = still[j] + (still[j + 1] - still[j]) * fx;
          d = top + (still[k] + (still[k + 1] - still[k]) * fx - top) * (sy - y0) - near * wave;
        }
        if (x < 62) {
          for (let k = 0; k < 3; k++) d = melt(d, reach(x - DROPS[k][0], y - DROPS[k][1]) - DROPS[k][2] - size[k], 5);
          for (let k = 0; k < 2; k++) d = melt(d, reach(x - run[k][0], y - run[k][1]) - 2.6, 4);
        }
        for (let k = 0; k < drips.length; k++) {
          const p = drips[k];
          const dx = x - p.x;
          if (dx > 12 || dx < -12) continue;
          if (y > p.y - 10) {
            const t = Math.min(Math.max((y - p.y + 4) / (p.at - p.y + 4), 0), 1);
            const thread = reach(dx, y - p.y + 4 - (p.at - p.y + 4) * t) - p.thick - 0.6 * (1 - t);
            d = melt(d, Math.min(thread, reach(dx, y - p.at) - 2.3), 5);
          }
          if (p.fall) d = Math.min(d, reach(dx, (y - p.fall) * 0.8) - 2.2);
        }
        if (near > 0.02) d = melt(d, Math.sqrt(far) - 7.5 * hand.on, 14 * hand.on + 0.1);
        field[i] = d;
      }
    }
    const { data } = pixels;
    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i++) {
        const d = field[i];
        const o = i * 4;
        if (d >= 0) { data[o + 3] = 0; continue; }
        // A round edge, lit from the top left, with a wet shine.
        const edge = 1 - Math.min(-d / 5, 1);
        const nx = ((field[x + 1 < W ? i + 1 : i] - field[x ? i - 1 : i]) / 2) * K * edge;
        const ny = ((field[y + 1 < H ? i + W : i] - field[y ? i - W : i]) / 2) * K * edge;
        const nz = Math.sqrt(Math.max(1 - nx * nx - ny * ny, 0));
        const light = Math.max(0, nx * -0.42 + ny * -0.66 + nz * 0.62);
        const shine = Math.max(0, nx * -0.27 + ny * -0.42 + nz * 0.87) ** 40 * (edge > 0.25 ? 1 : 0.25);
        const v = Math.min(0.1 + light * 0.5 + shine * 0.55, 0.999) * (INK.length - 1);
        const step = v | 0;
        const ink = INK[step + (v - step > BAYER[(y & 3) * 4 + (x & 3)] ? 1 : 0)];
        data[o] = ink[0];
        data[o + 1] = ink[1];
        data[o + 2] = ink[2];
        data[o + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }

  function tick(ms) {
    frame = 0;
    if (!visible) { last = 0; return; }
    if (ms - last > (hand.on > 0.01 || hand.want ? 30 : 45)) { // slower when nobody plays with it
      const dt = last ? Math.min(ms - last, 60) / 1000 : 0;
      last = ms;
      time += dt * (1 + hand.on * 1.2);
      hand.on += (hand.want - hand.on) * Math.min(dt * 6, 1);
      hand.x += (hand.tx - hand.x) * Math.min(dt * 9, 1);
      hand.y += (hand.ty - hand.y) * Math.min(dt * 9, 1);
      paint();
    }
    frame = requestAnimationFrame(tick);
  }
  const go = () => { if (!frame && visible && !calm.matches) frame = requestAnimationFrame(tick); };
  link.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    [hand.tx, hand.ty] = [((e.clientX - r.left) / r.width) * (W / K), ((e.clientY - r.top) / r.height) * (H / K)];
    if (!hand.want) [hand.x, hand.y] = [hand.tx, hand.ty];
    hand.want = 1;
  });
  link.addEventListener("pointerleave", () => { hand.want = 0; });
  link.addEventListener("focus", () => { if (link.matches(":focus-visible")) Object.assign(hand, { tx: 150, ty: 36, want: 1 }); });
  link.addEventListener("blur", () => { hand.want = 0; });
  calm.addEventListener("change", go);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; go(); }).observe(link);
  paint();
  link.classList.add("wet");
}
