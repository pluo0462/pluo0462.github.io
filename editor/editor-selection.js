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
