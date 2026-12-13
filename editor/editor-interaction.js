AtlasEditor.interaction = function (editor) {
  const { el } = AtlasEditor;
  const { checkPosition, prepareMove } = MapPlacement;
  const { star, route } = MapSelection;
  const { state, overlay, inspector } = editor;
  const map = el("overviewMap");
  let frame, hoverFrame;
  const position = id => editor.galaxy.byId.get(id).position;
  function coords(point) {
    el("coords").textContent = "X " + point.x.toFixed(2) + "　Y " + point.y.toFixed(2);
  }
  function center() {
    const s = state.selection;
    if (!s) return;
    if (s.type === "stars") return editor.viewport.focus(s.ids.map(position));
    if (s.type === "star") editor.viewport.center(position(s.id));
    else {
      const a = position(s.a), b = position(s.b);
      editor.viewport.center({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
  }
  function groupGesture(anchor, box, append) {
    const { galaxy } = editor;
    const revision = editor.app.doc.revision;
    const ids = MapSelection.ids(state.selection);
    const check = box ? null : prepareMove(galaxy, ids);
    let update;
    const delta = point => ({ x: point.x - anchor.x, y: point.y - anchor.y });
    function result(point) {
      const bounds = SpatialGeometry.bounds([anchor, point]);
      const values = SpatialGeometry.inBox(galaxy, bounds);
      return MapSelection.normalize(galaxy, append ? ids.concat(values) : values);
    }
    function restore() {
      cancelAnimationFrame(frame);
      if (!update) return;
      update();
      map.classList.remove("moving-star");
      state.interaction = null;
      editor.network.paint();
      editor.hint();
    }
    return {
      move(point) {
        if (!update) {
          state.interaction = { kind: "drag" };
          map.classList.add("moving-star");
          update = box ? overlay.box : overlay.dragGroup(ids);
        }
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if (box) {
            update(SpatialGeometry.bounds([anchor, point]));
            editor.hint("框选 " + MapSelection.ids(result(point)).length + " 个星系 · Esc 取消");
          } else {
            const offset = delta(point), next = check(offset);
            update(next);
            editor.hint(next.error || "ΔX " + offset.x.toFixed(2) + "  ΔY " + offset.y.toFixed(2) + " " + next.warning);
          }
        });
      },
      end(point) {
        restore();
        if (galaxy !== editor.galaxy || revision !== editor.app.doc.revision || editor.signal.aborted) return;
        if (box) {
          const selection = result(point), mode = state.tool;
          inspector.guard(() => editor.select(selection, mode));
        } else inspector.guard(() => editor.execute({ type: "moveStars", ids, delta: delta(point) }));
      },
      cancel: restore,
    };
  }
  function beginDrag(event, anchor) {
    const drawing = editor.drawing.drag(event, anchor);
    if (drawing !== undefined) return drawing;
    const target = event.target.closest(".node");
    if (!state.space && (state.tool === "box" || (state.tool === "select" && event.shiftKey && !target)))
      return groupGesture(anchor, true, event.shiftKey || (state.tool === "box" && state.extend));
    if (!target || state.tool !== "select" || state.space) return;
    const id = Number(target.dataset.id), original = position(id);
    const previous = state.selection;
    if (previous?.type === "stars" && previous.ids.includes(id)) return groupGesture(anchor, false);
    let preview;
    const offset = point => ({
      x: original.x + (point.x - anchor.x),
      y: original.y + (point.y - anchor.y),
    });
    function start() {
      if (preview) return;
      // 拖动期间维持画布尺寸，避免面板展开改变坐标变换。
      state.interaction = { kind: "drag", id };
      editor.network.reset();
      editor.network.tab(false);
      map.classList.add("moving-star");
      if (state.selection?.id !== id) {
        state.selection = star(id);
        el("selection").textContent = "已选择 1 个星系";
        overlay.select();
      }
      inspector.render();
      preview = overlay.drag(id);
    }
    function restore() {
      cancelAnimationFrame(frame);
      if (!preview) return;
      preview(original);
      inspector.coords(original);
      state.interaction = null;
      map.classList.remove("moving-star");
      editor.network.paint();
      editor.hint();
    }
    return {
      move(point) {
        if (state.draft) return;
        start();
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const next = offset(point);
          const { error, warning } = checkPosition(editor.galaxy, next, id);
          preview(next, Boolean(error));
          coords(next);
          inspector.coords(next);
          editor.hint(error || warning || "松开应用位置 · Esc 取消");
        });
      },
      end(point) {
        const next = offset(point);
        restore();
        inspector.guard(() => editor.execute({ type: "moveStar", id, position: next }, null, previous));
      },
      cancel() {
        restore();
        if (preview && previous !== state.selection) editor.select(previous);
      },
    };
  }

  map.addEventListener("pointermove", event => {
    if (!event.isPrimary || state.interaction?.kind === "drag") return;
    cancelAnimationFrame(hoverFrame);
    hoverFrame = requestAnimationFrame(() => {
      if (state.interaction?.kind === "drag") return;
      const point = editor.viewport.point(event);
      coords(point);
      if (state.space || event.buttons || el("modal").open) {
        if (event.buttons && state.tool !== "select") overlay.clear();
        return;
      }
      if (state.tool === "measure") {
        const node = event.target.closest(".node");
        editor.measure.hover(node ? +node.dataset.id : null, point);
      } else if (state.tool === "add") {
        const { error, warning } = checkPosition(editor.galaxy, point);
        overlay.preview(point, null, Boolean(error));
        editor.hint(error || warning);
      } else if (state.interaction?.kind === "link") {
        const node = event.target.closest(".node");
        overlay.preview(point, node ? +node.dataset.id : null);
      }
    });
  });
  map.addEventListener("pointerleave", () => {
    cancelAnimationFrame(hoverFrame);
    if (state.tool === "add" || state.tool === "link") overlay.clear();
  });
  function activate(target, point, shift) {
    const node = target.closest(".node"), line = target.closest(".route-hit");
    const id = node ? Number(node.dataset.id) : null;
    if (state.space || state.tool === "pan") return;
    if (state.tool === "measure") return editor.measure.click(id, point);
    if (state.tool === "impact") return;
    if (state.tool === "auto") {
      if (node) editor.network.origin(id);
      return;
    }
    if (state.tool === "box" || (state.tool === "select" && shift && node)) {
      const chosen = new Set(MapSelection.ids(state.selection)), mode = state.tool;
      if (node) {
        if (!chosen.delete(id)) chosen.add(id);
      } else if (!shift && !state.extend) chosen.clear();
      return inspector.guard(() => editor.select(MapSelection.normalize(editor.galaxy, chosen), mode));
    }
    if (state.tool === "select") {
      const selection = node ? star(id) : line ? route(+line.dataset.a, +line.dataset.b) : null;
      inspector.guard(() => editor.select(selection));
    } else if (state.tool === "add") {
      if (node || !point) return editor.hint("请点击空白处放置恒星系");
      const { error } = checkPosition(editor.galaxy, point);
      if (error) return editor.hint(error);
      inspector.add(point);
    } else if (node) {
      const first = state.interaction?.id;
      if (first === undefined) editor.tool("link", id);
      else if (first === id) editor.tool("link");
      else editor.execute({ type: "addRoute", a: first, b: id });
    }
  }
  map.addEventListener("click", event => {
    const point = editor.viewport.point(event);
    if (!editor.drawing.click(event, point)) activate(event.target, point, event.shiftKey);
  });
  map.addEventListener("keydown", event => {
    if (event.key !== "Enter" || !event.target.closest(".node")) return;
    event.preventDefault();
    event.stopPropagation();
    activate(event.target, null, event.shiftKey);
  });
  function release() {
    state.space = false;
    map.classList.remove("panning");
  }
  const { signal } = editor;
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(hoverFrame);
  });
  window.addEventListener("blur", () => {
    release();
    editor.viewport.cancel();
  }, { signal });
  window.addEventListener("keyup", event => {
    if (event.code === "Space") release();
  }, { signal });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && state.panelTab === "network" &&
        !editor.app.busy && !event.isComposing && !document.querySelector("dialog[open]") &&
        event.target.closest("#network")) {
      event.preventDefault();
      editor.network.cancel();
      return;
    }
    if (!editor.app.busy && !document.querySelector("dialog[open]") && !event.isComposing &&
        state.interaction?.kind !== "drag" && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      el("lookup").focus();
      el("lookup").select();
      return;
    }
    if (editor.app.busy || event.isComposing || event.altKey || document.querySelector("dialog[open]") ||
        event.target.closest("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (state.interaction?.kind === "drag") {
      if (key === "escape") editor.viewport.cancel();
      return;
    }
    if (editor.drawing.key(event, key)) return;
    if (event.ctrlKey || event.metaKey) {
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      el(key === "y" || event.shiftKey ? "redo" : "undo").click();
      return;
    }
    const tools = { v: "select", b: "box", h: "pan", l: "link", s: "add", a: "auto", m: "measure" };
    if (key === " " && !event.target.closest("a") &&
        (!event.target.closest("button") || event.target.closest("#tools"))) {
      state.space = true;
      map.classList.add("panning");
    } else if (Object.hasOwn(tools, key)) el(tools[key]).click();
    else if (key === "delete") el("remove").click();
    else if (key === "escape") inspector.guard(() => {
      if (state.panelTab === "network") editor.network.cancel();
      else editor.select(null);
    });
    else if (key === "f") center();
    else if (key === "0") editor.viewport.fit();
    else return;
    event.preventDefault();
  }, { signal });
  return { beginDrag };
};
