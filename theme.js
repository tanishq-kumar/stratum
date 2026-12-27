// Dark or light. The choice is kept in this browser. Each page sets it before it is drawn, in its head.
const root = document.documentElement;
const button = document.querySelector("#theme");
const label = () => {
  const to = root.dataset.theme === "light" ? "dark" : "light";
  button.title = button.ariaLabel = `switch to the ${to} theme`;
  document.querySelector("[name=theme-color]").content = to === "dark" ? "#f7f5f0" : "#0a0a0a";
};
button.addEventListener("click", () => {
  root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
  try { localStorage.setItem("theme", root.dataset.theme); } catch { /* it still works for this visit */ }
  label();
  dispatchEvent(new Event("theme"));
});
label();
