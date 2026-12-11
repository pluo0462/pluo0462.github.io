// 种子与初始数量标识星域。只有编辑过的星域才保存快照。
function openSectorMap(seed, baseCount) {
  const key = "astral-atlas:sector:v1:" + JSON.stringify([seed, baseCount]);
  let saved = null;
  try {
    saved = localStorage.getItem(key);
  } catch {
    // 禁用本地存储时仍可浏览生成的星域。
  }
  const data = saved ? JSON.parse(saved) : buildGalaxy(seed, baseCount);
  const { width, height, nextId = baseCount } = data;
  const stars = saved ? data.stars.map(record => SystemNode.fromRecord(record)) : data.stars;
  const byId = new Map(stars.map(star => [star.id, star]));
  const edges = data.edges.map(({ a, b }) => {
    const from = byId.get(a).position;
    const to = byId.get(b).position;
    return { a, b, d: Math.hypot(from.x - to.x, from.y - to.y) };
  });
  const neighbors = Object.create(null);
  for (const star of stars) neighbors[star.id] = [];
  for (const { a, b } of edges) {
    neighbors[a].push(b);
    neighbors[b].push(a);
  }
  for (const list of Object.values(neighbors)) list.sort((a, b) => a - b);

  async function save(nextStars, nextEdges, nextStarId = nextId) {
    function write() {
      if (localStorage.getItem(key) !== saved)
        throw new Error("星图已在其他页面更新，请刷新后重试");
      localStorage.setItem(key, JSON.stringify({
        stars: nextStars, edges: nextEdges.map(({ a, b }) => ({ a, b })), width, height, nextId: nextStarId,
      }));
    }
    if (navigator.locks) await navigator.locks.request(key, write);
    else write();
  }
  return { stars, edges, width, height, nextId, baseCount, byId, neighbors, save, key };
}

function watchSectorMap(key) {
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) location.reload();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
}
