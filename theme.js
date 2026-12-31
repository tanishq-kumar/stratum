// Light, dark or blood. The choice is kept in this browser. Each page sets it before it is drawn, in its head.
const NEXT = { light: "dark", dark: "blood", blood: "rock", rock: "ice", ice: "loom", loom: "light" };
const root = document.documentElement;
const button = document.querySelector("#theme");
const now = () => root.dataset.theme ?? "dark";
const label = () => {
  button.title = button.ariaLabel = `switch to the ${NEXT[now()]} theme`;
  document.querySelector("[name=theme-color]").content = getComputedStyle(root).getPropertyValue("--ground");
};
button.addEventListener("click", () => {
  root.dataset.theme = NEXT[now()];
  try { localStorage.setItem("theme", root.dataset.theme); } catch { /* it still works for this visit */ }
  label();
  dispatchEvent(new Event("theme"));
});
label();
