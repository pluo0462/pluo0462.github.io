function createMapViewport(map, onZoom, options = {}) {
  let width, height, cx, cy, scale, gesture;
  let suppressClick = false;

  function view() {
    const w = width / scale;
    const h = height / scale;
    map.setAttribute("viewBox", [cx - w / 2, cy - h / 2, w, h].join(" "));
  }
  function fit() {
    if (gesture?.drag) return;
    scale = 1;
    cx = width / 2;
    cy = height / 2;
    view();
    onZoom(scale);
  }
  function zoom(factor, anchor = { x: cx, y: cy }) {
    if (gesture?.drag) return;
    const next = Math.min(8 * Math.max(1, width / 960, height / 610), Math.max(0.65, scale * factor));
    cx = anchor.x + (cx - anchor.x) * scale / next;
    cy = anchor.y + (cy - anchor.y) * scale / next;
    scale = next;
    view();
    onZoom(scale);
  }
  function point(e) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse());
  }
  document.getElementById("plus").onclick = () => zoom(1.4);
  document.getElementById("minus").onclick = () => zoom(1 / 1.4);
  document.getElementById("fit").onclick = fit;
  map.onwheel = (e) => {
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, point(e));
  };
  map.ondragstart = (e) => e.preventDefault();
  map.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    suppressClick = false;
    gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, anchor: point(e) };
    gesture.drag = options.beginDrag?.(e, gesture.anchor);
    (e.target.closest(".node, .route-hit") ?? map).setPointerCapture(e.pointerId);
  };
  map.onpointermove = (e) => {
    if (gesture?.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 4) suppressClick = true;
    if (suppressClick) {
      const p = point(e);
      if (gesture.drag) return gesture.drag.move(p);
      cx += gesture.anchor.x - p.x;
      cy += gesture.anchor.y - p.y;
      view();
    }
  };
  function cancel() {
    const drag = gesture?.drag;
    gesture = null;
    suppressClick = true;
    drag?.cancel();
  }
  map.onlostpointercapture = map.onpointercancel = (e) => {
    if (gesture?.id === e.pointerId) cancel();
  };
  map.onpointerup = (e) => {
    if (gesture?.id !== e.pointerId) return;
    const { drag } = gesture;
    gesture = null;
    if (drag && suppressClick) drag.end(point(e));
  };
  map.addEventListener("click", (e) => {
    if (suppressClick && e.detail > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  function setBounds(galaxy) {
    width = galaxy.width;
    height = galaxy.height;
    fit();
  }
  // 保留旧页面直接调用 setBounds 的方式。
  return Object.assign(setBounds, {
    point, fit, cancel,
    getScale: () => scale,
    center({ x, y }) {
      if (gesture?.drag) return;
      cx = x;
      cy = y;
      view();
    },
  });
}
