const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

// 只加载地图数据和文件处理脚本，确保命令与回放无需视图或编辑器。
const context = vm.createContext({ crypto, structuredClone, TextEncoder });
for (const file of [
  "star-system", "galaxy-generator", "galaxy", "core/spatial-geometry", "core/map-selection",
  "core/map-placement", "core/drawing-geometry", "core/drawing-commands",
  "core/route-rules", "core/map-commands", "core/map-history", "core/map-validator", "core/map-format", "core/map-document",
]) {
  const filename = join(__dirname, "..", file + ".js");
  vm.runInContext(readFileSync(filename, "utf8"), context, { filename });
}
const { MapDocument, MapSelection, Drawing } = vm.runInContext("({ MapDocument, MapSelection, Drawing })", context);

test("批量航线命令无需网络分析，反向删除后撤销恢复原始方向和顺序", () => {
  const data = JSON.parse(new MapDocument().createGenerated("AT-01", 8).exportJSON());
  data.galaxy.edges = [{ a: 0, b: 1 }, { a: 7, b: 2 }, { a: 3, b: 4 }];
  const doc = new MapDocument().importJSON(data);
  const original = doc.exportJSON();
  const reverse = { a: 2, b: 7 };
  const add = addEdges => doc.execute({ type: "editRoutes", addEdges });
  assert.throws(() => add([reverse]), /重复航线/);
  assert.throws(() => add(Array(5001).fill(reverse)), /单次最多新增 5000 条航线/);
  assert.equal(doc.exportJSON(), original);
  doc.execute({ type: "editRoutes", removeEdges: [reverse] });
  const removed = doc.exportJSON();
  assert.deepEqual(JSON.parse(removed).galaxy.edges, [{ a: 0, b: 1 }, { a: 3, b: 4 }]);
  doc.undo();
  assert.equal(doc.exportJSON(), original);
  doc.redo();
  assert.equal(doc.exportJSON(), removed);
  data.galaxy.edges.push(reverse);
  assert.throws(() => new MapDocument().importJSON(data), /重复航线/);
});

test("星图改名与天体编辑共用自动名称冲突检查", () => {
  const doc = new MapDocument().createGenerated("AT-01", 1);
  const { system, position } = doc.galaxy.byId.get(0);
  const draft = structuredClone(system);
  draft.planets[1].name = "新星 I";
  doc.execute({ type: "updateSystem", id: 0, system: draft });
  const original = doc.exportJSON(), revision = doc.revision;
  assert.throws(() => doc.execute({ type: "updateStar", id: 0, name: "新星", position }), /名称重复/);
  assert.equal(doc.revision, revision);
  assert.equal(doc.exportJSON(), original);
  doc.execute({ type: "updateStar", id: 0, name: "新家园", position });
  const json = doc.exportJSON();
  assert.equal(new MapDocument().importJSON(JSON.parse(json)).exportJSON(), json);
});

test("无界面文档可编辑星系、连接航线、回放及重新读取当前地图", () => {
  const doc = new MapDocument().createGenerated("AT-01", 80);
  const added = doc.execute({ type: "addStar", name: "太阳系", position: { x: 10, y: 10 } });
  assert.deepEqual(added.selection, MapSelection.star(80));
  const system = structuredClone(doc.galaxy.byId.get(80).system);
  system.primaryStar.spectralType = "G";
  system.name = "太阳系北站";
  doc.execute({ type: "updateSystem", id: 80, system }, added.selection);
  doc.execute({ type: "moveStar", id: 80, position: { x: 20, y: 10 } });
  doc.execute({ type: "addRoute", a: 80, b: 0 }, added.selection);
  const snapshot = doc.exportJSON();
  assert.deepEqual(doc.undo().selection, added.selection);
  assert.equal(doc.galaxy.neighbors[80].length, 0);
  assert.deepEqual(doc.redo().selection, MapSelection.route(0, 80));
  assert.equal(doc.exportJSON(), snapshot);
  const restored = new MapDocument().importJSON(JSON.parse(snapshot));
  assert.equal(restored.galaxy.byId.get(80).system.name, "太阳系北站");
  assert.equal(restored.exportJSON(), snapshot);
});

test("批量命令失败保留历史分支，删除与解绑同一步回放", () => {
  const doc = new MapDocument().createEmpty("测试星图");
  for (const x of [0, 50, 100, 150])
    doc.execute({ type: "addStar", name: "星" + x, position: { x, y: 10 } });
  doc.execute({ type: "editRoutes", addEdges: [{ a: 1, b: 2 }, { a: 0, b: 3 }, { a: 0, b: 1 }] });
  doc.execute({ type: "addAnnotation", object: {
    layerId: 2, text: "北站", style: Drawing.textStyle, anchor: { type: "star", starId: 1, dx: 1, dy: 2 },
  } });
  const ids = [1, 2], selection = MapSelection.normalize(doc.galaxy, ids);
  doc.execute({ type: "updateNotes", ids, text: "边界", mode: "replace" });
  doc.execute({ type: "moveStars", ids, delta: { x: 5, y: 0 } });
  const original = doc.exportJSON(), revision = doc.revision;
  doc.execute({ type: "removeStars", ids }, selection);
  const removed = doc.exportJSON();
  assert.equal(doc.drawing.annotations[0].anchor.type, "point");
  assert.equal(doc.galaxy.edges.length, 1);
  assert.deepEqual(doc.undo().selection, selection);
  assert.throws(() => doc.execute({ type: "moveStars", ids, delta: { x: 45, y: 0 } }), /重合/);
  assert.throws(() => doc.execute({ type: "editRoutes", addEdges: [{ a: 0, b: 2 }, { a: 2, b: 1 }] }), /重复/);
  assert.equal(doc.revision, revision);
  assert.equal(doc.exportJSON(), original);
  doc.redo();
  assert.equal(doc.exportJSON(), removed);
});
