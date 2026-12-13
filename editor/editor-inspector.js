AtlasEditor.createInspector = function (editor) {
  const { state } = editor;
  const { el } = AtlasEditor;
  const { checkPosition, prepareMove } = MapPlacement;
  const { star, route } = MapSelection;
  const { distance } = SpatialGeometry;
  const panel = el("inspector"), modal = el("modal"), body = el("modalBody");
  let fields, addForm;
  const node = id => editor.galaxy.byId.get(id);
  const name = id => node(id).system.name;
  function element(parent, tag, text, style) {
    const child = document.createElement(tag);
    if (text !== undefined) child.textContent = text;
    if (style) child.className = style;
    parent.append(child);
    return child;
  }
  function button(parent, text, action, style) {
    const item = element(parent, "button", text, style);
    item.type = "button";
    item.onclick = action;
    return item;
  }
  function stats(rows, parent = panel) {
    const list = element(parent, "dl");
    for (const [key, value] of rows) {
      element(list, "dt", key);
      element(list, "dd", value);
    }
  }
  function dialog(title) {
    body.replaceChildren();
    el("modalTitle").textContent = title;
    modal.showModal();
  }
  function close() {
    modal.close();
    addForm = null;
    editor.overlay.clear();
    editor.status();
  }
  modal.oncancel = event => {
    event.preventDefault();
    close();
  };
  function confirm(title, lines, choices) {
    dialog(title);
    for (const line of lines) element(body, "p", line);
    const buttons = element(body, "div", undefined, "choices");
    for (const [label, action, style] of choices) {
      button(buttons, label, () => {
        close();
        action?.();
      }, style);
    }
    buttons.firstChild.focus();
  }
  function form(parent, initial, id) {
    const form = element(parent, "form");
    form.append(el("fields").content.cloneNode(true));
    const { starName, x, y, note } = form.elements;
    const notice = form.querySelector(".notice");
    function coords(point) {
      x.value = point.x.toFixed(2);
      y.value = point.y.toFixed(2);
    }
    coords(initial);
    starName.value = id === undefined ? "" : name(id);
    note.value = id === undefined ? "" : node(id).note ?? "";
    const original = [starName.value, x.value, y.value, note.value];
    function command() {
      return {
        type: id === undefined ? "addStar" : "updateStar", id, name: starName.value, note: note.value,
        position: {
          x: x.value === original[1] ? initial.x : x.valueAsNumber,
          y: y.value === original[2] ? initial.y : y.valueAsNumber,
        },
      };
    }
    const actions = element(form, "div", undefined, "pair");
    const submit = element(actions, "button", id === undefined ? "创建恒星系" : "应用修改", "primary");
    const reset = button(actions, id === undefined ? "取消" : "放弃修改", () => {
      if (id === undefined) close();
      else discard();
    });
    function update() {
      const data = command();
      const check = checkPosition(editor.galaxy, data.position, id);
      notice.textContent = check.error || check.warning || "";
      if (id !== undefined) {
        const dirty = [starName, x, y, note].some((input, i) => input.value !== original[i]);
        state.draft = dirty ? data : null;
        submit.disabled = reset.disabled = !dirty;
      }
      editor.status();
    }
    form.oninput = update;
    form.onsubmit = event => {
      event.preventDefault();
      if (editor.execute(command()) && id === undefined) close();
    };
    update();
    return { form, notice, coords, starName };
  }
  function add(point) {
    dialog("添加恒星系");
    addForm = form(body, point);
    addForm.starName.focus();
    editor.status();
  }
  function bindings(parent, ids) {
    const d = editor.app.doc.drawing;
    const notes = Drawing.bound(d, ids);
    if (!notes.length) return;
    const count = notes.filter(o => Drawing.layer(d, o.layerId).locked).length;
    element(parent, "p", notes.length + " 条绑定文字将保留原位并解绑，含锁定 " + count + " 条。");
    const label = element(parent, "label", "一并删除未锁定文字");
    label.className = "draw-check";
    const input = element(label, "input", undefined, "delete-annotations");
    input.type = "checkbox";
    input.disabled = count === notes.length;
    return input;
  }
  function remove() {
    if (editor.drawing.object()) return editor.drawing.remove();
    const s = state.selection;
    if (s?.type !== "stars") return editor.network.removal();
    const { galaxy } = editor;
    const { internal, external } = AtlasEditor.groupStats(galaxy, s.ids);
    const lines = ["同时移除 " + internal + " 条内部航线和 " + external + " 条对外航线。"];
    for (const { index, sizes } of AtlasEditor.removalImpact(galaxy, s.ids)) {
      const label = "区域 " + (index + 1);
      if (!sizes.length) lines.push(label + " 将被完全移除。");
      else if (sizes.length > 1) lines.push(label + " 将分裂为 " + sizes.length + " 个区域，星系数为 " + sizes.join("、") + "。");
      else lines.push(label + " 剩余 " + sizes[0] + " 个星系，仍然连通。");
    }
    if (s.ids.length === galaxy.stars.length) lines.push("删除后将保留一张空白星图。");
    lines.push("可一次撤销全部删除。");
    let toggle;
    confirm("删除所选 " + s.ids.length + " 个星系？", lines, [["取消"], ["确认删除", () => {
      if (galaxy === editor.galaxy) editor.execute({ type: "removeStars", ids: s.ids, deleteNotes: toggle?.checked });
    }, "danger"]]);
    toggle = bindings(body, s.ids);
    body.append(body.querySelector(".choices"));
  }
  function discard() {
    state.draft = null;
    render();
    editor.status();
  }
  function guard(action, exporting = false) {
    if (modal.open || state.interaction?.kind === "drag") return;
    if (editor.drawing.pending) return editor.drawing.guard(action);
    if (!state.draft) return action();
    confirm("当前属性尚未应用", [], [
      [exporting ? "取消" : "继续编辑"],
      [exporting ? "放弃修改后导出" : "放弃修改", () => { discard(); action(); }],
      [exporting ? "应用后导出" : "应用修改", () => {
        editor.openPanel(true);
        if (fields.form.reportValidity()) applyDraft(action);
      }, "primary"],
    ]);
  }
  function applyDraft(done) {
    const command = state.draft;
    if (!command) return;
    const apply = () => {
      if (state.draft === command && editor.execute(command)) done?.();
    };
    if (command.type === "updateNotes" && command.mode !== "append") {
      const count = command.ids.filter(id => node(id).note).length;
      if (count) return confirm(command.mode === "clear" ? "清空备注？" : "覆盖备注？",
        ["将修改 " + count + " 个星系已有的备注。"], [["取消"], ["确认修改", apply, "danger"]]);
    }
    apply();
  }

  function group(ids) {
    const { galaxy } = editor;
    const { internal, external } = AtlasEditor.groupStats(galaxy, ids);
    const points = ids.map(id => node(id).position);
    const { left, right, top, bottom } = SpatialGeometry.bounds(points);
    stats([["内部航线", internal], ["对外航线", external],
      ["范围", (right - left).toFixed(2) + " × " + (bottom - top).toFixed(2)]]);
    button(panel, "定位所选 (F)", () => editor.viewport.focus(points));
    const form = element(panel, "form");
    const mode = element(element(form, "label", "批量操作"), "select");
    for (const [value, title] of [["move", "整体移动"], ["append", "追加备注"], ["replace", "覆盖备注"], ["clear", "清空备注"]])
      element(mode, "option", title).value = value;
    const pair = element(form, "div", undefined, "pair");
    const [x, y] = ["ΔX", "ΔY"].map(axis => {
      const input = element(element(pair, "label", axis), "input");
      Object.assign(input, { type: "number", step: "any", required: true, value: "0" });
      return input;
    });
    const text = element(form, "textarea");
    text.placeholder = "每个星系最多 2000 字";
    text.rows = 3;
    text.setAttribute("aria-label", "批量备注");
    const notice = element(form, "div", "", "notice");
    const actions = element(form, "div", undefined, "pair");
    const apply = element(actions, "button", "应用偏移", "primary");
    const reset = button(actions, "放弃修改", discard);
    const check = prepareMove(galaxy, ids);
    function update() {
      const move = mode.value === "move";
      pair.hidden = !move;
      x.disabled = y.disabled = !move;
      text.hidden = move || mode.value === "clear";
      apply.textContent = move ? "应用偏移" : "应用备注";
      const delta = { x: x.valueAsNumber, y: y.valueAsNumber };
      const issue = move ? check(delta) : {};
      notice.textContent = issue.error || issue.warning || "";
      const dirty = move ? delta.x !== 0 || delta.y !== 0 : mode.value === "clear" || text.value !== "";
      state.draft = !dirty ? null : move ? { type: "moveStars", ids, delta } :
        { type: "updateNotes", ids, mode: mode.value, text: text.value };
      apply.disabled = reset.disabled = !dirty;
      editor.status();
    }
    let previousMode = mode.value;
    form.oninput = event => {
      if (event.target === mode && state.draft) {
        const nextMode = mode.value;
        mode.value = previousMode;
        guard(() => {
          const next = panel.querySelector("select");
          if (!next) return;
          next.value = nextMode;
          next.dispatchEvent(new Event("input", { bubbles: true }));
        });
        return;
      }
      previousMode = mode.value;
      update();
    };
    form.onsubmit = event => { event.preventDefault(); applyDraft(); };
    fields = { form, notice };
    update();
    element(panel, "b", "所选星系 · " + ids.length);
    const list = element(panel, "div", undefined, "neighbors members");
    for (const id of ids) {
      const item = button(list, name(id), () => editor.viewport.center(node(id).position));
      element(item, "span", "#" + id);
      item.title = node(id).note || "定位星系";
    }
    button(panel, "生成区域", () => guard(editor.drawing.generate));
    button(panel, "删除所选", () => guard(remove), "danger");
  }
  function render() {
    const { galaxy } = editor;
    const s = state.selection;
    fields = null;
    panel.replaceChildren();
    el("panel").scrollTop = 0;
    const title = el("panelTitle");
    const analysis = NetworkAnalysis.analyze(galaxy);
    if (state.interaction?.kind === "link") {
      title.textContent = "创建航线";
      stats([["起点", name(s.id)], ["航线方向", "双向"]]);
      element(panel, "p", "选择另一个恒星系完成连接。再次点击起点或按 Esc 取消。");
      button(panel, "取消连线", () => editor.tool("select"));
      return;
    }
    if (!s) {
      title.textContent = "星域信息";
      stats([
        ["星域种子", editor.seed], ["恒星系数量", galaxy.stars.length],
        ["航线数量", galaxy.edges.length], ["地图宽度", +galaxy.width.toFixed(2)],
        ["地图高度", +galaxy.height.toFixed(2)],
      ]);
      element(panel, "p", "选择星系或航线查看属性，拖动星系可调整位置。");
      button(panel, "添加恒星系", () => editor.tool("add"), "primary");
      button(panel, "查看全图", editor.viewport.fit);
      return;
    }
    if (s.type === "stars") {
      title.textContent = "已选 " + s.ids.length + " 个星系";
      return group(s.ids);
    }
    if (s.type === "star") {
      title.textContent = "恒星系属性";
      const { system, position } = node(s.id);
      const { first, second } = system.generationSeed;
      fields = form(panel, position, s.id);
      stats([["星系编号", s.id], ["行星数量", system.planets.length], ["小行星带", system.asteroidBelts.length],
        ["生成种子", first + " · " + second],
        ["所属区域", analysis.componentById.get(s.id) + 1],
        ["关键星系", analysis.articulationPoints.has(s.id) ? "是" : "否"],
        ["移除后区域", analysis.parts.get(s.id)]]);
      if (analysis.articulationPoints.has(s.id))
        button(panel, "查看影响范围", () => guard(remove));
      button(panel, "创建绑定文字", () => guard(() => editor.drawing.text({ type: "star", starId: s.id, dx: 18, dy: -24 })));
      button(panel, "生成区域", () => guard(editor.drawing.generate));
      button(panel, "自动连接", () => guard(() => editor.tool("auto")));
      const neighbors = galaxy.neighbors[s.id];
      element(panel, "b", "直连航线 · " + neighbors.length);
      const list = element(panel, "div", undefined, "neighbors");
      for (const id of neighbors) {
        const item = button(list, name(id), () => guard(() => editor.select(route(s.id, id))));
        element(item, "span", distance(position, node(id).position).toFixed(2));
      }
      button(panel, "从这里连线", () => guard(() => editor.tool("link", s.id)));
      button(panel, "查看恒星系详情", () => guard(() => {
        editor.app.go(editor.app.href("system", { star: s.id }));
      }));
      button(panel, "删除恒星系", () => guard(remove), "danger");
    } else {
      title.textContent = "航线属性";
      const bridge = analysis.bridgeByKey.get(NetworkAnalysis.key(s.a, s.b));
      stats([
        ["端点 A", name(s.a)], ["端点 B", name(s.b)],
        ["航线距离", distance(node(s.a).position, node(s.b).position).toFixed(2)],
        ["航线方向", "双向"],
        ["网络类型", bridge ? "关键航线" : "普通航线"],
      ]);
      if (bridge) {
        element(panel, "p", "断开后将分为 " + bridge.smaller + " 和 " + bridge.larger + " 个星系的两个区域。");
        button(panel, "寻找替代航线", () => editor.network.removal(true));
      }
      button(panel, "预览断开影响", remove);
      for (const [label, id] of [["A", s.a], ["B", s.b]]) {
        button(panel, "定位端点 " + label, () => {
          editor.select(star(id));
          editor.viewport.center(node(id).position);
        });
      }
      button(panel, "删除航线", remove, "danger");
    }
  }
  return {
    render, guard, add, remove, bindings, discard, element, button, stats, confirm,
    coords: point => fields?.coords?.(point),
    get adding() { return Boolean(addForm); },
    error(message) {
      const target = addForm ?? fields;
      if (target) target.notice.textContent = message;
    },
  };
};
