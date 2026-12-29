import { draw, ends } from "./notes.js";
import { drip } from "./logo.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const recipes = new Map([...document.querySelectorAll(".recipe")].map((el) => [el.id, { el, first: el.querySelector(".js-code code").textContent }]));
const lab = $("#lab");
const status = $("#lab-status");
let stage;
let open = null; // the example on show
let timer = 0;
let clean = false; // the next graph is another one, so nothing moves over from the last

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** The same colours as the code in the page. Lines that you changed get a red tint. */
function paint(code, first) {
  const known = new Set(first.split("\n"));
  return code.split("\n").map((line) => {
    const html = escape(line).replace(/(\/\/.*)|("(?:[^"\\]|\\.)*"|`[^`]*`)|\b(import|from|await|const|let|for|of|new|return|if|else|function)\b/g, (all, note, text) => (note ? `<s>${all}</s>` : text ? `<b>${all}</b>` : `<i>${all}</i>`));
    return known.has(line) ? html : `<u>${html}</u>`;
  }).join("\n");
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
      watch = setTimeout(() => {
        worker.terminate();
        start();
        say("that took longer than 3 seconds, so it was stopped. is there a loop without an end?", true);
      }, 3000);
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
  worker.postMessage({ job: ++job, code: open.text.value });
}
function say(text, wrong = false, out = []) {
  status.textContent = text;
  status.classList.toggle("wrong", wrong);
  if (wrong) open.text.setAttribute("aria-invalid", "true"); else open.text.removeAttribute("aria-invalid");
  $("#lab-out").textContent = out.join("\n");
}

const narrow = matchMedia("(max-width: 700px)");
const plural = (n, word) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "es"}`;
const time = (ms) => (ms < 0.1 ? "under 0.1 ms" : `${ms.toFixed(ms < 10 ? 1 : 0)} ms`);
/** Points along the curve of an edge whose two bends pull it, from the middle of one box to the middle of the other. */
function bend(e, nodes) {
  if (e.bends.length !== 2 || e.sourcePoint) return;
  const middle = (id) => { const n = nodes.get(id); return [n.x + n.width / 2, n.y + n.height / 2]; };
  const p = [middle(e.source), ...e.bends, middle(e.target)];
  e.bends = Array.from({ length: 23 }, (_, i) => {
    const t = (i + 1) / 24;
    const u = 1 - t;
    return [0, 1].map((k) => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k]);
  });
}
function show(frame, before) {
  if (frame.style === "SPLINES") { const nodes = new Map(frame.nodes.map((n) => [n.id, n])); for (const e of frame.edges) bend(e, nodes); }
  if (frame.style === "ORTHOGONAL") ends(frame);
  if (clean) { stage.next = null; clean = false; }
  const old = before && new Set(before.nodes.map((n) => n.id));
  draw(stage, frame, { down: frame.down, fresh: new Set(old ? frame.nodes.filter((n) => !old.has(n.id)).map((n) => n.id) : []) });
  for (const n of frame.nodes) if (n.name) { const tag = stage.tags.get(n.id); if (tag) tag.textContent = n.name; }
}
/** Shows the layouts one after the other, as they would arrive. */
function play({ frames, said, error }) {
  clearTimeout(timer);
  $("#again").hidden = frames.length < 2;
  if (error) { say(error, true, said); return; }
  if (!frames.length) { say("nothing was laid out. call one of the layout functions.", true, said); return; }
  const last = frames.length - 1;
  const pause = Math.max(140, Math.min(900, 9000 / frames.length));
  const step = (i) => {
    const f = frames[i];
    show(f, i ? frames[i - 1] : null);
    const what = `${plural(f.nodes.length, "box")}, laid out in ${time(f.ms)}`;
    say(last ? `step ${i + 1} of ${last + 1}. ${what}` : what, false, i === last ? said : []);
    if (i < last) timer = setTimeout(step, pause, i + 1);
  };
  // Without motion, only the finished graph.
  if (calm.matches && last) { show(frames[last]); say(`${last + 1} steps. ${plural(frames[last].nodes.length, "box")}, the last one laid out in ${time(frames[last].ms)}`, false, said); } else step(0);
}

const pairs = (key) => JSON.parse(key.dataset.swap);
const swap = (code, key) => pairs(key).reduce((text, [a, b]) => text.replace(a, () => b), code);
const back = (code, key) => pairs(key).reduce((text, [a, b]) => text.replace(b, () => a), code);
/** Turns a change on or off: in the first code, or in yours once you have typed something. */
function toggle(r, key) {
  const on = !r.on.has(key);
  if (on) {
    // Two changes to the same place cannot both be on.
    for (const other of r.on) if (pairs(other).some(([a]) => pairs(key).some(([c]) => a === c))) { r.on.delete(other); if (r.typed) edit(r, back(r.text.value, other)); }
    // And one that changed the text this one looks for has to go first.
    if (!r.typed && ![...r.on, key].reduce((code, k) => (k === key && !pairs(k).every(([a]) => code?.includes(a)) ? null : code && swap(code, k)), r.first)) r.on.clear();
    r.on.add(key);
  } else r.on.delete(key);
  edit(r, r.typed ? (on ? swap : back)(r.text.value, key) : [...r.on].reduce(swap, r.first));
}
function edit(r, code) {
  r.text.value = code;
  r.paper.innerHTML = `${paint(code, r.first)}\n`;
  for (const key of r.el.querySelectorAll("[data-swap]")) {
    const on = r.on.has(key);
    key.setAttribute("aria-pressed", String(on));
    // After typing, the place that a key changes may be gone.
    const free = [...r.on].every((other) => pairs(other).every(([a]) => pairs(key).every(([c]) => a !== c)));
    key.disabled = r.typed && (on || free) && !pairs(key).every(([a, b]) => (on ? b && code.includes(b) : code.includes(a)));
  }
  r.el.querySelector(".undo").disabled = code === r.first;
}
/** Turns the code of an example into a field that you can type in. The copy behind it gives the colours and the height. */
function wake(r) {
  const pre = r.el.querySelector(".js-code pre");
  r.paper = pre.querySelector("code");
  r.text = Object.assign(document.createElement("textarea"), { value: r.first, spellcheck: false, autocapitalize: "off", autocomplete: "off" });
  r.text.setAttribute("aria-label", `code of ${r.el.querySelector("h2").textContent}`);
  r.text.setAttribute("aria-describedby", "lab-status");
  pre.removeAttribute("tabindex");
  pre.removeAttribute("role");
  pre.removeAttribute("aria-labelledby");
  r.paper.setAttribute("aria-hidden", "true");
  pre.append(r.text);
  pre.classList.add("live");
  r.on = new Set();
  let wait = 0;
  r.text.addEventListener("input", () => { r.typed = true; edit(r, r.text.value); clearTimeout(wait); wait = setTimeout(() => { if (open === r) run(); }, 300); });
  r.el.addEventListener("click", ({ target }) => {
    const key = target.closest("[data-swap], .undo");
    if (!key) return;
    if (key.matches(".undo")) { r.on.clear(); r.typed = false; edit(r, r.first); } else toggle(r, key);
    run();
  });
  // Long graphs go down on a phone, and wide trees go right.
  const down = narrow.matches && [...r.el.querySelectorAll("[data-swap]")].find((k) => /^go (down|right)$/.test(k.textContent));
  if (down) r.on.add(down);
  edit(r, [...r.on].reduce(swap, r.first));
}

function choose(id, scroll = false) {
  const r = recipes.get(id);
  if (!r) return;
  if (open !== r) {
    open = r;
    for (const [name, { el }] of recipes) el.classList.toggle("on", name === id);
    for (const a of document.querySelectorAll("#recipes a")) { if (a.hash === `#${id}`) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }
    r.el.querySelector(".about").after(lab);
    if (!r.text) wake(r);
    clean = true;
    run();
  }
  if (scroll) r.el.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "start" });
}

// One language for all examples.
function speak(lang) {
  document.documentElement.dataset.lang = lang;
  for (const input of document.querySelectorAll(".tabs input")) input.checked = input.value === lang;
}
document.addEventListener("change", ({ target }) => { if (target.matches(".recipe .tabs input")) speak(target.value); });

// Copying: the message is shown next to the button and read out.
const timers = new WeakMap();
async function copy(button, get) {
  const tip = button.nextElementSibling;
  clearTimeout(timers.get(button));
  let text = "copied";
  try { await navigator.clipboard.writeText(await get()); } catch { text = "could not copy"; }
  tip.textContent = text;
  timers.set(button, setTimeout(() => { tip.textContent = ""; }, 2000));
}
document.addEventListener("click", ({ target }) => {
  const button = target.closest(".copy");
  if (button) copy(button, () => { const box = document.getElementById(button.dataset.from); return box.querySelector("textarea")?.value ?? box.textContent; });
});
$("#for-agent").addEventListener("click", (e) => copy(e.currentTarget, async () => {
  const r = await fetch("guide.md");
  if (!r.ok) throw new Error(r.statusText);
  return r.text();
}));

try {
  stage = new Stage($("#lab-stage"));
  start();
  $("#again").addEventListener("click", run);
  $("#recipes").addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.pushState(null, "", a.hash);
    choose(a.hash.slice(1), narrow.matches);
  });
  const here = () => { const id = decodeURIComponent(location.hash.slice(1)); choose(recipes.has(id) ? id : id && open ? open.el.id : "first", recipes.has(id)); };
  addEventListener("popstate", here);
  lab.hidden = false;
  speak("js");
  here();
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  document.documentElement.classList.remove("js"); // all examples, as plain text
  $("#problem").textContent = "the graphs on this page could not start. they need WebGL 2 and WebAssembly, which this browser or device does not offer. the code below still works in your project.";
  $("#problem").hidden = false;
}
drip();
