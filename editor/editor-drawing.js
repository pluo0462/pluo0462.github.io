AtlasEditor.createDrawing = function (editor) {
  const { state, inspector, app, overlay } = editor;
  const { el } = AtlasUI, { doc } = app;
  const map = el("overviewMap"), panel = el("drawing");
  const ui = state.drawing = { points: [], grid: MapGrid.defaults(), layer: null, expanded: new Set(), folded: new Set() };
  const active = () => state.panelTab === "drawing";
  const artSelection = s => ["annotation", "region"].includes(s?.type);
  const object = () => artSelection(state.selection) ? Drawing.find(doc.drawing, state.selection.id) : null;
  const locked = o => Drawing.layer(doc.drawing, o.layerId).locked;
  const art = () => overlay.layout.art;
  const grid = () => MapGrid.render(overlay.layout.grid, doc.galaxy, ui.grid, MapGrid.viewport(map));
  function report(message) {
    editor.hint(message);
    if (el("drawingError")) el("drawingError").textContent = message;
  }
  function reset() {
    if (ui.draft && ui.draft.id != null && object() && art().items.has(ui.draft.id)) art().update(object());
    Object.assign(ui, { error: "", mode: "", draft: null, points: [], vertex: null, edit: false, hull: null });
    el("drawingHandles").replaceChildren();
    el("finishBar").hidden = true;
    map.removeAttribute("data-draw");
    app.status();
  }
  function leave() {
    if (active()) reset();
    if (artSelection(state.selection)) state.selection = null;
    panel.hidden = true;
    el("drawingTab").setAttribute("aria-pressed", "false");
  }
  function open(selection = state.selection, mode = "") {
    reset();
    editor.network.reset();
    editor.network.tab(false);
    state.panelTab = "drawing";
    state.tool = "select";
    state.interaction = null;
    state.selection = selection;
    ui.mode = mode;
    ui.folded.delete("当前对象属性");
    if (object()) ui.layer = object().layerId;
    el("propertiesTab").setAttribute("aria-pressed", "false");
    el("drawingTab").setAttribute("aria-pressed", "true");
    el("inspector").hidden = true;
    panel.hidden = false;
    editor.openPanel(true);
    editor.refresh();
    el("panel").scrollTop = 0;
  }
  function render() {
    if (!active()) return;
    map.dataset.draw = ui.mode || "select";
    el("finishBar").hidden = ui.mode !== "polygon";
    el("panelTitle").textContent = object() ? object().anchor ? "文字标注" : "区域属性" : "星图制图";
    renderInspector();
    controls();
    editor.hint(({ polygon: "逐点绘制 · 点击起点或 Enter 完成", text: "点击地图放置文字", bind: "点击目标星系" })[ui.mode] ||
      "拖动对象调整位置 · 双击区域编辑顶点");
    const layer = Drawing.layer(doc.drawing, ui.layer);
    if (!layer) el("selection").textContent = "自动选择图层";
    if (layer) el("selection").textContent = "当前图层 · " + layer.name;
    editor.status();
  }
  function target(preferred) {
    const enabled = doc.drawing.layers.filter(l => !l.locked && l.visible);
    const l = enabled.find(l => l.id === (ui.layer ?? preferred)) ?? enabled.at(-1);
    if (!l) report("请先显示并解锁一个图层");
    else ui.layer = l.id;
    return l?.id;
  }
  function execute(c) {
    const ok = editor.execute(c);
    if (!ok) report(el("editHint").textContent);
    return ok;
  }
  function apply() {
    const o = ui.draft;
    if (!o) return true;
    if (ui.error) { report(ui.error); return false; }
    const type = (o.id != null ? "update" : "add") + (o.anchor ? "Annotation" : "Region");
    if (!execute({ type, id: o.id, object: o, patch: o })) return false;
    if (ui.draft) open(state.selection);
    return true;
  }
  function guard(action, operation = "") {
    if (!ui.draft && !ui.points.length) return action();
    const choices = [["继续编辑"], ["放弃修改" + (operation && "后" + operation), () => { open(state.selection); action(); }]];
    if (ui.draft) choices.push([operation ? "应用后" + operation : "应用修改", () => { if (apply()) action(); }, "primary"]);
    inspector.confirm("制图内容尚未应用", [], choices);
  }
  function text(anchor) {
    open(null);
    const layerId = target(2);
    if (layerId == null) return;
    ui.draft = { layerId, anchor, text: "", style: { ...Drawing.textStyle } };
    render();
    panel.querySelector("textarea").focus();
  }
  function region(vertices, hull) {
    const layerId = target(1);
    if (layerId == null) return;
    open(state.selection);
    ui.hull = hull;
    ui.draft = { layerId, vertices, name: "新区域", label: { visible: true, dx: 0, dy: 0 }, style: { ...Drawing.regionStyle } };
    render();
  }
  function generate() {
    const ids = MapSelection.ids(state.selection);
    if (!ids.length) return report("请先选择星系");
    const points = ids.map(id => doc.galaxy.byId.get(id).position);
    open(state.selection);
    try { region(DrawingGeometry.hull(points, 20, doc.galaxy), points); }
    catch (error) { report(error.message); }
  }
  function remove() {
    const o = object();
    if (!o || locked(o)) return;
    if (ui.vertex != null) return vertices(o.vertices.filter((_, i) => i !== ui.vertex));
    inspector.confirm(o.anchor ? "删除文字？" : "删除区域？", [o.text ?? o.name], [["取消"],
      ["确认删除", () => execute({ type: o.anchor ? "removeAnnotation" : "removeRegion", id: o.id }), "danger"]]);
  }
  function vertices(points, index = null) {
    const id = object().id;
    if (execute({ type: "updateRegion", id, patch: { vertices: points } })) {
      ui.edit = true;
      ui.vertex = index;
      render();
    }
  }
  function changed(selection) {
    ui.draft = null;
    art().render(doc.drawing);
    if (!Drawing.layer(doc.drawing, ui.layer)) ui.layer = null;
    open(selection);
  }
  function exportMap() {
    AtlasEditor.exportDialog(app, map, ui.grid, editor.viewport.getScale());
  }
  const ctx = { editor, ui, active, open, object, locked, art, grid, render, report, reset, apply, guard,
    text, region, generate, remove, vertices, execute, panel, map };
  const controls = ctx.controls = AtlasEditor.drawingOverlay(ctx);
  const renderInspector = AtlasEditor.drawingInspector(ctx);
  const interaction = AtlasEditor.drawingInteraction(ctx);
  el("drawingTab").onclick = () => inspector.guard(() => open());
  return { ...interaction, active, open, object, leave, changed, render, grid, controls, remove, guard, artSelection,
    text, generate, exportMap, get pending() { return Boolean(ui.draft || ui.points.length); } };
};
