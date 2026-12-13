AtlasEditor.drawingInteraction = function (ctx) {
  const { editor, active, ui, open, object, render, controls, execute, report, map, locked, art } = ctx;
  const { state, inspector } = editor, { el } = AtlasEditor, geo = DrawingGeometry;
  const get = target => Drawing.find(editor.app.doc.drawing, +target.closest("[data-art]")?.dataset.art);
  const snap = (p, e) => geo.snap(p, ui.grid, e.altKey);
  const cancel = () => open(ui.mode || ui.edit || ui.draft ? state.selection : null);
  let frame;
  function finish() {
    cancelAnimationFrame(frame);
    const error = geo.problem(ui.points, editor.galaxy);
    if (error) return report(error);
    ctx.region(ui.points);
  }
  function back() {
    ui.points.pop();
    draw();
  }
  el("finishShape").onclick = finish;
  el("undoPoint").onclick = back;
  el("cancelShape").onclick = cancel;
  function invalid(p) {
    const v = ui.points;
    if (!geo.inside(p, editor.galaxy)) return "顶点越界";
    if (v.some(a => geo.equal(a, p))) return "顶点不能重复";
    if (v.length > 1 && (geo.on(v.at(-2), v.at(-1), p) || geo.on(v.at(-1), p, v.at(-2)))) return "相邻边重叠";
    for (let i = 1; i < v.length - 1; i++)
      if (geo.intersects(v[i - 1], v[i], v.at(-1), p)) return "区域边界不能自交";
    return "";
  }
  function closing(p) {
    return ui.points.length >= 3 && SpatialGeometry.distance(p, ui.points[0]) * map.getScreenCTM().a < 9;
  }
  function draw(p) {
    const v = ui.points;
    const error = p && (closing(p) ? geo.problem(v, editor.galaxy, 0) : invalid(p));
    controls(p, error);
    const m = geo.metrics(v);
    report(error || v.length + " 个顶点 · 周长 " + m.perimeter.toFixed(1) + " · 面积 " + m.area.toFixed(1));
    editor.status();
  }
  map.addEventListener("pointermove", e => {
    if (!active() || ui.mode !== "polygon" || e.buttons) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (active() && ui.mode === "polygon") draw(snap(editor.viewport.point(e), e));
    });
  });
  editor.signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  function click(e, p) {
    if (!active() || state.space) return false;
    const t = e.target, node = t.closest(".node"), o = get(t);
    if (ui.draft && e.detail === 2) return true;
    if (ui.mode === "polygon") {
      const q = snap(p, e);
      if ((e.detail === 2 && ui.points.length >= 3) || closing(q)) finish();
      else if (invalid(q) || ui.points.length >= 1000) report(invalid(q) || "最多 1000 个顶点");
      else { ui.points.push(q); draw(); }
    } else if (ui.mode === "text") {
      ctx.text({ type: "point", ...snap(p, e) });
    } else if (ui.mode === "bind") {
      if (!node) report("请点击星系");
      else {
        const starId = +node.dataset.id, a = editor.galaxy.byId.get(starId).position;
        const b = Drawing.point(object().anchor, editor.galaxy);
        execute({ type: "updateAnnotation", id: object().id, patch: {
          anchor: { type: "star", starId, dx: b.x - a.x, dy: b.y - a.y },
        } });
      }
    } else if (ui.draft && (t.hasAttribute("data-mid") || t.hasAttribute("data-vertex"))) {
      inspector.guard(() => open());
    } else if (t.hasAttribute("data-mid")) {
      const v = object().vertices.slice(), i = +t.dataset.mid;
      const a = v[i], b = v[(i + 1) % v.length];
      v.splice(i + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      ctx.vertices(v, i + 1);
    } else if (t.hasAttribute("data-vertex")) {
      ui.vertex = +t.dataset.vertex;
      render();
    } else if (o) inspector.guard(() => {
      open(Drawing.selection(o));
      if (e.detail === 2 && !o.anchor && !locked(o)) { ui.edit = true; render(); }
    });
    else if (node || t.closest(".route-hit")) return false;
    else inspector.guard(() => open(null));
    return true;
  }
  function drag(e, anchor) {
    if (!active() || state.space) return;
    if (ui.mode || ui.draft) return null;
    const t = e.target, vertex = t.hasAttribute("data-vertex") ? +t.dataset.vertex : null;
    const o = vertex == null ? get(t) : object();
    if (!o || locked(o)) return;
    const label = !o.anchor && t.closest("text");
    const base = o.anchor ? Drawing.point(o.anchor, editor.galaxy) : o.vertices[vertex ?? 0];
    function calculate(p, event) {
      const dx = p.x - anchor.x, dy = p.y - anchor.y;
      const q = snap({ x: base.x + dx, y: base.y + dy }, event);
      const x = q.x - base.x, y = q.y - base.y;
      if (o.anchor) {
        const a = o.anchor;
        return { anchor: a.type === "point" ? { type: "point", ...q } : { ...a, dx: a.dx + x, dy: a.dy + y } };
      }
      if (label) return { label: { ...o.label, dx: o.label.dx + dx, dy: o.label.dy + dy } };
      return { vertices: o.vertices.map((a, i) => vertex == null || vertex === i ? { x: a.x + x, y: a.y + y } : a) };
    }
    function restore() {
      cancelAnimationFrame(frame);
      state.interaction = null;
      art().update(o);
      controls();
    }
    return {
      move(p, event) {
        state.interaction = { kind: "drag" };
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const next = { ...o, ...calculate(p, event) };
          const problem = next.vertices && (vertex == null ?
            next.vertices.some(a => !geo.inside(a, editor.galaxy)) && "区域越界" :
            geo.problem(next.vertices, editor.galaxy, vertex));
          if (!problem) art().update(next);
          controls(null, problem, next);
          editor.hint(problem || "松开应用 · Esc 取消");
        });
      },
      end(p, event) {
        restore();
        const patch = calculate(p, event);
        if (vertex != null) ctx.vertices(patch.vertices, vertex);
        else execute({ type: o.anchor ? "updateAnnotation" : label ? "updateRegion" : "moveRegion", id: o.id, patch });
      },
      cancel: restore,
      capture: true,
    };
  }
  function key(e, k) {
    if (e.ctrlKey || e.metaKey) {
      if (e.shiftKey && k === "e") inspector.guard(ctx.exportMap);
      else return false;
    } else if (k === "g") {
      const field = e.shiftKey ? "snap" : "visible";
      ui.grid[field] = !ui.grid[field];
      ctx.grid();
      if (active() && !ui.draft) render();
      editor.hint((e.shiftKey ? "网格吸附" : "坐标网格") + (ui.grid[field] ? "已开启" : "已关闭"));
    } else if (k === "t" || k === "p") inspector.guard(() => open(null, k === "t" ? "text" : "polygon"));
    else if (!active()) return false;
    else if (k === "escape") cancel();
    else if (k === "v") inspector.guard(() => open());
    else if (ui.mode === "polygon" && k === "enter") finish();
    else if (ui.mode === "polygon" && k === "backspace") back();
    else if (k === "delete" && object()) inspector.guard(ctx.remove);
    else if (k === "f" && object()) editor.viewport.focus(object().vertices ?? [Drawing.point(object().anchor, editor.galaxy)]);
    else return false;
    e.preventDefault();
    return true;
  }
  return { click, drag, key };
};
