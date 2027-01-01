import { fold, install } from "./install.js";
import { drip } from "./logo.js";
import { draw, ends } from "./notes.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const all = (s) => document.querySelectorAll(s);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 700px)");
const { codes, phone, frames } = JSON.parse($("#data").textContent);
const lab = $("#lab");
const status = $("#status");
// Which value each red word shows. The languages share it.
const first = narrow.matches ? phone : {};
let state = { ...first };
let lang = Object.keys(codes)[0];
let own = null; // the field with your own code
let stage;
let timer = 0;
let shown = null; // the layout on the stage

/** The code with the values that are picked, as in tools/marks.py. */
const expand = (code) => code.replace(/«([+&]?)(\w+):([\s\S]*?)»/g, (_, kind, key, body) => {
  const at = state[key] ?? 0;
  if (!kind) { const v = body.split("|"); return v[Math.min(at, v.length - 1)]; }
  return at ? (kind === "+" ? body.slice(body.indexOf(":") + 1) : body) : "";
});
const text = () => (own && lang === "js" ? own.value : expand(codes[lang]));
/** The name of the saved result for these values. */
function saved(of) {
  const keys = [...new Set([...codes[of].matchAll(/«[+&]?(\w+):/g)].map((m) => m[1]))].sort();
  return frames[of]?.[keys.map((k) => `${k}=${state[k] ?? 0}`).join(",")];
}

function paint() {
  for (const el of all("[data-with]")) el.hidden = !state[el.dataset.with];
  for (const key of all("[data-key]")) {
    const at = state[key.dataset.key] ?? 0;
    if (key.className === "put") key.setAttribute("aria-pressed", String(at > 0));
    else [...key.children].forEach((v, i) => { v.hidden = i !== Math.min(at, key.children.length - 1); });
  }
  $("#reset").disabled = !own && JSON.stringify(state) === JSON.stringify(first);
}

function say(words, wrong = false, out = "") {
  status.textContent = words;
  status.classList.toggle("wrong", wrong);
  if (own) { if (wrong) own.setAttribute("aria-invalid", "true"); else own.removeAttribute("aria-invalid"); }
  $("#said").textContent = out;
}

// The worker is replaced when code takes too long, for example in a loop without an end.
let worker;
let job = 0;
let watch = 0;
function start() {
  worker = new Worker(new URL("./guide-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data.job !== job) return;
    if (data.started) {
      watch = setTimeout(() => { worker.terminate(); start(); say("that took longer than 3 seconds, so it was stopped. is there a loop without an end?", true); }, 3000);
      return;
    }
    clearTimeout(watch);
    play(data);
  };
  worker.onerror = () => say("the engine could not start in this browser.", true);
}
function run() {
  clearTimeout(timer);
  clearTimeout(watch);
  job++;
  if (frames[lang]) {
    const r = saved(lang);
    play({ frames: r.svg ? [] : structuredClone(r.frames ?? [r]), svg: r.svg, said: r.said ? [r.said] : [], saved: true });
  } else {
    if (!worker) start();
    worker.postMessage({ job, code: own && lang === "js" ? own.value : expand(codes.js) });
  }
}

const count = (n) => `${n.toLocaleString("en")} box${n === 1 ? "" : "es"}`;
const time = (ms) => (ms < 0.1 ? "under 0.1 ms" : `${ms.toFixed(ms < 10 ? 1 : 0)} ms`);
/** Points along the curve of an edge whose two bends pull it, from the middle of one box to the middle of the other. */
function curve(e, nodes) {
  if (e.bends.length !== 2 || e.sourcePoint) return;
  const middle = (id) => { const n = nodes.get(id); return [n.x + n.width / 2, n.y + n.height / 2]; };
  const p = [middle(e.source), ...e.bends, middle(e.target)];
  e.bends = Array.from({ length: 23 }, (_, i) => {
    const t = (i + 1) / 24;
    const u = 1 - t;
    return [0, 1].map((k) => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k]);
  });
}
function show(frame, before, box) {
  if (!frame.ready) {
    frame.ready = true;
    if (frame.style === "SPLINES") { const nodes = new Map(frame.nodes.map((n) => [n.id, n])); for (const e of frame.edges) curve(e, nodes); }
    if ((frame.style ?? "ORTHOGONAL") === "ORTHOGONAL") ends(frame);
  }
  const old = before && new Set(before.nodes.map((n) => n.id));
  shown = frame;
  draw(stage, frame, { down: frame.down, ...(box && frame.routed ? { animate: false, glide: true } : {}), box, fresh: new Set(old ? frame.nodes.filter((n) => !old.has(n.id)).map((n) => n.id) : []) });
  for (const n of frame.nodes) if (n.name) { const tag = stage.tags.get(n.id); if (tag) tag.textContent = n.name; }
}
/** Shows the layouts one after the other, as they would arrive. */
function play({ frames: list, said = [], error, svg, saved: from }) {
  clearTimeout(timer);
  // An SVG that the code printed is shown as a picture.
  const drawn = svg ?? said.find((s) => s.startsWith("<svg"));
  // What the JavaScript printed says nothing about the other languages.
  const out = from || lang === "js" ? said.filter((s) => s !== drawn).join("\n") : "";
  const picture = $("#picture");
  picture.hidden = !drawn;
  lab.classList.toggle("drawn", Boolean(drawn));
  if (drawn) picture.src = `data:image/svg+xml,${encodeURIComponent(drawn)}`;
  $("#again").hidden = list.length < 2;
  if (error) { say(error, true, out); return; }
  if (drawn) { say(`an SVG of ${drawn.length.toLocaleString("en")} letters`, false, out); return; }
  if (!list.length) { say("nothing was laid out. call one of the layout functions.", true, out); return; }
  if ($("[name=step]")) { walk(list.at(-1)); return; }
  const last = list.length - 1;
  // A drag: many small steps, in one view that fits them all.
  const drag = list.some((f) => f.routed);
  const all = drag && list.flatMap((f) => f.nodes);
  const most = (f) => Math.max(...all.map(f));
  const box = drag ? [-most((n) => -n.x) - 24, -most((n) => -n.y) - 24, most((n) => n.x + n.width) + 24, most((n) => n.y + n.height) + 24] : null;
  const pause = drag ? 70 : Math.max(140, Math.min(900, 9000 / list.length));
  const names = { py: "Python", sh: "the terminal program", c: "the C program", blood: "the Blood program" };
  const what = (f) => (from ? `${count(f.nodes.length)}, a saved result of ${names[lang]}` : `${count(f.nodes.length)}, ${f.routed ? "new paths" : "laid out"} in ${time(f.ms)} in your browser`);
  const step = (i) => {
    show(list[i], i && !from ? list[i - 1] : null, box);
    say(last ? `${i + 1} of ${last + 1}: ${what(list[i])}` : what(list[i]), false, i === last ? out : "");
    if (i < last) timer = setTimeout(step, drag && !i ? 900 : pause, i + 1);
  };
  step(calm.matches ? last : 0);
}

/** How a layout comes to be: the same boxes after each step of the engine. */
function walk(final) {
  const words = [
    "1. boxes and lines, in the order you wrote them.",
    "2. each box goes one layer after what leads to it.",
    "3. boxes in a layer trade places, so fewer lines cross.",
    "4. each box moves close to its neighbors.",
    "5. lines go through the gaps. done.",
  ];
  const down = final.down;
  const [along, over] = down ? ["y", "x"] : ["x", "y"];
  const gap = down ? 140 : 62;
  const place = (order) => {
    const used = new Map();
    const spot = new Map();
    for (const n of order) { const i = used.get(n[along]) ?? 0; used.set(n[along], i + 1); spot.set(n.id, i * gap); }
    return (n) => ({ ...n, [over]: spot.get(n.id) });
  };
  const bare = final.edges.map((e) => ({ ...e, bends: [] }));
  const at = [
    final.nodes.map((n, i) => ({ ...n, x: (i % (down ? 2 : 4)) * 170, y: Math.floor(i / (down ? 2 : 4)) * 90 })),
    final.nodes.map(place(final.nodes)),
    final.nodes.map(place(final.nodes.toSorted((a, b) => a[over] - b[over]))),
    final.nodes,
    final.nodes,
  ];
  const go = (i) => {
    $(`[name=step][value="${i}"]`).checked = true;
    show({ nodes: at[i], edges: i === 4 ? final.edges : bare, down, style: i === 4 ? final.style : "NONE" });
    say(words[i]);
  };
  const auto = (i) => { go(i); if (i < 4) timer = setTimeout(auto, 1700, i + 1); };
  for (const input of all("[name=step]")) input.onchange = () => { clearTimeout(timer); go(Number(input.value)); };
  $("#walk").onclick = () => { clearTimeout(timer); auto(0); };
  go(Number($("[name=step]:checked").value));
}

/** Shows where a box is, and marks its name in the code. */
function pick(id) {
  const n = shown.nodes.find((v) => v.id === id);
  const r = (v) => Math.round(v * 10) / 10;
  say(`${n.name ?? id} is at x ${r(n.x)}, y ${r(n.y)}. it is ${r(n.width)} by ${r(n.height)}.`, false, $("#said").textContent);
  if (!window.Highlight || own) return;
  const ranges = [];
  const words = document.createTreeWalker($(`#code-${lang}`), NodeFilter.SHOW_TEXT);
  const name = new RegExp(`(?<![\\w-])${(n.name ?? id).replace(/[^\w ]/g, "\\$&")}(?![\\w-])`, "g");
  for (let t = words.nextNode(); t; t = words.nextNode()) {
    for (const m of t.data.matchAll(name)) { const range = new Range(); range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length); ranges.push(range); }
  }
  CSS.highlights.set("here", new Highlight(...ranges));
}

function speak(to) {
  lang = to;
  for (const pre of all(".codes > pre")) pre.hidden = pre.id !== `code-${lang}`;
  $("#edit").hidden = lang !== "js" || Boolean($("[name=step]"));
  try { localStorage.setItem("lang", lang); } catch {}
}
/** Turns the code into a field that you can type in. A copy behind it gives the colours and the height. */
function write() {
  const pre = $("#code-js");
  const code = expand(codes.js);
  const known = new Set(code.split("\n"));
  const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const back = document.createElement("code");
  back.setAttribute("aria-hidden", "true");
  const colour = () => {
    back.innerHTML = `${own.value.split("\n").map((line) => {
      const html = escape(line).replace(/(\/\/.*)|("(?:[^"\\]|\\.)*")|\b(import|from|await|const|let|for|of|new|return|if|else|function)\b/g, (m, note, string) => (note ? `<s>${m}</s>` : string ? `<b>${m}</b>` : `<i>${m}</i>`));
      return known.has(line) ? html : `<u>${html}</u>`;
    }).join("\n")}\n`;
  };
  own = Object.assign(document.createElement("textarea"), { value: code, spellcheck: false, autocapitalize: "off" });
  own.setAttribute("aria-label", "your code");
  own.setAttribute("aria-describedby", "status");
  let wait = 0;
  own.addEventListener("input", () => { colour(); clearTimeout(wait); wait = setTimeout(() => { if (own) run(); }, 300); });
  pre.firstElementChild.hidden = true;
  pre.append(back, own);
  pre.classList.add("live");
  pre.removeAttribute("tabindex");
  colour();
  own.focus({ preventScroll: true });
  $("#edit").hidden = true;
  paint();
}
function reset() {
  if (own) {
    const pre = $("#code-js");
    pre.firstElementChild.nextElementSibling.remove();
    own.remove();
    own = null;
    pre.firstElementChild.hidden = false;
    pre.classList.remove("live");
    pre.tabIndex = 0;
  }
  state = { ...first };
  CSS.highlights?.delete("here");
  speak(lang);
  paint();
  run();
}

fold();
if ($("#install")) install();

let tip = 0;
$("#copy").addEventListener("click", async () => {
  const note = $(".copies .tip");
  clearTimeout(tip);
  let words = "copied";
  try { await navigator.clipboard.writeText(text()); } catch { words = "could not copy"; }
  note.textContent = words;
  tip = setTimeout(() => { note.textContent = ""; }, 2000);
});
$(".codes").addEventListener("click", ({ target }) => {
  const key = target.closest("[data-key]");
  if (!key) return;
  state[key.dataset.key] = ((state[key.dataset.key] ?? 0) + 1) % Number(key.dataset.n);
  paint();
  run();
});
$("#edit").addEventListener("click", write);
$("#reset").addEventListener("click", reset);
$("#again").addEventListener("click", run);
for (const input of all("[name=lang]")) input.addEventListener("change", () => { speak(input.value); run(); });

try {
  let want = null;
  try { want = localStorage.getItem("lang"); } catch {}
  if (codes[want]) { lang = want; $(`[name=lang][value="${want}"]`).checked = true; }
  if (codes[lang]) { const keep = want; speak(lang); if (keep && !codes[keep]) try { localStorage.setItem("lang", keep); } catch {} }
  paint();
  stage = new Stage(lab, { onpick: pick });
  run();
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  lab.hidden = true;
  $("#problem").textContent = "the graph on this page could not start. it needs WebGL 2 and WebAssembly, which this browser or device does not offer. the code still works in your project.";
  $("#problem").hidden = false;
}
drip();
