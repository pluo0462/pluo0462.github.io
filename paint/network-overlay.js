AtlasEditor.createNetworkOverlay = function (editor) {
  const { state, overlay, signal } = editor;
  const { el } = AtlasEditor;
  const map = el("overviewMap"), layer = el("analysisLayer"), proposal = el("proposal");
  const colors = ["#8cc8ff", "#f2c78c", "#c7a3ff", "#77dfba", "#ff99bc", "#b4dd79"];
  const position = id => editor.galaxy.byId.get(id).position;
  const lengths = document.createElementNS(map.namespaceURI, "g");
  layer.before(lengths);
  lengths.setAttribute("pointer-events", "none");
  lengths.classList.add("lengths");
  let frame;
  function shape(parent, tag, attrs) {
    const item = document.createElementNS(map.namespaceURI, tag);
    for (const [name, value] of Object.entries(attrs)) item.setAttribute(name, value);
    parent.append(item);
    return item;
  }
  function path(parent, edges, stroke, dash = "") {
    if (!edges?.length) return;
    const d = edges.map(({ a, b }) => {
      const p = position(a), q = position(b);
      return "M" + p.x + " " + p.y + "L" + q.x + " " + q.y;
    }).join("");
    shape(parent, "path", { d, stroke, "stroke-dasharray": dash || "none" });
  }
  function ring(parent, id, stroke, r, dash = "none") {
    const { x, y } = position(id);
    shape(parent, "circle", { cx: x, cy: y, r, stroke, "stroke-dasharray": dash });
  }
  function groups(parent, regions) {
    regions.forEach(({ ids }, index) => {
      const color = colors[index % colors.length], edges = [];
      for (const id of ids) {
        ring(parent, id, color, 9);
        for (const b of editor.galaxy.neighbors[id])
          if (b > id && b !== state.preview?.removeStarId &&
              !state.preview?.cutKeys?.has(NetworkAnalysis.key(id, b))) edges.push({ a: id, b });
      }
      path(parent, edges, color);
    });
  }
  function line(from, to) {
    proposal.replaceChildren();
    for (const p of [from, to]) {
      if (p) shape(proposal, "circle", { cx: p.x, cy: p.y, r: 8, stroke: "#f2c78c" });
    }
    if (!to) return;
    shape(proposal, "line", { x1: from.x, y1: from.y, x2: to.x, y2: to.y, stroke: "#f2c78c", "stroke-dasharray": "6 4" });
    shape(proposal, "text", { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - 8 })
      .textContent = SpatialGeometry.distance(from, to).toFixed(2);
  }
  function paint() {
    layer.replaceChildren();
    proposal.replaceChildren();
    const { layers, focusedComponent: focused, preview: p, measurement: m } = state;
    const analysis = NetworkAnalysis.analyze(editor.galaxy);
    const region = analysis.components[focused];
    for (const [id, node] of overlay.nodes)
      node.classList.toggle("dim", Boolean(region && analysis.componentById.get(id) !== focused));
    for (const { base, a, b } of overlay.routes.values()) {
      base.classList.toggle("dim", Boolean(region && analysis.componentById.get(a) !== focused));
      base.classList.toggle("cut", Boolean(p?.cutKeys?.has(NetworkAnalysis.key(a, b))));
    }
    if (region) groups(layer, [region]);
    else if (layers.has("regions") && !p?.groups) groups(layer, analysis.components);
    if (layers.has("bridges")) path(layer, analysis.bridges.filter(e =>
      !p?.cutKeys?.has(NetworkAnalysis.key(e.a, e.b)) &&
      (!region || analysis.componentById.get(e.a) === focused)), "#f2c78c");
    if (layers.has("points")) for (const id of analysis.articulationPoints) {
      const { x, y } = position(id);
      shape(layer, "path", { d: "M" + x + " " + (y - 13) + "l13 13 -13 13 -13 -13z", stroke: "#f2c78c" });
    }
    if (layers.has("hubs")) for (const id of analysis.hubs) {
      ring(layer, id, "#8fc8ff", 10);
      ring(layer, id, "#8fc8ff", 13);
    }
    if (layers.has("isolated")) for (const id of analysis.isolatedStars) ring(layer, id, "#ef8c8c", 12, "4 3");
    if (layers.has("leaves")) for (const id of analysis.leafStars) ring(layer, id, "#b6a0e8", 8);
    const s = state.selection;
    if (s?.type === "route" && !p) path(layer, [s], "#99efd4");
    if (m) line(m.from, m.to);
    if (p) {
      if (p.groups) groups(proposal, p.groups);
      if (p.radius && p.originId != null) {
        const { x, y } = position(p.originId);
        shape(proposal, "circle", { cx: x, cy: y, r: p.radius, stroke: "#f2c78c", fill: "#f2c78c14" });
      }
      if (p.originId != null) ring(proposal, p.originId, "#f2c78c", 14);
      if (p.removeStarId != null) ring(proposal, p.removeStarId, "#ef8c8c", 16);
      if (p.path) path(proposal, p.path.slice(1).map((b, i) => ({ a: p.path[i], b })), "#99efd4");
      path(proposal, p.removeEdges, "#ef8c8c", "6 5");
      path(proposal, p.addEdges, "#99efd4", "6 4");
    }
    viewChanged();
  }

  function distances() {
    lengths.replaceChildren();
    if (!state.layers.has("lengths") || signal.aborted) return;
    const matrix = map.getScreenCTM(), bounds = map.getBoundingClientRect();
    if (!matrix) return;
    // 在屏幕坐标下为已显示的星名、星核和距离文字预留矩形。
    const occupied = new UniformGrid();
    function reserve(box) {
      const left = Math.max(bounds.left, box.left), top = Math.max(bounds.top, box.top);
      const right = Math.min(bounds.right, box.right), bottom = Math.min(bounds.bottom, box.bottom);
      if (left <= right && top <= bottom) occupied.insert(box, left, top, right, bottom);
    }
    for (const label of map.querySelectorAll(".labels text, #preview text, #proposal text")) reserve(label.getBoundingClientRect());
    for (const { position: p } of editor.galaxy.stars) {
      const { x, y } = new DOMPoint(p.x, p.y).matrixTransform(matrix);
      reserve({ left: x - 6, top: y - 6, right: x + 6, bottom: y + 6 });
    }
    for (const { a, b, d } of editor.galaxy.edges) {
      const s = state.selection;
      if (s?.type === "route" && s.a === Math.min(a, b) && s.b === Math.max(a, b)) continue;
      const p = position(a), q = position(b), text = d.toFixed(2);
      const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2 - 5 / matrix.a;
      const point = new DOMPoint(x, y).matrixTransform(matrix);
      const w = text.length * 3.8 + 3;
      const left = point.x - w, right = point.x + w, top = point.y - 13, bottom = point.y + 3;
      if (left < bounds.left || right > bounds.right || top < bounds.top || bottom > bounds.bottom) continue;
      if (occupied.intersects(left, top, right, bottom, box =>
        left < box.right && right > box.left && top < box.bottom && bottom > box.top)) continue;
      reserve({ left, right, top, bottom });
      shape(lengths, "text", { x, y, "font-size": 11 / matrix.a, "stroke-width": 3 / matrix.a }).textContent = text;
    }
  }
  function viewChanged() {
    cancelAnimationFrame(frame);
    if (state.layers.has("lengths")) frame = requestAnimationFrame(distances);
    else lengths.replaceChildren();
  }
  signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  return { paint, line, viewChanged, colors };
};
