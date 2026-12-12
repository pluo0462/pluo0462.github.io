Atlas.views.editor = function mount(app, signal) {
  const { el, star } = AtlasEditor;
  const { doc } = app;
  const { seed } = doc.generator;
  el("sectorName").textContent = seed;
  const state = AtlasEditor.createState();
  const history = doc.history;
  const editor = {
    seed, state, app, signal, get galaxy() { return doc.galaxy; },
    status, execute, select, tool, openPanel, hint,
  };
  const overlay = editor.overlay = AtlasEditor.createOverlay(editor);
  const inspector = editor.inspector = AtlasEditor.createInspector(editor);
  const map = el("overviewMap");
  const gestures = AtlasEditor.interaction(editor);
  editor.viewport = createMapViewport(map, overlay.zoom, {
    ...gestures, signal, onViewChange: overlay.viewChanged,
  });

  function hint(message) {
    const instructions = {
      select: "点击选择 · 拖动星系移动 · 拖动空白平移",
      pan: "拖动平移星图 · 滚轮缩放",
      add: "点击地图空白处添加恒星系",
      link: state.interaction ? "选择目标星系 · Esc 取消" : "选择航线起点",
    };
    el("editHint").textContent = message || instructions[state.tool];
  }
  function status() {
    app.status();
    for (const action of ["undo", "redo"]) {
      const entry = history.peek(action);
      el(action).disabled = !entry;
      el(action).title = (action === "undo" ? "撤销 (Ctrl+Z)" : "重做 (Ctrl+Shift+Z)") +
        (entry ? " · " + entry.label : "");
    }
    el("remove").disabled = !state.selection || state.tool !== "select";
  }
  function openPanel(open) {
    state.inspectorOpen = open;
    el("panel").hidden = !open;
    el("togglePanel").setAttribute("aria-expanded", String(open));
  }
  function refresh() {
    const s = state.selection;
    el("count").textContent = editor.galaxy.stars.length + " 个星系 · " + editor.galaxy.edges.length + " 条航线";
    el("selection").textContent = !s ? "未选择" : s.type === "star" ? "已选择 1 个星系" : "已选择 1 条航线";
    for (const button of document.querySelectorAll("[data-tool]"))
      button.setAttribute("aria-pressed", String(state.tool === button.dataset.tool));
    map.dataset.mode = state.tool;
    overlay.select();
    inspector.render();
    status();
    hint();
  }
  function select(selection) {
    state.selection = selection;
    state.interaction = null;
    state.tool = "select";
    if (selection && !state.inspectorOpen) openPanel(true);
    refresh();
  }
  function tool(mode, start) {
    state.tool = mode;
    state.selection = start === undefined ? null : star(start);
    state.interaction = start === undefined ? null : { kind: "link", id: start };
    refresh();
  }
  function execute(command, action, previous = state.selection) {
    try {
      const change = action ? doc[action]() : doc.execute(command, previous);
      if (!change && state.draft) inspector.discard();
      return Boolean(change) || !action;
    } catch (error) {
      hint(error.message);
      inspector.error(error.message);
      return false;
    }
  }
  function changed(change) {
    if (typeof change === "string") return;
    const { selection, label, action, type } = change;
    if (type !== "metadata") {
      const focused = document.activeElement.closest(".node")?.dataset.id;
      state.draft = null;
      overlay.rebuild();
      select(selection);
      if (focused !== undefined) {
        const target = map.querySelector('[data-id="' + focused + '"]') ?? el("select");
        target.focus({ preventScroll: true });
      }
    } else status();
    hint((action === "undo" ? "已撤销 · " : action === "redo" ? "已重做 · " : "已完成 · ") + label);
  }

  for (const button of document.querySelectorAll("[data-tool]"))
    button.onclick = () => inspector.guard(() => tool(button.dataset.tool));
  for (const action of ["undo", "redo"])
    el(action).onclick = () => inspector.guard(() => execute(null, action));
  el("remove").onclick = () => inspector.guard(inspector.remove);
  el("togglePanel").onclick = () => openPanel(!state.inspectorOpen);
  el("closePanel").onclick = () => openPanel(false);
  openPanel(state.inspectorOpen);
  overlay.rebuild();
  editor.viewport(editor.galaxy);
  refresh();
  return {
    changed, guard: inspector.guard,
    get pending() { return Boolean(state.draft || inspector.adding); },
    get dragging() { return state.interaction?.kind === "drag"; },
    unmount() { editor.viewport.cancel(); overlay.dispose(); },
  };
};
