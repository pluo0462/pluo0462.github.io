let starMapSequence = 0;

// 用屏幕上的星体直径决定细节，只为当前视口分批创建昂贵的滤镜。
function scheduleStarDetail(map, cores, handles, endpoints) {
  let frame, disposed = false, visible = new Set(), pending = [];

  function refine() {
    const start = performance.now();
    for (let count = 0; count < 8 && pending.length; count++) {
      AtlasStarArt.updateDetail(pending.pop().handle, 2);
      if (performance.now() - start >= 4) break;
    }
    if (pending.length) frame = requestAnimationFrame(refine);
  }

  function refresh() {
    const matrix = map.getScreenCTM();
    if (!matrix || !matrix.a || !matrix.d) return;
    if (!visible.size && !AtlasStarArt.getDetailLevel(2 * AtlasStarArt.maxMapRadius * matrix.a)) return;
    const rect = map.getBoundingClientRect();
    const cx = (rect.left + rect.width / 2 - matrix.e) / matrix.a;
    const cy = (rect.top + rect.height / 2 - matrix.f) / matrix.d;
    const dx = rect.width * 0.6 / matrix.a;
    const dy = rect.height * 0.6 / matrix.d;
    const next = new Set();
    for (const star of cores.points(cx - dx, cy - dy, cx + dx, cy + dy)) {
      const handle = handles.get(star.id);
      const level = AtlasStarArt.getDetailLevel(2 * handle.radius * matrix.a, handle.level);
      if (!level) continue;
      next.add(handle);
      visible.delete(handle);
      if (level === 2 && handle.level !== 2) {
        if (!handle.level) AtlasStarArt.updateDetail(handle, 1);
        const priority = handle.node.classList.contains("selected") ? 0 : endpoints.includes(star.id) ? 1
          : handle.node.classList.contains("search-match") ? 2 : 3;
        const distance = (star.position.x - cx) ** 2 + (star.position.y - cy) ** 2;
        pending.push({ handle, priority, distance });
      } else {
        AtlasStarArt.updateDetail(handle, level);
      }
    }
    for (const handle of visible) AtlasStarArt.updateDetail(handle, 0);
    visible = next;
    pending.sort((a, b) => b.priority - a.priority || b.distance - a.distance);
    refine();
  }

  function viewChanged() {
    if (disposed) return;
    cancelAnimationFrame(frame);
    pending = [];
    frame = requestAnimationFrame(refresh);
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(frame);
    pending = [];
  }
  return { viewChanged, dispose };
}

function createStarMap(world, { stars, edges, width, height, byId }, systemHref) {
  const prefix = "map" + (++starMapSequence) + "-";
  let detail;
  const coreIndex = new UniformGrid();
  const labelMetrics = new Map();
  for (const star of stars) {
    coreIndex.insert(star, star.position.x, star.position.y, star.position.x, star.position.y);
  }

  function svg(tag, attrs, parent = world) {
    return addSvg(parent, tag, attrs);
  }
  function drawStarBackground() {
    // 先绘制装饰背景星点，再叠加航线与可点选的星系。
    const noise = (n) => {
      const v = Math.sin(n * 127.1) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let i = 0; i < 540; i++) {
      svg("circle", {
        cx: noise(i + 1) * (width + 80) - 40,
        cy: noise(i + 847) * (height + 80) - 40,
        r: 0.4 + noise(i + 19) * 0.7,
        fill: "#a6c7d1",
        opacity: 0.2 + noise(i + 57) * 0.45,
      });
    }
  }

  // 在同一组内绘制星系素材和点击区域，让指针与键盘共用一个目标。
  function drawStarMarker(star, chosen, isOrigin, shared) {
    const profile = AtlasStarArt.getProfile(star.system);
    const radius = AtlasStarArt.getMapRadius(profile, chosen);
    const g = svg(systemHref ? "a" : "g", {
      class: "node",
      transform: "translate(" + star.position.x + " " + star.position.y + ")",
      ...(systemHref ? { href: systemHref(star.id) } : { role: "button", tabindex: 0 }),
      "aria-label": star.system.name,
      "data-id": star.id,
    });
    svg("title", {}, g).textContent = star.system.name;
    svg("circle", { class: "star-hit", r: 15, fill: "transparent" }, g);
    const handle = AtlasStarArt.render(g, profile, {
      radius, level: 0, key: prefix + star.id + "-", shared,
    });
    svg("circle", { class: "core", r: radius + 0.7, fill: "none" }, g);
    if (chosen)
      svg("circle", { r: 8, fill: "none", stroke: "#a6ffe0", "stroke-width": 1.5 }, g);
    if (isOrigin)
      svg("circle", { r: 12, fill: "none", stroke: "#f2c78c", "stroke-width": 2 }, g);
    svg("circle", { class: "search-ring", r: 16, fill: "none" }, g);
    handle.node = g;
    return handle;
  }

  return function render({
    active = new Set(), distances = new Map(), path = [], endpoints = [], origin = null,
    onRoute, drawing, options = {},
  } = {}) {
    detail?.dispose();
    world.replaceChildren();
    const shared = { prefix, defs: svg("defs", {}), types: new Set() };
    const handles = new Map();
    if (options.background !== false) drawStarBackground();
    const grid = svg("g", { "pointer-events": "none" });
    const areas = svg("g", {});
    function line(a, b, color, width) {
      return svg("line", {
        x1: byId.get(a).position.x,
        y1: byId.get(a).position.y,
        x2: byId.get(b).position.x,
        y2: byId.get(b).position.y,
        stroke: color,
        "stroke-width": width,
      });
    }
    const routes = [];
    for (const { a, b } of options.routes === false ? [] : edges) {
      const base = line(a, b, "#465e68", 1);
      if (onRoute) routes.push({ a, b, base });
    }
    for (const { a, b, base } of routes) {
      const hit = base.cloneNode();
      base.setAttribute("class", "route-base");
      hit.setAttribute("class", "route-hit");
      hit.setAttribute("data-a", a);
      hit.setAttribute("data-b", b);
      world.append(hit);
      onRoute({ a, b, base, hit });
    }
    path.slice(1).forEach((id, i) => line(path[i], id, "#99efd4", 3));
    for (const star of stars) {
      handles.set(star.id, drawStarMarker(star, active.has(star.id), star.id === origin, shared));
    }
    detail = options.static ? { viewChanged() {}, dispose() {} } : scheduleStarDetail(world.ownerSVGElement, coreIndex, handles, endpoints);
    const radiusOf = star => handles.get(star.id).radius;
    const labelLayer = svg("g", { class: "labels" });

    const art = drawing && createDrawingRenderer(areas, world, drawing, byId, options);
    function layoutLabels(query = "", showMinorLabels = false) {
      detail.viewChanged();
      const occupied = new UniformGrid();
      art?.reserve(occupied);
      const entries = [];
      labelLayer.replaceChildren();

      for (const star of stars) {
        const chosen = active.has(star.id);
        const match = query instanceof Set ? query.has(star.id) :
          Boolean(query && star.system.name.toLowerCase().includes(query));
        const endpoint = endpoints.includes(star.id);
        if (!showMinorLabels && !endpoint && !match && !chosen && star.id % 6 !== 0)
          continue;
        const size = chosen ? 15 : 12;
        const label = svg(
          "text",
          {
            "data-label-id": star.id,
            class: match ? "search-match" : "",
            fill: chosen ? "#b1ffe6" : "#adc1cb",
            "font-size": size,
            "paint-order": "stroke",
            stroke: "#0e191e",
            "stroke-width": 3,
            "pointer-events": "none",
          },
          labelLayer,
        );
        label.textContent =
          distances.has(star.id)
            ? star.system.name + "·" + distances.get(star.id)
            : star.system.name;
        entries.push({
          star,
          label,
          key: [size, match, label.textContent].join("|"),
          priority: endpoint ? 0 : match ? 1 : chosen ? 2 : 3,
        });
      }

      // 集中测量新文本，再统一写入位置，避免逐个标签交替读写布局。
      for (const { key, label } of entries) {
        if (!labelMetrics.has(key)) labelMetrics.set(key, label.getBBox());
      }
      // 先为端点和搜索结果占位，避免普通标签挤掉用户正在查找的星系。
      entries.sort((a, b) => a.priority - b.priority);
      for (const { star, label, key } of entries) {
        const position = placeLabel(
          star,
          labelMetrics.get(key),
          coreIndex,
          occupied,
          radiusOf,
        );
        if (position) {
          label.setAttribute("x", position.x);
          label.setAttribute("y", position.y);
        } else {
          label.remove();
        }
      }
    }
    return Object.assign(layoutLabels, detail, { art, grid });
  };
}
