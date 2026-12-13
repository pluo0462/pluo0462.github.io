AtlasEditor.createOverlay = function (editor) {
  const { el } = AtlasEditor;
  const { distance } = SpatialGeometry;
  const world = el("world"), layer = el("preview");
  const active = new Set(), endpoints = [];
  const nodes = new Map(), routes = new Map();
  let layout, minor = false, selectedRoute, marked = [];
  const position = id => editor.galaxy.byId.get(id).position;

  function shape(tag, attributes) {
    const item = document.createElementNS(layer.namespaceURI, tag);
    for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value);
    layer.append(item);
    return item;
  }
  function rebuild() {
    layout?.dispose();
    active.clear();
    nodes.clear();
    routes.clear();
    marked = [];
    const render = createStarMap(world, editor.galaxy);
    layout = render({
      active, endpoints, drawing: editor.app.doc.drawing, options: { interactive: true },
      onRoute(entry) {
        const { a, b, base, hit } = entry;
        routes.set(Math.min(a, b) + ":" + Math.max(a, b), entry);
        hit.onpointerenter = () => base.classList.add("hover");
        hit.onpointerleave = () => base.classList.remove("hover");
      },
    });
    for (const node of world.querySelectorAll(".node")) nodes.set(+node.dataset.id, node);
  }
  function route(a, b) {
    return routes.get(Math.min(a, b) + ":" + Math.max(a, b));
  }
  function mark(node, name) {
    node.classList.add(name);
    marked.push([node, name]);
  }
  function caption(a, b) {
    const text = shape("text", {
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 7, "text-anchor": "middle",
    });
    text.textContent = distance(a, b).toFixed(2);
  }
  function clear() {
    layer.replaceChildren();
    if (selectedRoute) caption(position(selectedRoute.a), position(selectedRoute.b));
  }
  function select() {
    for (const [node, name] of marked) node.classList.remove(name);
    marked = [];
    active.clear();
    endpoints.length = 0;
    const { selection: s, interaction } = editor.state;
    selectedRoute = s?.type === "route" ? s : null;
    if (s?.type === "star") {
      endpoints.push(s.id);
      for (const other of editor.galaxy.neighbors[s.id]) {
        mark(nodes.get(other), "neighbor");
        mark(route(s.id, other).base, "connected");
      }
      if (interaction?.kind === "link") mark(nodes.get(s.id), "pending");
    } else if (s?.type === "stars") {
      const group = new Set(s.ids);
      for (const id of s.ids) {
        endpoints.push(id);
        for (const other of editor.galaxy.neighbors[id]) {
          if (!group.has(other) || id < other) mark(route(id, other).base, group.has(other) ? "selected" : "connected");
        }
      }
    } else if (selectedRoute) {
      endpoints.push(s.a, s.b);
      mark(route(s.a, s.b).base, "selected");
    }
    for (const id of endpoints) {
      active.add(id);
      mark(nodes.get(id), "selected");
    }
    clear();
    layout(editor.state.matches, minor);
  }
  function preview(point, target, invalid) {
    clear();
    const { interaction } = editor.state;
    if (interaction?.kind === "link") {
      const from = position(interaction.id);
      const to = target === null ? point : position(target);
      shape("line", { x1: from.x, y1: from.y, x2: to.x, y2: to.y, "stroke-dasharray": "6 5" });
      if (target !== null) caption(from, to);
    } else {
      shape("circle", { cx: point.x, cy: point.y, r: 10, class: invalid ? "invalid" : "" });
      shape("circle", { cx: point.x, cy: point.y, r: 3, fill: "currentColor" });
    }
  }
  function box(bounds) {
    clear();
    if (bounds) shape("rect", {
      x: bounds.left, y: bounds.top, width: bounds.right - bounds.left,
      height: bounds.bottom - bounds.top, class: "selection-box",
    });
  }
  function drag(id, labels) {
    const node = nodes.get(id), original = position(id);
    const label = labels ? labels.get(id) : world.querySelector('[data-label-id="' + id + '"]');
    const adjacent = editor.galaxy.neighbors[id].map(other => route(id, other));
    return (point, invalid = false) => {
      layout.art.follow(id, point);
      node.setAttribute("transform", "translate(" + point.x + " " + point.y + ")");
      node.classList.toggle("invalid", invalid);
      label?.setAttribute("transform",
        "translate(" + (point.x - original.x) + " " + (point.y - original.y) + ")");
      for (const { a, hit, base } of adjacent) {
        const end = a === id ? "1" : "2";
        for (const line of [base, hit]) {
          line.setAttribute("x" + end, point.x);
          line.setAttribute("y" + end, point.y);
        }
      }
    };
  }
  function zoom(scale) {
    if (minor !== (scale >= 1.7)) {
      minor = scale >= 1.7;
      layout(editor.state.matches, minor);
    }
    el("scale").textContent = "缩放 " + Math.round(scale * 100) + "%";
  }
  function dragGroup(ids) {
    const labels = new Map(Array.from(world.querySelectorAll("[data-label-id]"), item => [+item.dataset.labelId, item]));
    const updates = ids.map(id => [id, drag(id, labels)]);
    return result => {
      for (const [id, update] of updates) update(result?.positions.get(id) ?? position(id), result?.invalid.has(id));
    };
  }
  return { rebuild, select, clear, preview, drag, dragGroup, box, zoom,
    nodes, routes, get layout() { return layout; },
    search(ids) {
      for (const id of editor.state.matches) nodes.get(id)?.classList.remove("search-match");
      editor.state.matches = ids;
      for (const id of ids) nodes.get(id)?.classList.add("search-match");
      layout(ids, minor);
      editor.network?.paint();
    },
    viewChanged: () => layout?.viewChanged(), dispose: () => layout?.dispose() };
};
