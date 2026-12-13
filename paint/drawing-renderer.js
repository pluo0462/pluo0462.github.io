function createDrawingRenderer(areas, world, initial, byId, options) {
  const borders = addSvg(world, "g"), captions = addSvg(world, "g");
  const items = new Map(), bindings = new Map();
  function update(o, position) {
    const { text, polygon, hit } = items.get(o.id);
    const s = o.style;
    if (o.anchor) {
      const p = Drawing.point(o.anchor, { byId }, position);
      text.setAttribute("transform", "translate(" + p.x + " " + p.y + ") rotate(" + s.rotation + ")");
      if (position) return;
      for (const [key, value] of Object.entries({
        fill: s.color, stroke: s.stroke, "stroke-width": s.strokeWidth, "font-size": s.fontSize,
        "text-anchor": s.align, "font-weight": s.bold ? 700 : 400, opacity: s.opacity,
      })) text.setAttribute(key, value);
      text.replaceChildren();
      o.text.split("\n").forEach((line, i) => {
        addSvg(text, "tspan", { x: 0, y: i * 1.3 * s.fontSize }).textContent = line || " ";
      });
    } else {
      const points = o.vertices.map(p => p.x + "," + p.y).join(" ");
      polygon.setAttribute("points", points);
      hit?.setAttribute("points", points);
      polygon.setAttribute("fill", s.fill);
      polygon.setAttribute("fill-opacity", s.fillOpacity);
      polygon.setAttribute("stroke", s.strokeStyle === "none" ? "none" : s.stroke);
      polygon.setAttribute("stroke-width", s.strokeWidth);
      polygon.setAttribute("stroke-dasharray", ({ dashed: "7 5", dotted: "1 4" })[s.strokeStyle] ?? "none");
      text.textContent = o.label.visible ? o.name : "";
      if (!o.label.visible) return;
      const c = DrawingGeometry.center(o.vertices);
      text.setAttribute("fill", s.stroke);
      text.setAttribute("transform", "translate(" + (c.x + o.label.dx) + " " + (c.y + o.label.dy) + ")");
    }
  }
  let previous;
  function render(d) {
    // 保留未变动的 SVG 节点，拖动提交与样式更新只替换对象属性。
    if (previous && previous.layers === d.layers &&
        ["annotations", "regions"].every(k => d[k] === previous[k] ||
          (d[k].length === previous[k].length && d[k].every((o, i) => {
            const old = previous[k][i];
            return old.id === o.id && old.layerId === o.layerId && old.anchor?.starId === o.anchor?.starId;
          })))) {
      for (const k of ["annotations", "regions"]) d[k].forEach((o, i) => {
        const old = previous[k][i];
        if (old === o || !items.has(o.id)) return;
        update(o);
        if (o.anchor?.type === "star") {
          const list = bindings.get(o.anchor.starId);
          list[list.indexOf(old)] = o;
        }
      });
      previous = d;
      return;
    }
    previous = d;
    for (const group of [areas, borders, captions]) group.replaceChildren();
    items.clear();
    bindings.clear();
    const groups = new Map(d.layers.filter(l => l.visible).map(l => [l.id, []]));
    if (options.regions !== false) for (const o of d.regions) groups.get(o.layerId)?.push(o);
    if (options.annotations !== false) for (const o of d.annotations) groups.get(o.layerId)?.push(o);
    for (const group of groups.values()) for (const o of group) {
      const attrs = options.interactive ? { "data-art": o.id } : { "pointer-events": "none" };
      const text = addSvg(captions, "text", { ...attrs, "paint-order": "stroke", "text-anchor": "middle",
        "font-size": 16, stroke: "#080f16", "stroke-width": 3, "stroke-linejoin": "round", "xml:space": "preserve" });
      const entry = { text };
      if (!o.anchor) {
        entry.polygon = addSvg(areas, "polygon", { ...attrs, "stroke-linejoin": "round" });
        if (options.interactive) entry.hit = addSvg(borders, "polygon", {
          ...attrs, class: "border-hit", fill: "none", stroke: "transparent", "stroke-width": 10,
          "vector-effect": "non-scaling-stroke",
        });
      } else if (o.anchor.type === "star") {
        const id = o.anchor.starId;
        if (!bindings.has(id)) bindings.set(id, []);
        bindings.get(id).push(o);
      }
      items.set(o.id, entry);
      update(o);
    }
  }
  function reserve(index) {
    for (const { text } of items.values()) {
      if (!text.textContent || text.getAttribute("opacity") === "0") continue;
      const { x, y, width, height } = text.getBBox();
      const t = text.transform.baseVal.consolidate()?.matrix;
      if (!t) continue;
      const points = [x, x + width].flatMap(a => [y, y + height].map(b => new DOMPoint(a, b).matrixTransform(t)));
      const xs = points.map(p => p.x), ys = points.map(p => p.y);
      const l = Math.min(...xs) - 2, r = Math.max(...xs) + 2, top = Math.min(...ys) - 2, b = Math.max(...ys) + 2;
      if ([l, r, top, b].every(Number.isFinite)) index.insert({ l, r, t: top, b }, l, top, r, b);
    }
  }
  render(initial);
  return { render, reserve, items, update, follow(id, position) {
    for (const o of bindings.get(id) ?? []) update(o, position);
  } };
}
