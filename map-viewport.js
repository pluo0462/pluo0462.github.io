function createMapViewport(map, onZoom) {
  let width, height, cx, cy, scale, gesture;
  let suppressClick = false;

  function view() {
    const w = width / scale;
    const h = height / scale;
    map.setAttribute("viewBox", [cx - w / 2, cy - h / 2, w, h].join(" "));
  }
  function fit() {
    scale = 1;
    cx = width / 2;
    cy = height / 2;
    view();
    onZoom(scale);
  }
  function zoom(factor, anchor = { x: cx, y: cy }) {
    const next = Math.min(8 * width / 960, Math.max(0.65, scale * factor));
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
    (e.target.closest(".node") ?? map).setPointerCapture(e.pointerId);
  };
  map.onpointermove = (e) => {
    if (gesture?.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 4) suppressClick = true;
    if (suppressClick) {
      const p = point(e);
      cx += gesture.anchor.x - p.x;
      cy += gesture.anchor.y - p.y;
      view();
    }
  };
  map.onlostpointercapture = map.onpointercancel = map.onpointerup = (e) => {
    if (gesture?.id === e.pointerId) gesture = null;
  };
  map.addEventListener("click", (e) => {
    if (suppressClick && e.detail > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  return function setBounds(galaxy) {
    width = galaxy.width;
    height = galaxy.height;
    fit();
  };
}
