Atlas.views.editor = function mount(app, signal) {
  const { el } = AtlasEditor;
  const { star } = MapSelection;
  const { doc } = app;
  const { seed } = doc.generator;
  el("sectorName").textContent = seed;
  const state = AtlasEditor.createState();
  const history = doc.history;
  const editor = {
    seed, state, app, signal, get galaxy() { return doc.galaxy; },
    status, execute, select, tool, openPanel, hint, refresh,
  };
  const overlay = editor.overlay = AtlasEditor.createOverlay(editor);
  const inspector = editor.inspector = AtlasEditor.createInspector(editor);
  const network = editor.network = AtlasEditor.createNetwork(editor);
  editor.measure = AtlasEditor.createMeasure(editor);
  const search = AtlasEditor.installSearch(editor);
  const map = el("overviewMap");
  const drawing = editor.drawing = AtlasEditor.createDrawing(editor);
  const gestures = AtlasEditor.interaction(editor);
  editor.viewport = createMapViewport(map, overlay.zoom, {
    ...gestures, signal, onViewChange() {
      overlay.viewChanged();
      network.viewChanged();
      drawing.grid();
      drawing.controls();
    },
  });

  function hint(message) {
    const instructions = {
      select: "点击选择 · 拖动星系移动 · 拖动空白平移",
      box: "拖动框选 · Shift 追加 · 点星系切换成员 · V 移动整组",
      pan: "拖动平移星图 · 滚轮缩放",
      add: "点击地图空白处添加恒星系",
      auto: "选择作用范围后生成预览 · Esc 取消",
      measure: "点击选择测量起点 · Esc 退出",
      impact: "正在预览 · 确认前不会修改星图 · Esc 取消",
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
    el("remove").disabled = !state.selection || !["select", "box"].includes(state.tool);
    el("auto").disabled = state.selection?.type === "stars";
    el("extend").hidden = state.tool !== "box";
  }
  function openPanel(open) {
    state.inspectorOpen = open;
    el("panel").hidden = !open;
    el("togglePanel").setAttribute("aria-expanded", String(open));
  }
  function refresh() {
    const s = state.selection;
    el("count").textContent = editor.galaxy.stars.length + " 个星系 · " + editor.galaxy.edges.length + " 条航线";
    el("selection").textContent = !s ? "未选择" : s.type === "route" ? "已选择 1 条航线" :
      "已选择 " + MapSelection.ids(s).length + " 个星系";
    for (const button of document.querySelectorAll("[data-tool]"))
      button.setAttribute("aria-pressed", String(state.tool === button.dataset.tool));
    map.dataset.mode = state.tool;
    overlay.select();
    if (state.panelTab === "properties") inspector.render();
    network.render();
    status();
    hint();
    drawing.render();
  }
  function select(selection, mode = "select") {
    network.reset();
    network.tab(false);
    state.selection = selection;
    state.interaction = null;
    state.tool = mode;
    if (selection && !state.inspectorOpen) openPanel(true);
    refresh();
  }
  function tool(mode, start, configured = false) {
    if (mode === "auto" && state.selection?.type === "stars") return hint("请先选择单个星系");
    network.reset();
    const special = ["auto", "measure", "impact"].includes(mode);
    network.tab(special);
    if (special) openPanel(true);
    if (mode === "auto" && !configured) network.initAuto(state.selection?.id);
    state.tool = mode;
    if (start !== undefined) state.selection = star(start);
    else if (!special && !["select", "box", "pan"].includes(mode)) state.selection = null;
    state.interaction = mode === "link" && start !== undefined ? { kind: "link", id: start } : null;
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
    search.clear();
    if (change.drawingOnly) drawing.changed(selection);
    else if (type !== "metadata") {
      const focused = document.activeElement.closest(".node")?.dataset.id;
      state.draft = null;
      overlay.rebuild();
      drawing.grid();
      if (drawing.artSelection(selection)) drawing.open(selection);
      else select(selection);
      if (focused !== undefined) {
        const target = map.querySelector('[data-id="' + focused + '"]') ?? el("select");
        target.focus({ preventScroll: true });
      }
    } else {
      if (state.panelTab === "network") {
        network.reset();
        tool("select");
      }
      status();
    }
    hint((action === "undo" ? "已撤销 · " : action === "redo" ? "已重做 · " : "已完成 · ") + label);
  }

  for (const button of document.querySelectorAll("[data-tool]"))
    button.onclick = () => inspector.guard(() => drawing.active() && button.id === "select" ? drawing.open() : tool(button.dataset.tool));
  for (const action of ["undo", "redo"])
    el(action).onclick = () => inspector.guard(() => execute(null, action));
  el("extend").onclick = () => {
    state.extend = !state.extend;
    el("extend").setAttribute("aria-pressed", String(state.extend));
  };
  el("remove").onclick = () => inspector.guard(inspector.remove);
  el("togglePanel").onclick = () => openPanel(!state.inspectorOpen);
  el("closePanel").onclick = () => openPanel(false);
  openPanel(state.inspectorOpen);
  overlay.rebuild();
  editor.viewport(editor.galaxy);
  refresh();
  return {
    changed, guard: inspector.guard, exportMap: drawing.exportMap,
    get pending() { return Boolean(state.draft || inspector.adding || drawing.pending); },
    get dragging() { return state.interaction?.kind === "drag"; },
    unmount() { editor.viewport.cancel(); overlay.dispose(); },
  };
};
