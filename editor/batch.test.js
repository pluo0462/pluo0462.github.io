const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const scripts = ["star-system", "galaxy-generator", "core/spatial-geometry", "core/map-selection", "core/map-placement",
  "editor/editor-state", "editor/editor-selection", "core/map-commands",
  "core/map-history", "core/drawing-geometry", "core/drawing-commands", "core/route-rules", "core/map-validator", "core/map-format", "core/map-document", "files/map-io"];
const { MapDocument, SpatialGeometry, MapSelection, AtlasEditor: tools, MapIO } = vm.runInNewContext(
  scripts.map(name => readFileSync(join(__dirname, "..", name + ".js"), "utf8")).join("\n") +
    "\n({ MapDocument, SpatialGeometry, MapSelection, AtlasEditor, MapIO })",
  { NetworkAnalysis: require("../core/network-analysis"), crypto, structuredClone, JSON, TextEncoder, Blob },
);

function fixture() {
  const doc = new MapDocument().createEmpty("链");
  for (let i = 0; i < 5; i++) doc.execute({
    type: "addStar", position: { x: i * 40, y: 50 }, name: "星" + i,
  });
  for (let i = 0; i < 3; i++) doc.execute({ type: "addRoute", a: i, b: i + 1 });
  return doc;
}

test("反向框选含边界，选择归一化保留编号零", () => {
  const { galaxy } = fixture();
  const box = SpatialGeometry.bounds([{ x: 80, y: 50 }, { x: 0, y: 5 }]);
  assert.deepEqual([...SpatialGeometry.inBox(galaxy, box)], [0, 1, 2]);
  assert.equal(MapSelection.normalize(galaxy, [0, 0, 99]).id, 0);
  assert.equal(MapSelection.normalize(galaxy, []), null);
});

test("整组平移允许腾空原位置，越界、重合和失效编号整批拒绝", () => {
  const doc = fixture(), ids = [1, 2];
  const selection = MapSelection.normalize(doc.galaxy, ids);
  const before = doc.history.undoStack.length;
  const move = (x, y = 0) => doc.execute({ type: "moveStars", ids, delta: { x, y } }, selection);
  assert.throws(() => move(40), /重合/);
  assert.throws(() => move(-41), /越界/);
  assert.throws(() => move(0, NaN), /越界/);
  assert.throws(() => doc.execute({ type: "removeStars", ids: [0, 99] }), /有效/);
  assert.equal(move(0), null);
  const system = doc.galaxy.byId.get(1).system;
  move(20);
  assert.equal(doc.history.undoStack.length, before + 1);
  assert.equal(doc.galaxy.byId.get(1).system, system);
  assert.deepEqual(Array.from(doc.galaxy.edges, e => e.d), [60, 40, 20]);
  assert.equal(doc.undo().selection, selection);
  assert.deepEqual(doc.redo().selection, selection);
  doc.undo();
  doc.execute({ type: "moveStars", ids: [1, 2, 3, 4], delta: { x: 40, y: 0 } });
  assert.equal(doc.galaxy.byId.get(1).position.x, 80);
});

test("批量删除只统计原区域，撤销恢复成员、备注、边序和选择，清空后可新增", () => {
  const doc = fixture(), ids = [1, 2];
  const selection = MapSelection.normalize(doc.galaxy, ids);
  doc.execute({ type: "updateNotes", ids, mode: "append", text: "边界" });
  const before = doc.exportJSON();
  assert.deepEqual({ ...tools.groupStats(doc.galaxy, ids) }, { internal: 1, external: 2 });
  const impact = tools.removalImpact(doc.galaxy, ids);
  assert.equal(impact.length, 1);
  assert.deepEqual([...impact[0].sizes], [1, 1]);
  doc.execute({ type: "removeStars", ids }, selection);
  assert.equal(doc.galaxy.edges.length, 0);
  assert.equal(doc.undo().selection, selection);
  assert.equal(doc.exportJSON(), before);
  doc.redo();
  doc.execute({ type: "removeStars", ids: [0, 3, 4] });
  assert.equal(doc.galaxy.stars.length, 0);
  doc.execute({ type: "addStar", name: "新", position: { x: 5, y: 6 } });
  assert.equal(doc.galaxy.stars[0].id, 5);
});

test("备注 V4 往返、行星编辑、覆盖清空、超长与格式错误保护", async () => {
  const doc = fixture(), ids = [0, 1];
  const notes = (mode, text) => doc.execute({ type: "updateNotes", ids, mode, text });
  notes("append", "🌌<星>");
  notes("append", "下一行");
  doc.execute({ type: "updateStar", id: 0, position: { x: 2, y: 3 }, name: "更名" });
  const system = doc.galaxy.byId.get(0).system;
  doc.execute({ type: "updateSystem", id: 0, system: { ...system, name: "再次更名" } });
  const json = doc.exportJSON();
  const imported = await MapIO.read(new Blob([json]));
  assert.equal(imported.sourceVersion, 4);
  assert.equal(imported.galaxy.byId.get(0).note, "🌌<星>\n下一行");
  const invalid = JSON.parse(json);
  invalid.galaxy.stars[0].note = 42;
  assert.throws(() => doc.importJSON(invalid), /备注/);
  assert.throws(() => notes("append", "字".repeat(2000)), /2000/);
  assert.equal(doc.exportJSON(), json);
  notes("replace", "🌟".repeat(2000));
  notes("clear");
  assert.equal(JSON.parse(doc.exportJSON()).version, 3);
  doc.undo();
  assert.equal(doc.galaxy.byId.get(1).note, "🌟".repeat(2000));
});

test("本机保存与导出独立跟踪，删除最后副本恢复离开保护", () => {
  const doc = fixture();
  doc.localCopies.set("a", { revision: doc.revision });
  assert.equal(doc.dirty, false);
  doc.execute({ type: "removeStars", ids: [1, 2] });
  assert.equal(doc.dirty, true);
  doc.undo();
  assert.equal(doc.dirty, false);
  doc.localCopies.clear();
  assert.equal(doc.dirty, true);
  doc.markExported();
  assert.equal(doc.dirty, false);
});

test("千星批量移动与一次撤销", () => {
  const doc = new MapDocument().createGenerated("AT-01", 1000);
  const ids = [...doc.galaxy.byId.keys()];
  const before = doc.exportJSON();
  doc.execute({ type: "moveStars", ids, delta: { x: 0.001, y: 0 } });
  doc.undo();
  assert.equal(doc.exportJSON(), before);
});
