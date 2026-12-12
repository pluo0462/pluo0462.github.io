function createStarMap(world, { stars, edges, width, height, byId }, systemHref) {
  const coreIndex = new UniformGrid();
  const labelMetrics = new Map();
  for (const star of stars) {
    coreIndex.insert(star, star.position.x, star.position.y, star.position.x, star.position.y);
  }

  function svg(tag, attrs, parent = world) {
    const item = document.createElementNS(world.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs))
      item.setAttribute(key, value);
    parent.append(item);
    return item;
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
  function drawStarMarker(star, chosen, isOrigin) {
    const color = chosen ? "#a6ffe0" : star.system.primaryStar.hot ? "#f2c78c" : "#c6e1ed";
    const g = svg(systemHref ? "a" : "g", {
      class: "node",
      transform: "translate(" + star.position.x + " " + star.position.y + ")",
      ...(systemHref ? { href: systemHref(star.id) } : { role: "button", tabindex: 0 }),
      "aria-label": star.system.name,
      "data-id": star.id,
    });
    svg("title", {}, g).textContent = star.system.name;
    svg("circle", { class: "search-ring", r: 16, fill: "none" }, g);
    svg("circle", { r: 15, fill: "transparent" }, g);
    if (isOrigin)
      svg(
        "circle",
        { r: 12, fill: "none", stroke: "#f2c78c", "stroke-width": 2 },
        g,
      );
    svg("circle", { r: chosen ? 10 : 7, fill: color, opacity: 0.12 }, g);
    svg("circle", { class: "core", r: chosen ? 4.5 : 3, fill: color }, g);
    if (star.id % 6 === 0 || chosen)
      svg(
        "path",
        { d: "M-9 0L-2 -1L0 -9L1 -2L9 0L2 1L0 9L-1 2Z", fill: color },
        g,
      );
  }

  return function render({
    active = new Set(), distances = new Map(), path = [], endpoints = [], origin = null,
    onRoute,
  } = {}) {
    world.replaceChildren();
    drawStarBackground();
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
    for (const { a, b } of edges) {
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
      drawStarMarker(star, active.has(star.id), star.id === origin);
    }
    const labelLayer = svg("g", { class: "labels" });

    function layoutLabels(query = "", showMinorLabels = false) {
      const occupied = new UniformGrid();
      const entries = [];
      labelLayer.replaceChildren();

      for (const star of stars) {
        const chosen = active.has(star.id);
        const match = Boolean(query && star.system.name.toLowerCase().includes(query));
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
          active,
        );
        if (position) {
          label.setAttribute("x", position.x);
          label.setAttribute("y", position.y);
        } else {
          label.remove();
        }
      }
    }
    return layoutLabels;
  };
}
