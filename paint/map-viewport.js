function createMapViewport(map, onZoom, options = {}) {
  let width, height, cx, cy, scale, gesture;
  let suppressClick = false;

  function view() {
    const w = width / scale;
    const h = height / scale;
    map.setAttribute("viewBox", [cx - w / 2, cy - h / 2, w, h].join(" "));
    options.onViewChange?.();
  }
  if (options.onViewChange) {
    const observer = new ResizeObserver(options.onViewChange);
    observer.observe(map);
    options.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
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
    // 窄屏也能把最小恒星放大到精细级，初始视野与桌面缩放范围保持不变。
    const usualLimit = 8 * Math.max(1, width / 960, height / 610);
    const detailLimit = 6.5 * Math.max(width / Math.max(1, map.clientWidth), height / Math.max(1, map.clientHeight));
    const next = Math.min(Math.max(usualLimit, detailLimit), Math.max(0.65, scale * factor));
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
    (e.target.closest(".node, .route-hit, [data-art], [data-vertex], [data-mid]") ?? map).setPointerCapture(e.pointerId);
  };
  map.onpointermove = (e) => {
    if (gesture?.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 4) suppressClick = true;
    if (suppressClick) {
      const p = point(e);
      if (gesture.drag) {
        if (gesture.drag.capture && !map.hasPointerCapture(e.pointerId)) map.setPointerCapture(e.pointerId);
        return gesture.drag.move(p, e);
      }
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
    if (e.type === "lostpointercapture" && e.target !== map && map.hasPointerCapture(e.pointerId)) return;
    if (gesture?.id === e.pointerId) cancel();
  };
  map.onpointerup = (e) => {
    if (gesture?.id !== e.pointerId) return;
    const { drag } = gesture;
    gesture = null;
    if (drag && suppressClick) drag.end(point(e), e);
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
    focus(points) {
      if (!points.length || gesture?.drag) return;
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const { x, y } of points) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      cx = left + (right - left) / 2;
      cy = top + (bottom - top) / 2;
      const target = points.length === 1 ? Math.max(scale, 1.8, width / 720, height / 480) :
        Math.min(width / (right - left + 70), height / (bottom - top + 70));
      zoom(target / scale);
    },
    center({ x, y }) {
      if (gesture?.drag) return;
      cx = x;
      cy = y;
      view();
    },
  });
}
