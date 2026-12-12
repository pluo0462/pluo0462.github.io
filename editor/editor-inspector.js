AtlasEditor.createInspector = function (editor) {
  const { state } = editor;
  const { el, star, route, distance, checkPosition } = AtlasEditor;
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
    const { starName, x, y } = form.elements;
    const notice = form.querySelector(".notice");
    function coords(point) {
      x.value = point.x.toFixed(2);
      y.value = point.y.toFixed(2);
    }
    coords(initial);
    starName.value = id === undefined ? "" : name(id);
    const original = [starName.value, x.value, y.value];
    function command() {
      return {
        type: id === undefined ? "addStar" : "updateStar", id, name: starName.value,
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
        const dirty = [starName, x, y].some((input, i) => input.value !== original[i]);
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
  function remove() {
    editor.network.removal();
  }
  function discard() {
    state.draft = null;
    render();
    editor.status();
  }
  function guard(action, exporting = false) {
    if (modal.open || state.interaction?.kind === "drag") return;
    if (!state.draft) return action();
    confirm("当前属性尚未应用", [], [
      [exporting ? "取消" : "继续编辑"],
      [exporting ? "放弃修改后导出" : "放弃修改", () => { discard(); action(); }],
      [exporting ? "应用后导出" : "应用修改", () => {
        editor.openPanel(true);
        if (fields.form.reportValidity() && editor.execute(state.draft)) action();
      }, "primary"],
    ]);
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
    render, guard, add, remove, discard, element, button, stats, confirm,
    coords: point => fields?.coords(point),
    get adding() { return Boolean(addForm); },
    error(message) {
      const target = addForm ?? fields;
      if (target) target.notice.textContent = message;
    },
  };
};
