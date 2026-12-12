// 每次编辑都会生成新的星图索引，旧索引的分析结果可随之回收。
const NetworkAnalysis = (() => {
  const cache = new WeakMap();
  const shortest = typeof module === "undefined" ? shortestPath : require("../galaxy").shortestPath;
  const key = (a, b) => Math.min(a, b) + ":" + Math.max(a, b);
  const compare = (a, b) => a.d - b.d || a.a - b.a || a.b - b.b;
  const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const limit = 5000;
  function edge(g, a, b) {
    return { a: Math.min(a, b), b: Math.max(a, b), d: distance(g.byId.get(a).position, g.byId.get(b).position) };
  }

  function componentsOf(ids, neighbors) {
    const seen = new Set(), groups = [];
    for (const start of ids) {
      if (seen.has(start)) continue;
      const members = [start];
      seen.add(start);
      let degree = 0, min = start;
      for (let i = 0; i < members.length; i++) {
        const id = members[i];
        min = Math.min(min, id);
        degree += neighbors[id].length;
        for (const next of neighbors[id]) {
          if (seen.has(next)) continue;
          seen.add(next);
          members.push(next);
        }
      }
      groups.push({ ids: members, min, edgeCount: degree / 2 });
    }
    return groups.sort((a, b) => b.ids.length - a.ids.length || a.min - b.min);
  }

  function analyze(g) {
    if (cache.has(g)) return cache.get(g);
    const { neighbors, stars, edges } = g;
    const components = componentsOf(g.byId.keys(), neighbors);
    const componentById = new Map(), bridges = [], articulationPoints = new Set();
    const isolatedStars = [], leafStars = [], hubs = [], parts = new Map();
    const visited = new Map();
    let time = 0;
    function enter(id, parent) {
      const frame = { id, parent, index: 0, children: 0, size: 1, splits: 0, time: ++time, low: time };
      visited.set(id, frame);
      return frame;
    }
    // 用显式栈回溯 DFS 子树，同时计算桥两侧规模和割点移除后的分区数。
    components.forEach(({ ids }, index) => {
      for (const id of ids) {
        componentById.set(id, index);
        const degree = neighbors[id].length;
        if (!degree) isolatedStars.push(id);
        if (degree === 1) leafStars.push(id);
        if (degree >= 5) hubs.push(id);
      }
      const stack = [enter(ids[0], null)];
      while (stack.length) {
        const f = stack.at(-1), { id, parent } = f;
        if (f.index < neighbors[id].length) {
          const next = neighbors[id][f.index++];
          if (next === parent?.id) continue;
          if (visited.has(next)) f.low = Math.min(f.low, visited.get(next).time);
          else {
            f.children++;
            stack.push(enter(next, f));
          }
          continue;
        }
        stack.pop();
        const count = parent ? 1 + f.splits : f.children;
        parts.set(id, count);
        if (count > 1) articulationPoints.add(id);
        if (!parent) continue;
        parent.low = Math.min(parent.low, f.low);
        parent.size += f.size;
        if (f.low >= parent.time) parent.splits++;
        if (f.low > parent.time) {
          const smaller = Math.min(f.size, ids.length - f.size);
          bridges.push({ ...edge(g, id, parent.id), smaller, larger: ids.length - smaller });
        }
      }
    });
    bridges.sort((a, b) => b.smaller - a.smaller || a.a - b.a || a.b - b.b);
    const bridgeByKey = new Map(bridges.map(e => [key(e.a, e.b), e]));
    const stats = {
      starCount: stars.length, edgeCount: edges.length, componentCount: components.length,
      bridgeCount: bridges.length, articulationCount: articulationPoints.size,
      cycleRank: edges.length - stars.length + components.length,
      averageDegree: stars.length ? 2 * edges.length / stars.length : 0,
      totalLength: edges.reduce((sum, e) => sum + e.d, 0),
    };
    const result = { components, componentById, bridges, bridgeByKey, articulationPoints, parts,
      isolatedStars, leafStars, hubs, stats };
    cache.set(g, result);
    return result;
  }

  function removal(g, a, b) {
    const { components, componentById } = analyze(g);
    const ids = components[componentById.get(a)].ids;
    const neighbors = Object.create(g.neighbors);
    if (b === undefined) {
      for (const id of neighbors[a]) neighbors[id] = neighbors[id].filter(n => n !== a);
      return { groups: componentsOf(ids.filter(id => id !== a), neighbors) };
    }
    if (!neighbors[a].includes(b)) throw new Error("找不到这条航线");
    neighbors[a] = neighbors[a].filter(n => n !== b);
    neighbors[b] = neighbors[b].filter(n => n !== a);
    return { groups: componentsOf(ids, neighbors), path: shortest(neighbors, a, b) };
  }
  function suggestAlternatives(g, a, b, count = 5) {
    const { groups } = removal(g, a, b);
    const best = [];
    if (groups.length !== 2) return best;
    for (const i of groups[0].ids) for (const j of groups[1].ids) {
      if ((i === a && j === b) || (i === b && j === a)) continue;
      const candidate = edge(g, i, j);
      if (best.length === count && compare(candidate, best.at(-1)) >= 0) continue;
      best.push(candidate);
      best.sort(compare);
      if (best.length > count) best.pop();
    }
    return best;
  }

  // 稠密图 Prim。修复模式将一个连通区域整体并入树，几何模式每组只有一个星系。
  function spanning(g, groups) {
    if (groups.length < 2) return [];
    const remaining = new Set(groups);
    const best = new Map(), result = [];
    let current = groups.reduce((a, b) => a.min < b.min ? a : b);
    while (remaining.delete(current) && remaining.size) {
      let target, chosen;
      for (const group of remaining) {
        let candidate = best.get(group);
        for (const a of current.ids) for (const b of group.ids) {
          const e = edge(g, a, b);
          if (!candidate || compare(e, candidate) < 0) candidate = e;
        }
        best.set(group, candidate);
        if (!chosen || compare(candidate, chosen) < 0) {
          chosen = candidate;
          target = group;
        }
      }
      result.push(chosen);
      current = target;
    }
    return result;
  }

  function suggestConnections(g, options, visitRadiusEdge) {
    const { scope, strategy, originId, count = 3, radius = 100 } = options;
    const all = scope === "galaxy";
    if (!all && (scope !== "star" || !g.byId.has(originId))) throw new Error("请先选择目标星系");
    const { components, componentById } = analyze(g);
    if (strategy === "repair") {
      if (all) return spanning(g, components);
      let best;
      for (const source of options.group ?? [originId]) for (const id of g.byId.keys()) {
        if (componentById.get(id) === componentById.get(originId)) continue;
        const e = edge(g, source, id);
        if (!best || compare(e, best) < 0) best = e;
      }
      return best ? [best] : [];
    }
    if (strategy === "mst" && all) {
      return spanning(g, g.stars.map(({ id }) => ({ ids: [id], min: id })))
        .filter(e => !g.neighbors[e.a].includes(e.b));
    }
    const nearest = strategy === "nearest";
    if (!nearest && strategy !== "radius") throw new Error("请选择可用的连接策略");
    if (nearest && (!Number.isInteger(count) || count < 1 || count > 20))
      throw new Error("新增数量必须是 1 到 20 的整数");
    if (!nearest && (!Number.isFinite(radius) || radius <= 0)) throw new Error("半径必须为有限正数");
    const result = [];
    const seen = new Set();
    for (const a of all ? g.byId.keys() : [originId]) {
      const existing = new Set(g.neighbors[a]);
      const candidates = [];
      for (const b of g.byId.keys()) {
        if (a === b || existing.has(b) || (!nearest && all && a > b)) continue;
        const e = edge(g, a, b);
        if (nearest) candidates.push(e);
        else if (e.d <= radius) {
          // 全图半径过大时，调用方可逐条统计，避免保留完整的稠密边集。
          if (visitRadiusEdge) visitRadiusEdge(e);
          else result.push(e);
        }
      }
      if (nearest) for (const e of candidates.sort(compare).slice(0, count)) {
        const k = key(e.a, e.b);
        if (!seen.has(k)) result.push(e);
        seen.add(k);
      }
    }
    return result.sort(compare);
  }

  function checkHealth(g) {
    const errors = [], close = [], pairs = new Set(), ids = new Set();
    const sorted = [...g.stars].sort((a, b) => a.position.x - b.position.x);
    for (let i = 0; i < sorted.length; i++) {
      const { id, position: p } = sorted[i];
      if (ids.has(id)) errors.push("重复星系编号 #" + id);
      ids.add(id);
      if (!(Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= g.width && p.y >= 0 && p.y <= g.height))
        errors.push("坐标无效 #" + id);
      for (let j = i + 1; j < sorted.length && sorted[j].position.x - p.x < 30; j++) {
        const d = distance(p, sorted[j].position);
        if (d < 30) close.push({ a: id, b: sorted[j].id, d });
      }
    }
    for (const { a, b } of g.edges) {
      const k = key(a, b);
      if (!ids.has(a) || !ids.has(b)) errors.push("无效航线端点 " + k);
      if (a === b) errors.push("航线自连 " + k);
      if (pairs.has(k)) errors.push("重复航线 " + k);
      pairs.add(k);
    }
    const lengths = g.edges.map(e => e.d).filter(d => d > 0).sort((a, b) => a - b);
    const mid = Math.floor(lengths.length / 2);
    const median = lengths.length % 2 ? lengths[mid] : (lengths[mid - 1] + lengths[mid]) / 2;
    return { errors, close, long: g.edges.filter(e => e.d > 3 * median) };
  }
  function measure(g, from, to) {
    const path = g.byId.has(from.id) && g.byId.has(to.id) ? shortest(g.neighbors, from.id, to.id) : null;
    const length = path?.slice(1).reduce((sum, id, i) => sum + edge(g, path[i], id).d, 0);
    return { dx: to.x - from.x, dy: to.y - from.y, d: distance(from, to), path, length };
  }
  return { key, limit, analyze, suggestAlternatives, suggestConnections, checkHealth, measure,
    previewRouteRemoval: removal, previewStarRemoval: (g, id) => removal(g, id),
    reconnect: (g, id) => spanning(g, removal(g, id).groups) };
})();
if (typeof module !== "undefined") module.exports = NetworkAnalysis;
