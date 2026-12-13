const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

// 每个脚本独立执行，模拟经典脚本共享全局作用域，不注入编辑器或 DOM。
function load(files) {
  const context = vm.createContext({ structuredClone, TextEncoder });
  for (const file of ["spatial-geometry", "drawing-geometry", "drawing-commands", ...files]) {
    const filename = join(__dirname, file + ".js");
    vm.runInContext(readFileSync(filename, "utf8"), context, { filename });
  }
  return context;
}

const { Drawing, DrawingGeometry } = vm.runInContext("({ Drawing, DrawingGeometry })", load([]));
function fixture() {
  const stars = [{ id: 0, position: { x: 20, y: 30 } }];
  const galaxy = { stars, byId: new Map([[0, stars[0]]]), width: 100, height: 100 };
  return { galaxy, drawing: Drawing.empty() };
}

function note(starId) {
  return {
    type: "addAnnotation",
    object: { layerId: 2, text: "首都", style: Drawing.textStyle, anchor: { type: "star", starId, dx: 5, dy: -2 } },
  };
}

test("独立创建、修改、锁定和移除图层，保留变更前后的记录", () => {
  const doc = fixture();
  assert.ok(!Drawing.custom(doc.drawing));
  const record = Drawing.command(doc, { type: "addLayer", name: "边界" });
  assert.equal(record.before.drawing, doc.drawing);
  assert.equal(record.drawingOnly, true);
  doc.drawing = record.after.drawing;
  assert.ok(Drawing.custom(doc.drawing));
  const id = doc.drawing.layers.at(-1).id;
  const update = patch => Drawing.command(doc, { type: "updateLayer", id, patch }).after.drawing;
  doc.drawing = update({ name: "辖区", locked: true });
  assert.equal(Drawing.layer(doc.drawing, id).name, "辖区");
  const remove = () => Drawing.command(doc, { type: "removeLayer", id });
  assert.throws(remove, /锁定/);
  doc.drawing = update({ locked: false });
  assert.ok(!Drawing.custom(remove().after.drawing));
});

test("独立校验绑定和图层，星系解绑保留标注绝对位置", () => {
  const doc = fixture();
  assert.throws(() => Drawing.command(doc, note(99)), /绑定星系/);
  const invalid = note(0);
  invalid.object.layerId = 99;
  assert.throws(() => Drawing.command(doc, invalid), /图层/);
  doc.drawing = Drawing.command(doc, note(0)).after.drawing;
  const record = { before: {}, after: {} };
  Drawing.detach(doc, record, { id: 0 });
  assert.equal(record.before.drawing.annotations[0].anchor.type, "star");
  assert.deepEqual({ ...record.after.drawing.annotations[0].anchor }, { type: "point", x: 25, y: 28 });
});

test("独立创建多边形区域并查询成员", () => {
  const doc = fixture();
  const object = {
    layerId: 1, name: "北境", style: Drawing.regionStyle, label: { visible: true, dx: 0, dy: 0 },
    vertices: [{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 0, y: 90 }],
  };
  const { after } = Drawing.command(doc, { type: "addRegion", object });
  assert.equal(after.selection.type, "region");
  assert.deepEqual(DrawingGeometry.members(doc.galaxy, after.drawing.regions[0].vertices), [0]);
});

test("没有编辑器时文档可生成、执行制图命令、撤销重做及往返 V3 和 V5", () => {
  const context = load(["../star-system", "../galaxy-generator", "map-history",
    "route-rules", "map-validator", "map-format", "map-document"]);
  const MapDocument = vm.runInContext("MapDocument", context);
  const doc = new MapDocument().createGenerated("AT-01", 3);
  const graph = doc.galaxy;
  function roundTrip(version) {
    const json = doc.exportJSON();
    const copy = new MapDocument().importJSON(JSON.parse(json));
    assert.equal(copy.sourceVersion, version);
    assert.equal(copy.exportJSON(), json);
  }
  roundTrip(3);
  doc.execute(note(0));
  assert.equal(doc.galaxy, graph);
  doc.undo();
  assert.equal(doc.exportVersion(), 3);
  doc.redo();
  assert.equal(doc.drawing.annotations[0].text, "首都");
  roundTrip(5);
});
