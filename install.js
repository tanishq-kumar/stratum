/** On a phone the chapters of the guide are folded away. */
export function fold() {
  const narrow = matchMedia("(max-width: 700px)");
  const set = () => { document.querySelector(".chapters").open = !narrow.matches; };
  set();
  narrow.addEventListener("change", set);
  // The menu can be longer than the window. Show the page you are on.
  const menu = document.querySelector(".chapters");
  const here = menu.querySelector("[aria-current]");
  if (here && !narrow.matches) menu.scrollTop = here.offsetTop - menu.clientHeight / 2;
}

/** The install line: tabs pick the command, and a click copies it. */
export function install() {
  const line = document.querySelector("#install");
  const inputs = document.querySelectorAll("[name=install]");
  const pick = () => { line.firstElementChild.textContent = [...inputs].find((i) => i.checked).value; };
  for (const input of inputs) input.addEventListener("change", pick);
  line.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(line.firstElementChild.textContent); } catch { return; }
    line.lastElementChild.textContent = "copied";
    setTimeout(() => { line.lastElementChild.textContent = "copy"; }, 1400);
  });
  pick();
}
