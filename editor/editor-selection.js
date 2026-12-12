AtlasEditor.ids = s => s?.type === "stars" ? s.ids : s?.type === "star" ? [s.id] : [];

AtlasEditor.normalizeSelection = function (galaxy, values) {
  const ids = [...new Set(values)].filter(id => galaxy.byId.has(id)).sort((a, b) => a - b);
  if (ids.length < 2) return ids.length ? AtlasEditor.star(ids[0]) : null;
  return { type: "stars", ids };
};

AtlasEditor.bounds = function (points) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
};

AtlasEditor.inBox = function (galaxy, { left, right, top, bottom }) {
  return galaxy.stars.filter(({ position: { x, y } }) =>
    x >= left && x <= right && y >= top && y <= bottom).map(node => node.id);
};

AtlasEditor.groupStats = function (galaxy, ids) {
  const group = new Set(ids);
  let internal = 0, external = 0;
  for (const { a, b } of galaxy.edges) {
    if (group.has(a) && group.has(b)) internal++;
    else if (group.has(a) || group.has(b)) external++;
  }
  return { internal, external };
};

// 每个原分区单独统计剩余部分，避免把原本孤立的星系算作本次切断。
AtlasEditor.removalImpact = function (galaxy, ids) {
  const removed = new Set(ids);
  const affected = [];
  for (const [index, group] of NetworkAnalysis.analyze(galaxy).components.entries()) {
    if (!group.ids.some(id => removed.has(id))) continue;
    const remaining = new Set(group.ids.filter(id => !removed.has(id)));
    const sizes = [];
    for (const start of remaining) {
      const queue = [start];
      remaining.delete(start);
      for (const id of queue) {
        for (const other of galaxy.neighbors[id]) if (remaining.delete(other)) queue.push(other);
      }
      sizes.push(queue.length);
    }
    affected.push({ index, sizes });
  }
  return affected;
};

// 网格只在手势开始时创建，组内点一起移动，按最终位置判定冲突。
AtlasEditor.prepareMove = function (galaxy, ids) {
  const selected = new Set(ids);
  const grid = new Map();
  const key = (x, y) => x + ":" + y;
  function insert(table, id, point) {
    const k = key(Math.floor(point.x / 30), Math.floor(point.y / 30));
    if (!table.has(k)) table.set(k, []);
    table.get(k).push({ id, point });
  }
  for (const node of galaxy.stars) if (!selected.has(node.id)) insert(grid, node.id, node.position);
  return delta => {
    const moved = new Map(), positions = new Map(), invalid = new Set();
    let error = "", warning = "";
    for (const id of ids) {
      const p = galaxy.byId.get(id).position;
      const x = p.x + delta.x, y = p.y + delta.y;
      const point = { x, y };
      positions.set(id, point);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > galaxy.width || y > galaxy.height) {
        invalid.add(id);
        error = "部分星系越界，请调整偏移量";
        continue;
      }
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const k = key(Math.floor(x / 30) + i, Math.floor(y / 30) + j);
        for (const table of [grid, moved]) {
          const nearby = table.get(k);
          if (!nearby) continue;
          for (const other of nearby) {
            const d = AtlasEditor.distance(point, other.point);
            if (d < 30) warning = "部分星系间距不足 30 个地图单位";
            if (d < 1e-9) {
              invalid.add(id);
              if (selected.has(other.id)) invalid.add(other.id);
              error = "移动后星系重合";
            }
          }
        }
      }
      insert(moved, id, point);
    }
    return { positions, invalid, error, warning };
  };
};

AtlasEditor.batch = function (galaxy, record, { ids, type, delta, mode, text }) {
  const group = new Set(ids);
  if (!group.size || group.size !== ids.length || ids.some(id => !galaxy.byId.has(id)))
    throw new Error("请选择有效的星系");
  const { before, after } = record;
  before.nodes = [];
  after.nodes = [];
  let move;
  if (type === "moveStars") {
    move = AtlasEditor.prepareMove(galaxy, ids)(delta);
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
  } else after.selection = AtlasEditor.normalizeSelection(galaxy, ids);
  record.label = (move ? "移动 " : type === "removeStars" ? "删除 " : "修改备注 · ") + before.nodes.length + " 个星系";
  return record;
};

AtlasEditor.mergeChanges = function (items, from, to, field) {
  if (!from.length && !to.length) return items;
  const removed = new Set(from.map(change => change.index));
  const kept = items.filter((_, i) => !removed.has(i));
  let i = 0, j = 0;
  return Array.from({ length: kept.length + to.length }, (_, index) =>
    to[j]?.index === index ? to[j++][field] : kept[i++]);
};
