/** Zoom and drag with a mouse, a finger, or the keyboard. `ontap` gets the place of a click that did not drag. `grab` can take a press for itself. */
export function explore(stage, { ontap, grab, still } = {}) {
  const { root } = stage;
  const $ = (s) => root.querySelector(s);
  const points = new Map();
  let moved = 0;
  let active = false; // the wheel scrolls the page until the graph has been used
  const at = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".tools, .here")) { active = true; return; }
    active = true;
    if (!points.size && grab?.(e, ...at(e))) return;
    moved = points.size ? Infinity : 0;
    root.setPointerCapture(e.pointerId);
    points.set(e.pointerId, at(e));
    root.classList.add("dragging");
  });
  root.addEventListener("pointermove", (e) => {
    const old = points.get(e.pointerId);
    if (!old) return;
    const now = at(e);
    moved += Math.hypot(now[0] - old[0], now[1] - old[1]);
    const other = [...points].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const far = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
      stage.zoom(far(now) / far(old), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
    } else stage.pan(now[0] - old[0], now[1] - old[1]);
    points.set(e.pointerId, now);
  });
  for (const type of ["pointerup", "pointercancel"]) {
    root.addEventListener(type, (e) => {
      if (points.delete(e.pointerId) && type === "pointerup" && moved < 6) ontap?.(...at(e));
      if (!points.size) root.classList.remove("dragging");
    });
  }
  root.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !points.size) active = false; });
  root.addEventListener("wheel", (e) => {
    const out = e.deltaY > 0;
    if (!(active || e.ctrlKey || e.metaKey) || (out && stage.view.z === 1 && !e.ctrlKey)) return;
    e.preventDefault();
    const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    stage.zoom(Math.exp(-Math.min(Math.max(step, -120), 120) * (e.ctrlKey ? 0.01 : 0.0025)), ...at(e));
  }, { passive: false });
  root.addEventListener("dblclick", (e) => { if (!e.target.closest(".tools, .box, .menu, .here, .rename") && !still?.(...at(e))) stage.zoom(2.5, ...at(e)); });
  root.addEventListener("keydown", (e) => {
    const move = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key];
    if ((e.target !== root && !e.target.matches(".box")) || e.defaultPrevented || e.ctrlKey || e.metaKey) return;
    if (move && stage.view.z > 1) stage.pan(...move);
    else if (e.key === "+" || e.key === "=") stage.zoom(1.5);
    else if (e.key === "-") stage.zoom(1 / 1.5);
    else if (e.key === "0") stage.look(1, 0, 0);
    else return;
    e.preventDefault();
  });
  $("#zoom-in").addEventListener("click", () => { stage.zoom(1.8); stage.land(); });
  $("#zoom-out").addEventListener("click", () => stage.zoom(1 / 1.8));
  $("#fit").addEventListener("click", () => { stage.look(1, 0, 0); root.focus({ preventScroll: true }); });
  const seen = stage.onview;
  stage.onview = (view) => {
    $("#fit").disabled = view.z === 1;
    $("#level").textContent = `${Math.max(1, Math.round(stage.fit * view.z * 100))}%`;
    root.classList.toggle("zoomed", view.z > 1);
    seen?.(view);
  };
}
