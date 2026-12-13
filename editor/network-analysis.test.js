const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { shortestPath } = require("../galaxy");
const { key } = require("../core/route-rules");
const net = require("../core/network-analysis");
const files = ["star-system", "galaxy-generator", "core/spatial-geometry", "core/map-selection", "core/map-placement",
  "core/map-commands",
  "core/map-history", "core/drawing-geometry", "core/drawing-commands", "core/route-rules", "core/map-validator", "core/map-format", "core/map-document"];
const { MapDocument, indexGalaxy, MapFormat } = vm.runInNewContext(
  files.map(file => readFileSync(join(__dirname, "..", file + ".js"), "utf8")).join("\n") +
    "\n({MapDocument, indexGalaxy, MapFormat})",
  { JSON, TextEncoder, Blob, structuredClone, crypto },
);
function make(ids, pairs = []) {
  return indexGalaxy({
    width: 960, height: 610,
    stars: ids.map((id, i) => ({ id, position: { x: i * 10, y: 0 } })),
    edges: pairs.map(([a, b]) => ({ a, b })),
  });
}
const from = (g, id) => ({ ...g.byId.get(id).position, id });
const shape = edges => Array.from(edges, e => key(e.a, e.b));

test("后台半径连线超限时只传回统计，保留准确的连通区域数和总距离", () => {
  let response;
  const self = { postMessage(value) { response = value; } };
  const context = vm.createContext({ self, importScripts(...urls) {
    for (const url of urls) {
      const file = join(__dirname, url.split("?")[0]);
      vm.runInContext(readFileSync(file, "utf8"), context, { filename: file });
    }
  } });
  vm.runInContext(readFileSync(join(__dirname, "network-worker.js"), "utf8"), context);
  const graph = make(Array.from({ length: 101 }, (_, i) => i));
  graph.width = 1100;
  function run(radius) {
    const args = [{ strategy: "radius", scope: "galaxy", radius }];
    self.onmessage({ data: { graph, task: "suggestConnections", args } });
    return response;
  }
  const small = run(10);
  assert.equal(small.edges.length, 100);
  assert.equal(small.length, 1000);
  assert.equal(small.regions, 1);
  const large = run(1000);
  assert.equal(large.count, 5050);
  assert.equal(large.edges.length, 0);
  assert.equal(large.length, 1717000);
  assert.equal(large.regions, 1);
});

test("空图、孤立星系、断开的星系对及唯一连接", () => {
  for (const ids of [[], [8], [3, 10]]) {
    const graph = make(ids);
    const a = net.analyze(graph);
    assert.equal(a.components.length, ids.length);
    assert.equal(a.isolatedStars.length, ids.length);
    assert.equal(a.stats.averageDegree, 0);
    assert.equal(a.stats.cycleRank, 0);
  }
  const g = make([3, 10], [[3, 10]]);
  assert.equal(net.analyze(g).bridges.length, 1);
  assert.deepEqual(net.suggestAlternatives(g, 10, 3), []);
  assert.deepEqual(net.previewRouteRemoval(g, 10, 3).path, []);
});
test("非连续编号、链、环、星形、多个独立区域", () => {
  const g = make([2, 9, 30, 7, 4, 6, 15], [[2, 9], [9, 30], [7, 4], [4, 6], [6, 7]]);
  const result = net.analyze(g);
  assert.deepEqual(result.components.map(c => c.min), [2, 4, 15]);
  assert.deepEqual([...result.articulationPoints], [9]);
  assert.equal(result.bridges.length, 2);
  assert.deepEqual(net.previewRouteRemoval(g, 7, 4).path, [7, 6, 4]);
  assert.deepEqual(net.previewStarRemoval(g, 9).groups.map(c => c.ids), [[2], [30]]);
  assert.deepEqual(shape(net.reconnect(g, 9)), ["2:30"]);
  const hub = make([0, 1, 2, 3, 4, 5], [1, 2, 3, 4, 5].map(i => [0, i]));
  assert.deepEqual(net.analyze(hub).hubs, [0]);
  assert.equal(net.analyze(hub).parts.get(0), 5);
  assert.equal(net.reconnect(hub, 0).length, 4);
});
test("默认星域的断开、最近替代、提交、一次撤销与文件往返", () => {
  const doc = new MapDocument().createGenerated("AT-01", 80);
  const original = doc.exportJSON(), g = doc.galaxy;
  const [a, b, c, d] = ["云海", "苍海", "烁泉", "玄泉"].map(n => g.stars.find(s => s.system.name === n).id);
  const stats = net.analyze(g).stats;
  assert.deepEqual([stats.edgeCount, stats.componentCount, stats.cycleRank, stats.bridgeCount, stats.articulationCount],
    [103, 1, 24, 46, 45]);
  assert.deepEqual(net.previewRouteRemoval(g, a, b).groups.map(z => z.ids.length), [44, 36]);
  const choices = net.suggestAlternatives(g, a, b);
  assert.equal(choices.length, 5);
  assert.equal(shape(choices)[0], key(c, d));
  assert.equal(choices[0].d.toFixed(2), "90.61");
  assert.equal(shortestPath(g.neighbors, c, d).length - 1, 9);
  assert.equal(doc.exportJSON(), original);
  doc.execute({ type: "editRoutes", removeEdges: [{ a, b }], addEdges: [choices[0]] });
  assert.equal(doc.galaxy.edges.length, 103);
  assert.equal(net.analyze(doc.galaxy).components.length, 1);
  assert.equal(shortestPath(doc.galaxy.neighbors, c, d).length - 1, 1);
  const changed = doc.exportJSON();
  assert.equal(new MapDocument().importJSON(JSON.parse(changed)).exportJSON(), changed);
  doc.undo();
  assert.equal(doc.exportJSON(), original);
  doc.redo();
  assert.equal(doc.exportJSON(), changed);
});
test("等距候选按编号排序、半径含边界、完全图不补线", () => {
  const g = make([9, 4, 2]);
  const options = { scope: "star", originId: 4, strategy: "nearest", count: 1 };
  assert.deepEqual(shape(net.suggestConnections(g, options)), ["2:4"]);
  assert.deepEqual(shape(net.suggestConnections(g, { ...options, strategy: "radius", radius: 10 })), ["2:4", "4:9"]);
  const full = make([2, 9, 4], [[2, 9], [2, 4], [9, 4]]);
  for (const strategy of ["nearest", "radius", "mst", "repair"])
    assert.equal(net.suggestConnections(full, { scope: "galaxy", strategy }).length, 0);
  assert.throws(() => net.suggestConnections(g, { ...options, count: 21 }));
  assert.throws(() => net.suggestConnections(g, { ...options, strategy: "radius", radius: 0 }));
});
test("四种策略去重、可复现、保留已有边、生成树与修复策略不同", () => {
  const g = make([0, 1, 2, 3, 4, 5], [[0, 2], [4, 3]]);
  const snapshot = JSON.stringify(g);
  for (const strategy of ["nearest", "radius", "mst", "repair"]) {
    const config = { strategy, scope: "galaxy" };
    const result = net.suggestConnections(g, config);
    assert.deepEqual(result, net.suggestConnections(g, config));
    assert.equal(new Set(shape(result)).size, result.length);
    assert.ok(result.every(e => e.a < e.b && !g.neighbors[e.a].includes(e.b)));
    if (strategy === "repair") assert.equal(result.length, 3);
    if (strategy === "mst") assert.equal(result.length, 4);
  }
  assert.equal(net.suggestConnections(g, { scope: "star", strategy: "repair", originId: 0 }).length, 1);
  assert.equal(JSON.stringify(g), snapshot);
});
test("批量非法边与超限文件全部回滚，删除后重连可完整恢复", () => {
  const doc = new MapDocument().createGenerated("AT-01", 80), g = doc.galaxy;
  const original = doc.exportJSON(), [id] = net.analyze(g).articulationPoints;
  const addEdges = net.reconnect(g, id);
  const first = addEdges[0];
  for (const invalid of [g.edges[0], { a: first.b, b: first.a }, { a: id, b: id }, { a: id, b: -1 }])
    assert.throws(() => doc.execute({ type: "editRoutes", addEdges: [first, invalid] }));
  const old = MapFormat.limit;
  try {
    MapFormat.limit = 1;
    assert.throws(() => doc.execute({ type: "editRoutes", addEdges }), /32 MiB/);
  } finally { MapFormat.limit = old; }
  assert.equal(doc.history.peek("undo"), undefined);
  assert.equal(doc.exportJSON(), original);
  doc.execute({ type: "removeStarAndReconnect", id, addEdges });
  assert.equal(net.analyze(doc.galaxy).components.length, 1);
  assert.ok(!doc.galaxy.byId.has(id));
  doc.undo();
  assert.equal(doc.exportJSON(), original);
});
test("健康检查及混合测距", () => {
  const g = make([0, 1, 2, 3, 4, 5], [[0, 1], [1, 2], [2, 3], [0, 4]]);
  const report = net.checkHealth(g);
  assert.equal(report.close.length, 9);
  assert.deepEqual(shape(report.long), ["0:4"]);
  const m = net.measure(g, from(g, 1), from(g, 4));
  assert.equal(m.d, 30);
  assert.equal(m.length, 50);
  assert.deepEqual(net.measure(g, from(g, 1), from(g, 5)).path, []);
  assert.equal(net.measure(g, { x: 0, y: 0 }, { x: 3, y: 4 }).d, 5);
});
test("千星网络及批量补线", () => {
  const doc = new MapDocument().createGenerated("AT-01", 1000);
  const g = doc.galaxy, original = doc.exportJSON();
  assert.equal(net.analyze(g).components.length, 1);
  const addEdges = net.suggestConnections(g, { strategy: "nearest", scope: "galaxy", count: 1 });
  doc.execute({ type: "editRoutes", addEdges });
  assert.equal(doc.galaxy.edges.length, g.edges.length + addEdges.length);
  doc.undo();
  assert.equal(doc.exportJSON(), original);
});
