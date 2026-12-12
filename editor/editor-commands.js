AtlasEditor.checkPosition = function (galaxy, point, id) {
  const { x, y } = point;
  if (!Number.isFinite(x) || !Number.isFinite(y) ||
      x < 0 || x > galaxy.width || y < 0 || y > galaxy.height)
    return { error: "请输入星域范围内的有效坐标" };
  let near = false;
  for (const node of galaxy.stars) {
    if (node.id === id) continue;
    const d = AtlasEditor.distance(point, node.position);
    if (d < 1e-9) return { error: "不能与已有星系重合" };
    if (d < 30) near = true;
  }
  return { warning: near ? "与附近星系相距不足 30 个地图单位" : "" };
};

// 只保留变动的记录及原顺序，避免为每一步历史复制整张星图。
AtlasEditor.command = function (galaxy, seed, selection, command) {
  const { stars, edges, byId, nextId } = galaxy;
  const { type, id, position } = command;
  const { star, route } = AtlasEditor;
  const before = { selection, edges: [] };
  const after = { selection: null, edges: [] };
  const record = { type, before, after };
  if (type === "addRoute" || type === "removeRoute") {
    const pair = route(command.a, command.b);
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
  const name = (type === "updateSystem" ? command.system.name : command.name ?? node?.system.name ?? "").trim();
  if (!name) throw new Error("请输入恒星系名称");
  if (stars.some(s => s.id !== id && s.system.name === name)) throw new Error("该名称已被使用");
  if (type === "updateSystem") {
    const fields = validateSystemBodies(command.system);
    if (fields.planets.length > Math.max(orbitLimits.count, node.system.planets.length))
      throw new Error("行星已达上限");
    if (fields.nextPlanetId < node.system.nextPlanetId) throw new Error("不能回退行星编号");
    if (fields.nextBeltId < node.system.nextBeltId) throw new Error("不能回退小行星带编号");
    fields.primaryStar.hot = node.system.primaryStar.hot;
    const system = new StarSystem({ ...node.system, ...fields, name });
    if (JSON.stringify(system) === JSON.stringify(node.system)) return null;
    after.node = new SystemNode(system, node.position);
    after.selection = star(id);
    record.label = "编辑恒星系「" + name + "」";
    return record;
  }
  const check = AtlasEditor.checkPosition(galaxy, position, id);
  if (check.error) throw new Error(check.error);
  if (type === "addStar") {
    if (!Number.isSafeInteger(nextId + 1)) throw new Error("星系编号已达到上限");
    record.index = stars.length;
    after.node = new SystemNode(StarSystem.create(seed, nextId, name), position);
    record.label = "添加「" + name + "」";
  } else if (type === "updateStar" || type === "moveStar") {
    if (name === node.system.name && AtlasEditor.distance(position, node.position) < 1e-9) return null;
    const system = name === node.system.name ? node.system : new StarSystem({ ...node.system, name });
    after.node = new SystemNode(system, position);
    record.label = (type === "moveStar" ? "移动" : "修改") + "「" + name + "」";
  } else throw new Error("未知编辑操作");
  after.selection = star(after.node.id);
  return record;
};

AtlasEditor.applyRecord = function (galaxy, record, undo) {
  const from = undo ? record.after : record.before;
  const to = undo ? record.before : record.after;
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
};
