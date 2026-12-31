// The look of the page. The choice is kept in this browser. Each page sets it before it is drawn, in its head.
const THEMES = ["light", "dark", "blood", "rock", "ice", "loom", "circuit"];
const root = document.documentElement;
const button = document.querySelector("#theme");
const now = () => root.dataset.theme ?? "dark";

const menu = document.createElement("fieldset");
menu.id = "themes";
menu.innerHTML = `<legend class="unseen">theme</legend>${THEMES.map((name) => `<label><input type="radio" name="theme" value="${name}"><i class="${name}"></i>${name}</label>`).join("")}`;

const label = () => {
  button.title = button.ariaLabel = `theme: ${now()}`;
  button.firstElementChild.className = `icon ${now()}`;
  menu.querySelector(`[value=${now()}]`).checked = true;
  document.querySelector("[name=theme-color]").content = getComputedStyle(root).getPropertyValue("--ground").trim();
};
const wear = (name) => {
  root.dataset.theme = name;
  try { localStorage.setItem("theme", name); } catch { /* it still works for this visit */ }
  label();
  dispatchEvent(new Event("theme"));
};

if ("popover" in HTMLElement.prototype) {
  menu.popover = "auto";
  button.after(menu);
  button.popoverTargetElement = menu;
  // It stays open, so that people can look at a few.
  menu.addEventListener("change", (e) => wear(e.target.value));
  // From the keyboard, the arrow keys work right away.
  let typed = false;
  button.addEventListener("click", (e) => { typed = e.detail === 0; });
  menu.addEventListener("toggle", (e) => { if (typed && e.newState === "open") menu.querySelector(":checked").focus(); });
} else button.addEventListener("click", () => wear(THEMES[(THEMES.indexOf(now()) + 1) % THEMES.length]));
label();
