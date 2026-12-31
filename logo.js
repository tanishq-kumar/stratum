// The logo starts still. Its drips are a big file, so they load once the graphs are on the page.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export async function drip() {
  // The light theme has its own still logo.
  if (calm.matches) return;
  if (!["dark", "blood", undefined].includes(document.documentElement.dataset.theme)) { addEventListener("theme", drip, { once: true }); return; }
  const moving = new Image();
  moving.src = new URL("logo.webp", import.meta.url).href;
  try { await moving.decode(); } catch { return; }
  document.querySelector(".brand .drip").src = moving.src;
}
