function buildGalaxy(seed) {
  // 将种子转换成 32 位状态。坐标、名称和星体颜色共用这条随机序列。
  let state = 2166136261;
  for (const ch of seed) state = Math.imul(state ^ ch.codePointAt(0), 16777619);
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const stars = [];
  const names = new Set();
  for (let id = 0; id < 80; id++) {
    let x, y, name;
    do {
      x = Math.round(45 + random() * 870);
      y = Math.round(36 + random() * 536);
    } while (stars.some((s) => Math.hypot(s.x - x, s.y - y) < 35));
    do {
      name =
        "苍霁镜寒青赤玄夜银流霜虹云遥烁薄"[Math.floor(random() * 16)] +
        "川羽屿弦河砂海泉岚舟渊帆原晖谷湾"[Math.floor(random() * 16)];
    } while (names.has(name));
    names.add(name);
    stars.push({ id, x, y, name, hot: random() < 0.17 });
  }

  // Kruskal 算法按距离从短到长连接星系，用并查集判断两端是否已经连通。
  const pairs = [];
  for (const a of stars)
    for (const b of stars.slice(a.id + 1))
      pairs.push({ a: a.id, b: b.id, d: Math.hypot(a.x - b.x, a.y - b.y) });
  pairs.sort((p, q) => p.d - q.d || p.a - q.a || p.b - q.b);
  const parent = stars.map((s) => s.id);
  function root(i) {
    while (parent[i] !== i) i = parent[i];
    return i;
  }
  const edges = [],
    extras = [];
  for (const p of pairs) {
    const a = root(p.a),
      b = root(p.b);
    if (a !== b) {
      parent[a] = b;
      edges.push(p);
    } else extras.push(p);
  }
  // 剩余候选航线仍按距离排列，取前 24 条，让星域中出现可供绕行的环路。
  edges.push(...extras.slice(0, 24));
  const neighbors = stars.map(() => []);
  for (const { a, b } of edges) {
    neighbors[a].push(b);
    neighbors[b].push(a);
  }
  // 邻居按编号排列，使等长最短航线的选择可复现。
  for (const list of neighbors) list.sort((a, b) => a - b);
  return { stars, edges, neighbors };
}
if (typeof module !== "undefined") module.exports = { buildGalaxy };
