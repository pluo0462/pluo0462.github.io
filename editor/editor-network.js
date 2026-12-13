AtlasEditor.createNetwork = function (editor) {
  const { state, signal, inspector, app } = editor;
  const { el } = AtlasEditor;
  const { star, route } = MapSelection;
  const { element, button, stats } = inspector;
  const panel = el("network"), title = el("panelTitle");
  const { paint, line, viewChanged, colors } = AtlasEditor.createNetworkOverlay(editor);
  const analysis = () => NetworkAnalysis.analyze(editor.galaxy);
  const name = id => editor.galaxy.byId.get(id).system.name;
  const position = id => editor.galaxy.byId.get(id).position;
  const pair = ({ a, b }) => name(a) + " ↔ " + name(b);
  const areaName = i => "区域 " + String(i + 1).padStart(2, "0");
  const config = { scope: "star", strategy: "nearest", count: 3, radius: 100 };
  let worker, health, checkedGraph;
  function stop() {
    worker?.terminate();
    worker = null;
  }
  signal.addEventListener("abort", stop);
  function compute(task, args, target, done) {
    stop();
    const graph = editor.galaxy;
    const revision = app.doc.revision;
    const note = element(target, "p", "正在计算…");
    const job = worker = new Worker("editor/network-worker.js?v=4");
    job.onmessage = ({ data }) => {
      if (job !== worker || signal.aborted) return;
      stop();
      note.remove();
      if (graph !== editor.galaxy || revision !== app.doc.revision || !target.isConnected) return;
      if (data.error) element(target, "p", data.error, "notice");
      else done(data);
    };
    job.onerror = () => {
      if (job !== worker) return;
      stop();
      note.textContent = "计算失败，请重新生成预览";
    };
    const { stars, edges, neighbors, width, height } = graph;
    job.postMessage({ task, args, graph: {
      width, height, edges, neighbors, stars: stars.map(({ id, position }) => ({ id, position })),
    } });
  }
  function reset() {
    stop();
    state.preview = state.measurement = state.focusedComponent = null;
    if (checkedGraph !== editor.galaxy) checkedGraph = health = null;
  }
  function tab(network) {
    editor.drawing?.leave();
    state.panelTab = network ? "network" : "properties";
    el("propertiesTab").setAttribute("aria-pressed", String(!network));
    el("networkTab").setAttribute("aria-pressed", String(network));
    panel.hidden = !network;
    el("inspector").hidden = network;
  }
  function show(network) {
    reset();
    state.tool = "select";
    state.interaction = null;
    tab(network);
    editor.openPanel(true);
    editor.refresh();
  }
  el("propertiesTab").onclick = () => inspector.guard(() => show(false));
  el("networkTab").onclick = () => inspector.guard(() => show(true));
  function focus(ids) {
    editor.viewport.focus(ids.map(position));
  }
  function fitPreview(ids) {
    if (ids.length > 1) focus([...new Set(ids)]);
  }
  function locate(item) {
    const isStar = typeof item === "number";
    editor.select(isStar ? star(item) : route(item.a, item.b));
    focus(isStar ? [item] : [item.a, item.b]);
  }
  function section(parent, text, open = false) {
    const details = element(parent, "details");
    details.open = open;
    element(details, "summary", text);
    return element(details, "div", undefined, "net-body");
  }
  function page(parent, items, row) {
    const list = element(parent, "div", undefined, "net-list");
    const controls = element(parent, "div", undefined, "pages");
    function draw(start) {
      list.replaceChildren();
      controls.replaceChildren();
      items.slice(start, start + 50).forEach((item, i) => row(list, item, start + i));
      if (start) button(controls, "上一页", () => draw(start - 50));
      if (start + 50 < items.length) button(controls, "下一页", () => draw(start + 50));
      list.scrollTop = 0;
    }
    draw(0);
  }
  function objects(parent, label, items, format, action = locate) {
    if (!items.length) {
      element(parent, "span", label + " · 0", "muted");
      return;
    }
    const group = section(parent, label + " · " + items.length);
    page(group, items, (list, item) => button(list, format(item), () => action(item)));
  }

  function overview() {
    const a = analysis(), s = a.stats;
    title.textContent = "航线网络";
    const summary = section(panel, "网络概况", true);
    element(summary, "strong", !s.starCount ? "暂无星系" :
      s.componentCount === 1 ? "全部连通" : s.componentCount + " 个独立区域", "net-status");
    stats([["星系 / 航线", s.starCount + " / " + s.edgeCount], ["平均直连数量", s.averageDegree.toFixed(2)],
      ["独立环路", s.cycleRank], ["总长度", s.totalLength.toFixed(2)]], summary);
    const regions = section(summary, "连通区域 · " + s.componentCount);
    page(regions, a.components, (list, group, i) => {
      const row = button(list, areaName(i) + " · " + group.ids.length + " 星系 · " + group.edgeCount + " 航线", () => {
        state.focusedComponent = state.focusedComponent === i ? null : i;
        paint();
        if (state.focusedComponent === i) focus(group.ids);
        for (const b of list.children) b.classList.toggle("current", b === row && state.focusedComponent === i);
        repair.disabled = state.focusedComponent === null;
      });
      row.style.borderLeft = "3px solid " + colors[i % colors.length];
    });
    const repair = button(regions, "连接到其他区域", () => {
      const group = a.components[state.focusedComponent];
      startAuto(group.min, "repair", group.ids);
    });
    repair.disabled = true;
    if (s.componentCount < 2 || state.selection?.type === "stars") repair.hidden = true;
    const bridges = e => pair(e) + " · " + e.smaller + " / " + e.larger;
    objects(summary, "关键航线", a.bridges, bridges);
    objects(summary, "关键星系", [...a.articulationPoints], id => name(id) + " · 分为 " + a.parts.get(id) + " 区");
    objects(summary, "孤立星系", a.isolatedStars, name);

    const layers = section(panel, "分析图层", true);
    for (const [id, text] of [
      ["regions", "连通区域"], ["bridges", "关键航线"], ["points", "关键星系"],
      ["hubs", "交通枢纽"], ["isolated", "孤立星系"], ["leaves", "末端星系"], ["lengths", "航线距离"],
    ]) {
      const label = element(layers, "label", undefined, "layer-" + id);
      const input = element(label, "input");
      input.type = "checkbox";
      input.checked = state.layers.has(id);
      input.onchange = () => {
        if (input.checked) state.layers.add(id);
        else state.layers.delete(id);
        paint();
      };
      label.append(text);
    }
    button(layers, "全部关闭", () => {
      state.layers.clear();
      state.focusedComponent = null;
      repair.disabled = true;
      regions.querySelector(".current")?.classList.remove("current");
      for (const box of layers.querySelectorAll("input")) box.checked = false;
      paint();
    });

    const checks = section(panel, "星图检查");
    function report(results) {
      checks.replaceChildren();
      button(checks, "重新检查", run);
      if (results.errors.length) {
        for (const error of results.errors) element(checks, "p", error, "notice");
      } else element(checks, "strong", "数据结构正常", "net-status");
      element(checks, "span", s.componentCount > 1 ? "存在 " + s.componentCount + " 个独立区域" : "没有分离的区域");
      objects(checks, "孤立星系", a.isolatedStars, name);
      objects(checks, "距离过近（小于 30）", results.close, e => pair(e) + " · " + e.d.toFixed(2), e => {
        editor.select(star(e.a));
        focus([e.a, e.b]);
      });
      objects(checks, "超长航线（超过中位数 3 倍）", results.long, e => pair(e) + " · " + e.d.toFixed(2));
      objects(checks, "末端星系", a.leafStars, name);
      objects(checks, "交通枢纽", a.hubs, id => name(id) + " · " + editor.galaxy.neighbors[id].length + " 条");
      objects(checks, "关键航线", a.bridges, bridges);
      objects(checks, "关键星系", [...a.articulationPoints], name);
    }
    function run() {
      checks.replaceChildren();
      compute("checkHealth", [], checks, results => {
        health = results;
        checkedGraph = editor.galaxy;
        report(results);
      });
    }
    if (checkedGraph === editor.galaxy) report(health);
    else button(checks, "检查星图", run);
    const automatic = section(panel, "自动连接", true);
    if (state.selection?.type === "stars") element(automatic, "p", "请先选择单个星系或清空多选。");
    else button(automatic, "配置自动连接", () => editor.tool("auto"), "primary");
  }

  function submit(command) {
    command.deleteNotes = Boolean(panel.querySelector(".delete-annotations")?.checked);
    const p = state.preview;
    if (!p || p.revision !== app.doc.revision) {
      show(true);
      editor.hint("星图已更新，请重新预览");
      return;
    }
    const apply = () => {
      if (state.preview !== p || p.revision !== app.doc.revision) return;
      if (!editor.execute(command)) editor.app.message(el("editHint").textContent);
    };
    if (command.addEdges?.length > 500)
      inspector.confirm("确认新增 " + command.addEdges.length + " 条航线？", ["此操作可一次撤销。"],
        [["取消"], ["确认批量添加", apply, "primary"]]);
    else apply();
  }
  function preview(data) {
    state.preview = { revision: app.doc.revision, ...data };
    paint();
  }
  function cancel() {
    editor.select(state.selection);
  }
  function displayBatch(parent, data, base) {
    const { count, length, regions, edges } = data;
    const before = analysis().components.length;
    preview({ ...base, addEdges: edges });
    if (!base.groups && edges.length) fitPreview(edges.flatMap(e => [e.a, e.b]));
    stats([["预计新增", count + " 条"], ["新增总长度", length.toFixed(2)], ["连通区域", before + " → " + regions]], parent);
    if (count > NetworkAnalysis.limit) {
      if (base.originId == null) editor.viewport.fit();
      element(parent, "p", "超过单次 5000 条上限，请缩小范围或减少连接数量。", "notice");
      return;
    }
    if (!count) {
      element(parent, "p", "当前条件下没有需要新增的航线。");
      return;
    }
    const starRemoval = base.removeStarId != null;
    button(parent, starRemoval ? "确认删除并重连" : "确认添加", () => submit(starRemoval ?
      { type: "removeStarAndReconnect", id: base.removeStarId, addEdges: edges } :
      { type: "editRoutes", addEdges: edges }), "primary");
    page(parent, edges, (list, e) => button(list, pair(e) + " · " + e.d.toFixed(2), () => focus([e.a, e.b])));
  }
  function startAuto(id, strategy = "nearest", group = null) {
    Object.assign(config, { originId: id, scope: "star", strategy, group });
    editor.tool("auto", id, true);
  }
  function origin(id) {
    config.group = null;
    config.originId = id;
    config.scope = "star";
    if (config.strategy === "mst") config.strategy = "nearest";
    editor.tool("auto", id, true);
  }
  function automatic() {
    title.textContent = "自动连接";
    function choice(text, field, entries) {
      const label = element(panel, "label", text);
      const select = element(label, "select");
      for (const [value, caption] of entries) select.add(new Option(caption, value));
      select.value = config[field];
      select.onchange = () => {
        config[field] = select.value;
        config.group = null;
        if (config.scope === "star" && config.strategy === "mst") config.strategy = "nearest";
        render();
      };
    }
    const all = config.scope === "galaxy";
    choice("作用范围", "scope", [["star", "当前星系"], ["galaxy", "整张星图"]]);
    if (!all) element(panel, "strong", config.group ? "当前区域 · " + config.group.length + " 个星系" :
      config.originId == null ? "请点选或搜索目标星系" : "目标 · " + name(config.originId));
    const strategies = [["nearest", "最近邻连接"], ["radius", "范围连接"], ["repair", "自动补全"]];
    if (all) strategies.push(["mst", "最小生成树"]);
    choice("连接策略", "strategy", strategies);
    const descriptions = {
      nearest: all ? "每个星系分别寻找最近的未连接星系，再合并重复航线。" : "只计算尚未直连的邻近星系。",
      radius: "连接半径以内的星系，包含恰好位于边界上的目标。",
      mst: "补齐几何最小生成树中缺失的航线，已连通的星图也可能新增航线。",
      repair: all ? "用最少的新增航线连通全部区域，并使新增总长度最短。" :
        config.group ? "从当前区域中选择最短的跨区域连接。" : "从目标星系连接最近的其他区域。",
    };
    element(panel, "p", descriptions[config.strategy]);
    const nearest = config.strategy === "nearest";
    const field = nearest ? "count" : "radius";
    if (nearest || config.strategy === "radius") {
      const label = element(panel, "label", nearest ? "新增航线数量（1–20）" : "连接半径（地图单位）");
      const input = element(label, "input");
      input.type = "number";
      input.value = Number.isFinite(config[field]) ? config[field] : "";
      input.step = nearest ? "1" : "any";
      input.min = nearest ? "1" : "0";
      if (nearest) input.max = "20";
      input.oninput = () => {
        config[field] = input.valueAsNumber;
        invalidate();
      };
      input.onkeydown = e => { if (e.key === "Enter") generate.click(); };
    }
    element(panel, "small", "保留已有航线 · 确认后可一次撤销");
    const actions = element(panel, "div", undefined, "pair");
    const generate = button(actions, "生成预览", () => {
      invalidate();
      const base = state.preview;
      compute("suggestConnections", [config], output, data => displayBatch(output, data, base));
    });
    button(actions, "取消", cancel);
    const output = element(panel, "div", undefined, "net-body");
    function invalidate() {
      stop();
      output.replaceChildren();
      generate.disabled = !all && config.originId == null;
      const radius = config.strategy === "radius" && config.radius > 0 ? config.radius : null;
      preview({ originId: all ? null : config.originId, radius });
    }
    invalidate();
  }

  function removal(recommend = false) {
    const s = state.selection;
    if (!s || s.type === "stars" || !["select", "box", "pan"].includes(state.tool)) return;
    editor.tool("impact");
    const g = editor.galaxy, isStar = s.type === "star";
    const { groups, path } = isStar ? NetworkAnalysis.previewStarRemoval(g, s.id) :
      NetworkAnalysis.previewRouteRemoval(g, s.a, s.b);
    const removeEdges = isStar ? g.neighbors[s.id].map(b => ({ a: s.id, b })) : [s];
    const base = { removeEdges, cutKeys: new Set(removeEdges.map(e => NetworkAnalysis.key(e.a, e.b))),
      removeStarId: isStar ? s.id : null, path, groups: groups.length > 1 ? groups : null };
    preview(base);
    if (base.groups) fitPreview(groups.flatMap(group => group.ids).concat(isStar ? [s.id] : []));
    else if (path) fitPreview(path);
    else fitPreview([s.id, ...g.neighbors[s.id]]);
    element(panel, "strong", isStar ? "删除「" + name(s.id) + "」" : pair(s));
    if (isStar) {
      inspector.bindings(panel, [s.id]);
      const affected = section(panel, "同时移除 " + removeEdges.length + " 条直连航线");
      page(affected, removeEdges, (list, e) => element(list, "span", pair(e)));
    }
    if (groups.length > 1) {
      element(panel, "p", "所属区域将分为 " + groups.length + " 个区域", "notice");
      groups.forEach((group, i) => {
        const row = button(panel, areaName(i) + " · " + group.ids.length + " 个星系", () => focus(group.ids));
        row.style.borderLeft = "3px solid " + colors[i % colors.length];
      });
    } else if (isStar) {
      element(panel, "p", groups.length ? "移除后，其余星系仍然连通。" : "此独立区域将消失。");
    } else {
      element(panel, "strong", "断开后仍可抵达 · 1 → " + (path.length - 1) + " 跳", "net-status");
      element(panel, "p", path.map(name).join(" → "));
    }
    const alternatives = element(panel, "div", undefined, "net-body");
    if (groups.length > 1) {
      const suggest = button(alternatives, isStar ? "预览重新连接" : "寻找替代航线", () => {
        alternatives.replaceChildren();
        if (isStar) {
          compute("reconnect", [s.id], alternatives, data => displayBatch(alternatives, data, base));
          return;
        }
        compute("suggestAlternatives", [s.a, s.b, 5], alternatives, candidates => {
          if (!candidates.length) return element(alternatives, "p", "没有可用的替代连接");
          element(alternatives, "b", "替代航线 · 由近到远");
          const list = element(alternatives, "div", undefined, "net-list");
          for (const e of candidates) {
            const row = button(list, pair(e) + " · " + e.d.toFixed(2), () => {
              for (const item of list.children) item.setAttribute("aria-pressed", String(item === row));
              preview({ ...base, addEdges: [e] });
              fitPreview([s.a, s.b, e.a, e.b]);
            });
          }
          list.firstChild.click();
          element(alternatives, "span", "移除 1 条 · 新增 1 条 · 保持 " + analysis().components.length + " 区");
          button(alternatives, "确认替换", () =>
            submit({ type: "editRoutes", removeEdges, addEdges: state.preview.addEdges }), "primary");
        });
      });
      if (recommend) suggest.click();
    }
    button(panel, isStar ? "确认删除" : groups.length > 1 ? "仍然断开" : "确认断开",
      () => submit({ ...s, type: isStar ? "removeStar" : "removeRoute" }), "danger");
    button(panel, "取消", cancel);
  }
  function direct(a, b, d) {
    editor.tool("impact");
    const addEdges = [{ a, b }];
    title.textContent = "直连预览";
    preview({ addEdges });
    focus([a, b]);
    element(panel, "p", pair({ a, b }) + " · " + d.toFixed(2));
    button(panel, "确认添加", () => submit({ type: "editRoutes", addEdges }), "primary");
    button(panel, "取消", cancel);
  }
  function render() {
    stop();
    paint();
    if (state.panelTab !== "network") return;
    panel.replaceChildren();
    el("panel").scrollTop = 0;
    if (state.tool === "measure") {
      title.textContent = "距离测量";
      editor.measure.render(panel);
    } else if (state.tool === "auto") automatic();
    else if (state.tool === "impact") title.textContent = "移除影响预览";
    else overview();
  }
  return { tab, render, reset, paint, line, viewChanged, removal, origin, direct, cancel,
    initAuto(id) { Object.assign(config, { originId: id, scope: "star", strategy: "nearest", group: null }); } };
};
