// The page of the playground: every setting, and the graph as code.
import { code } from "./graph-code.js";
import { drip } from "./logo.js";
import { initStratum } from "./packages/js/src/index.mjs";
import { playground } from "./playground.js";

const $ = (s) => document.querySelector(s);
const narrow = matchMedia("(max-width: 700px)");
const langs = [...document.querySelectorAll("[name=lang]")];
let play = null;

function show() {
  if (!play) return;
  const asked = play.asked();
  const lang = langs.find((l) => l.checked).value;
  $("#made code").textContent = asked ? code(lang, asked)
    : asked === null ? "boxes that were placed by hand have no code. press auto layout to get it." : "10,000 nodes are too many to show as code.";
  $("#copy").disabled = !asked;
  $("#copy-link").disabled = asked === undefined;
}
async function copy(button, text) {
  const note = button.lastElementChild;
  const name = note.dataset.name ??= note.textContent;
  try { await navigator.clipboard.writeText(text); note.textContent = "copied"; } catch { note.textContent = "could not copy"; }
  setTimeout(() => { note.textContent = name; }, 1600);
}

try { const known = localStorage.getItem("lang"); for (const l of langs) if (l.value === known) l.checked = true; } catch {}
for (const l of langs) l.addEventListener("change", () => { show(); try { localStorage.setItem("lang", l.value); } catch {} });
$("#copy").addEventListener("click", (e) => copy(e.currentTarget, $("#made code").textContent));
$("#copy-link").addEventListener("click", (e) => copy(e.currentTarget, new URL(play.pack(), location.href).href));

drip();
try {
  await initStratum({ variant: "fast" });
  play = playground(narrow, { layering: "network_simplex", nodePlacement: "brandes_koepf" }, show);
  show();
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#problem").textContent = "this page could not start. it needs WebGL 2 and WebAssembly, which this browser or device does not offer.";
  $("#problem").hidden = false;
}
