const MapCommands = (() => {
  // 在创建历史记录前校验整批变更，保留原边的方向和顺序供撤销使用。
  function editRoutes(galaxy, record, command) {
    const { byId, edges } = galaxy;
    const { key, maxAdditions } = RouteRules;
    const { before, after } = record;
    const { addEdges = [], removeEdges = [] } = command;
    const removing = command.type === "removeStarAndReconnect";
    const removed = removing ? command.id : null;
    if (removing && !byId.has(removed)) throw new Error("找不到该恒星系");
    if (addEdges.length > maxAdditions) throw new Error("单次最多新增 " + maxAdditions + " 条航线");
    const keys = new Set(edges.map(e => key(e.a, e.b)));
    const cuts = new Set();
    for (const { a, b } of removeEdges) {
      const k = key(a, b);
      if (removing || !keys.has(k) || cuts.has(k) || !byId.has(a) || !byId.has(b))
        throw new Error("待删除航线无效");
      cuts.add(k);
    }
    if (removing) {
      before.node = byId.get(removed);
      record.index = galaxy.stars.indexOf(before.node);
    }
    edges.forEach((edge, index) => {
      if (edge.a === removed || edge.b === removed || cuts.has(key(edge.a, edge.b)))
        before.edges.push({ index, edge });
    });
    for (const { a, b } of addEdges) {
      if (!byId.has(a) || !byId.has(b) || a === b || a === removed || b === removed)
        throw new Error("新增航线的端点无效");
      const k = key(a, b);
      if (keys.has(k)) throw new Error("存在重复航线");
      keys.add(k);
      after.edges.push({ index: edges.length - before.edges.length + after.edges.length,
        edge: { a: Math.min(a, b), b: Math.max(a, b) } });
    }
    if (!removing && !addEdges.length && !cuts.size) return null;
    if (addEdges.length === 1) after.selection = MapSelection.route(addEdges[0].a, addEdges[0].b);
    else if (!removing && !cuts.size) after.selection = before.selection;
    record.label = (removing ? "删除「" + before.node.system.name + "」 · " : "") +
      "移除 " + before.edges.length + " 条，新增 " + addEdges.length + " 条航线";
    return record;
  }

  // 只保留变动的记录及原顺序，避免为每一步历史复制整张星图。
  function command(galaxy, seed, selection, input) {
    const { stars, edges, byId, nextId } = galaxy;
    const { type, id, position } = input;
    const { star, route } = MapSelection;
    const before = { selection, edges: [] };
    const after = { selection: null, edges: [] };
    const record = { type, before, after };
    if (["moveStars", "removeStars", "updateNotes"].includes(type))
      return batch(galaxy, record, input);
    if (type === "editRoutes" || type === "removeStarAndReconnect")
      return editRoutes(galaxy, record, input);
    if (type === "addRoute" || type === "removeRoute") {
      const pair = route(input.a, input.b);
      const { a, b } = pair;
      if (!byId.has(a) || !byId.has(b) || a === b) throw new Error("请选择两个不同的星系");
      const index = edges.findIndex(e => (e.a === a && e.b === b) || (e.a === b && e.b === a));
      const names = byId.get(a).system.name + " ↔ " + byId.get(b).system.name;
      if (type === "addRoute") {
        if (index >= 0) throw new Error("这两个星系已有直连航线");
        after.edges.push({ index: edges.length, edge: { a, b } });
        after.selection = pair;
        record.label = "连接 " + names;
      } else {
        if (index < 0) throw new Error("找不到这条航线");
        before.edges.push({ index, edge: edges[index] });
        record.label = "断开 " + names;
      }
      return record;
    }

    const node = byId.get(id);
    if (type !== "addStar") {
      if (!node) throw new Error("找不到该恒星系");
      before.node = node;
      record.index = stars.indexOf(node);
    }
    if (type === "removeStar") {
      edges.forEach((edge, index) => {
        if (edge.a === id || edge.b === id) before.edges.push({ index, edge });
      });
      record.label = "删除「" + node.system.name + "」";
      return record;
    }
    const name = (type === "updateSystem" ? input.system.name : input.name ?? node?.system.name ?? "").trim();
    if (!name) throw new Error("请输入恒星系名称");
    if (stars.some(s => s.id !== id && s.system.name === name)) throw new Error("该名称已被使用");
    if (type === "updateSystem") {
      const fields = validateSystemBodies(input.system);
      if (fields.planets.length > Math.max(orbitLimits.count, node.system.planets.length))
        throw new Error("行星已达上限");
      if (fields.nextPlanetId < node.system.nextPlanetId) throw new Error("不能回退行星编号");
      if (fields.nextBeltId < node.system.nextBeltId) throw new Error("不能回退小行星带编号");
      fields.primaryStar.hot = node.system.primaryStar.hot;
      const system = new StarSystem({ ...node.system, ...fields, name });
      if (JSON.stringify(system) === JSON.stringify(node.system)) return null;
      after.node = new SystemNode(system, node.position, node.note);
      after.selection = star(id);
      record.label = "编辑恒星系「" + name + "」";
      return record;
    }
    const note = input.note === undefined ? node?.note ?? "" : input.note;
    if (typeof note !== "string" || [...note].length > 2000) throw new Error("备注最多 2000 字");
    const check = MapPlacement.checkPosition(galaxy, position, id);
    if (check.error) throw new Error(check.error);
    if (type === "addStar") {
      if (!Number.isSafeInteger(nextId + 1)) throw new Error("星系编号已达到上限");
      record.index = stars.length;
      after.node = new SystemNode(StarSystem.create(seed, nextId, name), position, note);
      record.label = "添加「" + name + "」";
    } else if (type === "updateStar" || type === "moveStar") {
      if (note === (node.note ?? "") && name === node.system.name && SpatialGeometry.distance(position, node.position) < 1e-9) return null;
      const system = name === node.system.name ? node.system : new StarSystem({ ...node.system, name });
      // 星系改名会改变未命名天体的显示名称，需和导入时一样检查重名。
      if (system !== node.system) validateSystemBodies(system);
      after.node = new SystemNode(system, position, note);
      record.label = (type === "moveStar" ? "移动" : "修改") + "「" + name + "」";
    } else throw new Error("未知编辑操作");
    after.selection = star(after.node.id);
    return record;
  }

  function batch(galaxy, record, { ids, type, delta, mode, text }) {
    const group = new Set(ids);
    if (!group.size || group.size !== ids.length || ids.some(id => !galaxy.byId.has(id)))
      throw new Error("请选择有效的星系");
    const { before, after } = record;
    before.nodes = [];
    after.nodes = [];
    let move;
    if (type === "moveStars") {
      move = MapPlacement.prepareMove(galaxy, ids)(delta);
      if (move.error) throw new Error(move.error);
      if (Math.hypot(delta.x, delta.y) < 1e-9) return null;
    } else if (type === "updateNotes") {
      if (!["append", "replace", "clear"].includes(mode) ||
          (mode !== "clear" && (typeof text !== "string" || !text.trim())))
        throw new Error("请输入有效的备注");
    }
    galaxy.stars.forEach((node, index) => {
      if (!group.has(node.id)) return;
      if (type !== "removeStars") {
        const original = node.note ?? "";
        let note = original;
        if (type === "updateNotes") {
          note = mode === "clear" ? "" : mode === "append" && original ? original + "\n" + text : text;
          if ([...note].length > 2000) throw new Error("「" + node.system.name + "」备注超过 2000 字");
        }
        const position = move?.positions.get(node.id) ?? node.position;
        if (note === original && position.x === node.position.x && position.y === node.position.y) return;
        after.nodes.push({ index, node: new SystemNode(node.system, position, note) });
      }
      before.nodes.push({ index, node });
    });
    if (!before.nodes.length) return null;
    if (type === "removeStars") {
      galaxy.edges.forEach((edge, index) => {
        if (group.has(edge.a) || group.has(edge.b)) before.edges.push({ index, edge });
      });
    } else after.selection = MapSelection.normalize(galaxy, ids);
    record.label = (move ? "移动 " : type === "removeStars" ? "删除 " : "修改备注 · ") + before.nodes.length + " 个星系";
    return record;
  }

  function mergeChanges(items, from, to, field) {
    if (!from.length && !to.length) return items;
    const removed = new Set(from.map(change => change.index));
    const kept = items.filter((_, i) => !removed.has(i));
    let i = 0, j = 0;
    return Array.from({ length: kept.length + to.length }, (_, index) =>
      to[j]?.index === index ? to[j++][field] : kept[i++]);
  }

  function applyRecord(galaxy, record, undo) {
    const from = undo ? record.after : record.before;
    const to = undo ? record.before : record.after;
    if (from.nodes) return {
      stars: mergeChanges(galaxy.stars, from.nodes, to.nodes, "node"),
      edges: mergeChanges(galaxy.edges, from.edges, to.edges, "edge"),
      nextId: galaxy.nextId, selection: to.selection,
    };
    const stars = galaxy.stars.slice();
    const edges = galaxy.edges.slice();
    if (from.node) stars.splice(record.index, 1);
    if (to.node) stars.splice(record.index, 0, to.node);
    for (let i = from.edges.length - 1; i >= 0; i--) edges.splice(from.edges[i].index, 1);
    for (const { index, edge } of to.edges) edges.splice(index, 0, edge);
    return {
      stars, edges, selection: to.selection,
      nextId: Math.max(galaxy.nextId, to.node ? to.node.id + 1 : 0),
    };
  }

  return { command, applyRecord };
})();
