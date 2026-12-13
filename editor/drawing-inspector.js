AtlasEditor.drawingInspector = function (ctx) {
  const { editor, panel, ui, open, render, object, locked, execute, art, controls, report } = ctx;
  const { inspector, app, state } = editor, { doc } = app;
  const { element: add, button, stats } = AtlasUI;
  const { guard, confirm } = inspector;
  const geo = DrawingGeometry;
  function section(title) {
    const box = add(panel, "details");
    box.open = !ui.folded.has(title);
    add(box, "summary", title);
    box.ontoggle = () => {
      if (box.isConnected) box.open ? ui.folded.delete(title) : ui.folded.add(title);
    };
    return add(box, "div", "", "draw-section");
  }
  const pair = parent => add(parent, "div", "", "pair");
  function field(parent, label, value, kind = "text", min, max) {
    const wrap = add(parent, "label", label);
    const input = add(wrap, Array.isArray(kind) ? "select" : kind === "textarea" ? kind : "input");
    if (Array.isArray(kind)) {
      for (const [key, title] of kind) add(input, "option", title).value = key;
    } else if (kind === "checkbox") {
      wrap.className = "draw-check";
      input.type = kind;
      input.checked = value;
      return input;
    } else if (kind !== "textarea") {
      input.type = kind;
      if (kind === "number") {
        input.step = "any";
        input.required = true;
        if (min != null) input.min = min;
        if (max != null) input.max = max;
      }
    }
    input.value = value;
    return input;
  }
  function action(parent, label, fn, cls) {
    return button(parent, label, () => guard(fn), cls);
  }
  function layerDialog(title, l, type) {
    guard(async () => {
      const name = type === "duplicateLayer" ? l.name + " 副本" : l?.name ?? "新图层";
      const result = await fileDialog(app, title, { fields: [["layer", "图层名称", name]],
        validate: v => v.layer.trim() ? "" : "请填写名称", choices: [["ok", "确认"]] });
      if (!result) return;
      const value = result.values.layer.trim();
      if (type !== "updateLayer") ui.layer = doc.drawing.nextId;
      execute({ type, id: l?.id, name: value, patch: { name: value } });
    });
  }
  function layers(parent) {
    button(parent, "＋ 新建图层", () => layerDialog("新建图层", null, "addLayer"));
    const d = doc.drawing;
    const groups = new Map(d.layers.map(l => [l.id, []]));
    for (const o of Drawing.objects(d)) groups.get(o.layerId).push(o);
    for (const l of d.layers.slice().reverse()) {
      const list = groups.get(l.id), id = l.id;
      const box = add(parent, "div", "", "draw-layer");
      if (id === ui.layer) box.classList.add("current");
      const head = add(box, "div", "", "draw-row");
      const toggle = action(head, l.name + " · " + list.length, () => {
        ui.layer = id;
        ui.expanded.has(id) ? ui.expanded.delete(id) : ui.expanded.add(id);
        render();
      });
      toggle.setAttribute("aria-expanded", ui.expanded.has(id));
      for (const [key, title, path] of [
        ["visible", l.visible ? "隐藏" : "显示", "M2 12Q12 -3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0" + (l.visible ? "" : "M3 3L21 21")],
        ["locked", l.locked ? "解锁" : "锁定", "M5 10H19V21H5ZM8 10V7a4 4 0 0 1 8 0" + (l.locked ? "V10" : "")],
      ]) {
        const b = action(head, "", () => execute({ type: "updateLayer", id, patch: { [key]: !l[key] } }));
        b.title = title + l.name;
        b.setAttribute("aria-label", b.title);
        const svg = addSvg(b, "svg", { viewBox: "0 0 24 24" });
        addSvg(svg, "path", { d: path });
      }
      if (!ui.expanded.has(id)) continue;
      const row = add(box, "div", "", "draw-row");
      for (const [direction, label] of [[1, "↑"], [-1, "↓"]])
        action(row, label, () => execute({ type: "reorderLayer", id, direction })).title = direction > 0 ? "上移" : "下移";
      button(row, "改名", () => layerDialog("重命名图层", l, "updateLayer"));
      button(row, "复制", () => layerDialog("复制图层", l, "duplicateLayer"));
      action(row, d.layers.length > 1 ? "删除" : "清空", () => {
        const n = list.filter(o => o.anchor).length;
        const choices = [["取消"]];
        const targets = d.layers.filter(a => a !== l && !a.locked);
        let dest;
        if (list.length && targets.length) choices.push(["移动并删除图层",
          () => execute({ type: "removeLayer", id, destination: +dest.value })]);
        choices.push([d.layers.length === 1 ? "清空内容" : "一并删除", () => execute({ type: "removeLayer", id }), "danger"]);
        confirm("处理图层「" + l.name + "」", [n + " 条文字 · " + (list.length - n) + " 个区域"], choices);
        if (choices.length > 2) {
          const body = AtlasUI.el("modalBody");
          dest = field(body, "移动到", targets[0].id, targets.map(t => [t.id, t.name]));
          body.append(body.querySelector(".choices"));
        }
      }, "danger").disabled = l.locked;
      const entries = add(box, "div", "", "neighbors");
      for (const o of list.reverse()) action(entries, (o.anchor ? "T  " : "◇  ") + (o.text ?? o.name), () => {
        open(Drawing.selection(o));
        editor.viewport.focus(o.vertices ?? [Drawing.point(o.anchor, doc.galaxy)]);
      }).disabled = !l.visible;
    }
  }

  function properties(parent, original) {
    const fresh = original.id == null, region = !original.anchor;
    const disabled = !fresh && locked(original);
    if (disabled) add(parent, "p", "所属图层已锁定，仅可查看。");
    const form = add(parent, "form"), group = add(form, "fieldset");
    group.disabled = disabled;
    const values = [];
    function bind(parent, label, key, type, min, max, part) {
      const initial = part ? original[part][key] : original[key];
      const input = field(parent, label, initial, type, min, max);
      values.push(o => {
        (part ? o[part] : o)[key] = type === "number" ? input.valueAsNumber :
          type === "checkbox" ? input.checked : key === "layerId" ? +input.value : input.value;
      });
      return input;
    }
    const style = (p, label, key, kind, min, max) => bind(p, label, key, kind, min, max, "style");
    bind(group, region ? "区域名称" : "文字内容", region ? "name" : "text", region ? "text" : "textarea");
    bind(group, "所属图层", "layerId", doc.drawing.layers.filter(l => l.id === original.layerId ||
      (!l.locked && l.visible)).map(l => [l.id, l.name]));
    let padding, count, vertex;
    if (region) {
      if (ui.hull) {
        padding = field(group, "边界留白", 20, "number", 0, 200);
        count = add(group, "p");
      }
      const fill = pair(group);
      style(fill, "填充颜色", "fill", "color");
      style(fill, "不透明度 0–1", "fillOpacity", "number", 0, 1);
      const line = pair(group);
      style(line, "边框颜色", "stroke", "color");
      style(line, "边框宽度", "strokeWidth", "number", 0, 10);
      style(group, "边框样式", "strokeStyle", [["solid", "实线"], ["dashed", "虚线"], ["dotted", "点线"], ["none", "无"]]);
      bind(group, "显示区域名称", "visible", "checkbox", null, null, "label");
      if (ui.vertex != null) {
        const p = original.vertices[ui.vertex], row = pair(group);
        vertex = ["x", "y"].map(k => field(row, "顶点 " + k.toUpperCase(), p[k], "number"));
        button(group, "删除此顶点", ctx.remove, "danger").disabled = original.vertices.length <= 3;
      }
    } else {
      const preset = field(group, "快速样式", "", [["", "自定义"], [36, "星域标题"], [24, "势力名称"], [16, "地理标注"], [12, "辅助说明"]]);
      const font = pair(group);
      const size = style(font, "字号", "fontSize", "number", 6, 120);
      const bold = style(font, "粗体", "bold", "checkbox");
      preset.oninput = () => {
        if (preset.value) { size.value = preset.value; bold.checked = +preset.value >= 24; }
      };
      const row = pair(group);
      style(row, "对齐", "align", [["start", "左"], ["middle", "中"], ["end", "右"]]);
      style(row, "旋转角度", "rotation", "number", -180, 180);
      const colors = pair(group);
      style(colors, "文字颜色", "color", "color");
      style(colors, "描边颜色", "stroke", "color");
      const stroke = pair(group);
      style(stroke, "描边宽度", "strokeWidth", "number", 0, 10);
      style(stroke, "不透明度 0–1", "opacity", "number", 0, 1);
      const bound = original.anchor.type === "star";
      if (bound) add(group, "p", "绑定 · " + doc.galaxy.byId.get(original.anchor.starId).system.name);
      const pos = pair(group);
      for (const k of ["x", "y"]) bind(pos, (bound ? "偏移 " : "") + k.toUpperCase(), bound ? "d" + k : k,
        "number", null, null, "anchor");
    }
    const actions = pair(group);
    const submit = AtlasUI.submit(actions, fresh ? region ? "创建区域" : "创建文字" : "应用修改", "primary");
    button(actions, "放弃修改", () => open(state.selection));
    const summary = add(parent, "div");
    function update() {
      const o = structuredClone(original);
      values.forEach(read => read(o));
      ui.draft = o;
      ui.error = "";
      try {
        if (!region && (!o.text.trim() || [...o.text].length > 500)) throw new Error("请输入 1 至 500 个字符");
        if (padding) o.vertices = geo.hull(ui.hull, padding.valueAsNumber, doc.galaxy);
        if (vertex) o.vertices[ui.vertex] = { x: vertex[0].valueAsNumber, y: vertex[1].valueAsNumber };
        if (!form.checkValidity()) throw new Error("请检查数值范围");
        if (region) {
          const error = geo.problem(o.vertices, doc.galaxy);
          if (error) throw new Error(error);
          const ids = geo.members(doc.galaxy, o.vertices);
          const info = geo.metrics(o.vertices), routes = AtlasEditor.groupStats(doc.galaxy, ids);
          summary.replaceChildren();
          stats(summary, [["顶点", o.vertices.length], ["面积", info.area.toFixed(2)], ["周长", info.perimeter.toFixed(2)],
            ["包含星系", ids.length], ["内部航线", routes.internal], ["对外航线", routes.external]]);
          if (count) count.textContent = "所选 " + ui.hull.length + " · 额外包含 " + (ids.length - ui.hull.length);
        }
        if (!fresh) art().update(o);
        controls();
      } catch (error) { ui.error = error.message; }
      report(ui.error || "应用后保存到当前星图");
      submit.disabled = Boolean(ui.error);
      editor.status();
    }
    form.oninput = update;
    form.onsubmit = e => { e.preventDefault(); ctx.apply(); };
    if (fresh) update();
    else submit.disabled = true;
    if (fresh) return;
    if (region) {
      const v = original.vertices, ids = geo.members(doc.galaxy, v);
      const { area, perimeter } = geo.metrics(v);
      const { internal, external } = AtlasEditor.groupStats(doc.galaxy, ids);
      stats(summary, [["顶点", v.length], ["面积", area.toFixed(2)], ["周长", perimeter.toFixed(2)],
        ["包含星系", ids.length], ["内部航线", internal], ["对外航线", external]]);
      if (!fresh) {
        action(parent, ui.edit ? "结束顶点编辑" : "编辑顶点", () => {
          ui.edit = !ui.edit;
          ui.vertex = null;
          render();
        }).disabled = disabled;
        action(parent, "选择区域内星系", () => editor.select(MapSelection.normalize(doc.galaxy, ids)));
      }
    } else if (!fresh) {
      action(parent, "绑定星系", () => open(state.selection, "bind")).disabled = disabled;
      if (original.anchor.type === "star") action(parent, "解除绑定", () =>
        execute({ type: "updateAnnotation", id: original.id, patch: {
          anchor: { type: "point", ...Drawing.point(original.anchor, doc.galaxy) },
        } })).disabled = disabled;
    }
    if (disabled) return;
    const row = pair(parent);
    for (const [direction, label] of [[1, "上移"], [-1, "下移"]])
      action(row, label, () => execute({ type: "moveDrawingObject", id: original.id, direction }));
    const bottom = pair(parent);
    action(bottom, "复制", () => {
      const copy = structuredClone(object());
      if (copy.anchor) {
        const key = copy.anchor.type === "star" ? "dy" : "y";
        copy.anchor[key] += 20;
      } else copy.name += " 副本";
      execute({ type: region ? "addRegion" : "addAnnotation", object: copy });
    });
    action(bottom, "删除", ctx.remove, "danger");
  }

  function gridOptions(parent) {
    const g = ui.grid;
    function option(p, title, key, type, min, max) {
      const fieldNode = field(p, title, g[key], type, min, max);
      fieldNode.oninput = () => {
        if (!fieldNode.checkValidity()) return;
        g[key] = type === "checkbox" ? fieldNode.checked : type === "number" ? fieldNode.valueAsNumber : fieldNode.value;
        ctx.grid();
      };
      return fieldNode;
    }
    const row = pair(parent);
    option(row, "网格 G", "visible", "checkbox");
    option(row, "吸附 ⇧G", "snap", "checkbox");
    option(parent, "显示坐标数字", "numbers", "checkbox");
    const step = option(parent, "间距 · 每五格加粗", "step", "number", 1, 1000);
    const list = add(parent, "datalist");
    list.id = "gridSteps";
    step.setAttribute("list", list.id);
    for (const n of [5, 10, 20, 25, 50, 100]) add(list, "option", n);
    const colors = pair(parent);
    option(colors, "颜色", "color", "color");
    option(colors, "不透明度 0–1", "opacity", "number", 0, 1);
    action(parent, "恢复默认", () => { ui.grid = MapGrid.defaults(); ctx.grid(); render(); });
    action(parent, "导出星图图片", ctx.exportMap, "primary");
  }
  return () => {
    panel.replaceChildren();
    const tools = section("绘制工具");
    const row = pair(tools);
    action(row, "文字 T", () => open(null, "text"));
    action(row, "多边形 P", () => open(null, "polygon"));
    const ids = MapSelection.ids(state.selection);
    action(tools, "框选生成区域" + (ids.length ? " · " + ids.length : ""), ctx.generate).disabled = !ids.length;
    if (ui.mode) button(tools, "取消操作", () => open(state.selection));
    add(tools, "div", "", "notice").id = "drawingError";
    const current = section("当前对象属性");
    if (ui.draft || object()) properties(current, ui.draft ?? object());
    else add(current, "p", "选择文字或区域进行编辑，双击区域调整顶点。");
    layers(section("图层与对象"));
    gridOptions(section("网格与导出"));
  };
};
