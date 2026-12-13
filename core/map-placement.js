const MapPlacement = (() => {
  const spacing = 30, epsilon = 1e-9;
  function inside(galaxy, x, y) {
    return Number.isFinite(x) && Number.isFinite(y) &&
      x >= 0 && x <= galaxy.width && y >= 0 && y <= galaxy.height;
  }

  function checkPosition(galaxy, point, id) {
    const { x, y } = point;
    if (!inside(galaxy, x, y))
      return { error: "请输入星域范围内的有效坐标" };
    let near = false;
    for (const node of galaxy.stars) {
      if (node.id === id) continue;
      const d = SpatialGeometry.distance(point, node.position);
      if (d < epsilon) return { error: "不能与已有星系重合" };
      if (d < spacing) near = true;
    }
    return { warning: near ? "与附近星系相距不足 30 个地图单位" : "" };
  }

  // 网格只在手势开始时创建，组内点一起移动，按最终位置判定冲突。
  function prepareMove(galaxy, ids) {
    const selected = new Set(ids);
    const grid = new Map();
    const key = (x, y) => x + ":" + y;
    function insert(table, id, point) {
      const k = key(Math.floor(point.x / spacing), Math.floor(point.y / spacing));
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
        if (!inside(galaxy, x, y)) {
          invalid.add(id);
          error = "部分星系越界，请调整偏移量";
          continue;
        }
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const k = key(Math.floor(x / spacing) + i, Math.floor(y / spacing) + j);
          for (const table of [grid, moved]) {
            const nearby = table.get(k);
            if (!nearby) continue;
            for (const other of nearby) {
              const d = SpatialGeometry.distance(point, other.point);
              if (d < spacing) warning = "部分星系间距不足 30 个地图单位";
              if (d < epsilon) {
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
  }

  return { checkPosition, prepareMove };
})();
