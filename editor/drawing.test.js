const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const files = ["star-system", "galaxy-generator", "core/spatial-geometry", "core/map-selection",
  "editor/editor-state", "editor/editor-selection",
  "editor/editor-commands",
  "core/map-history", "core/drawing-geometry", "core/drawing-commands",
  "files/map-validator", "core/map-document", "files/map-io", "paint/map-export"];
const { MapDocument, Drawing, geo, MapIO, MapExport } = vm.runInNewContext(
  files.map(f => readFileSync(join(__dirname, "..", f + ".js"), "utf8")).join("\n") +
    "\n({MapDocument, Drawing, geo: DrawingGeometry, MapIO, MapExport})",
  { crypto, structuredClone, Blob, JSON, NetworkAnalysis: require("../core/network-analysis") });
const create = n => new MapDocument().createGenerated("AT-01", n);
const p = (x, y) => ({ x, y });
const box = { width: 100, height: 100 };
const square = [p(0, 0), p(40, 0), p(40, 40), p(0, 40)];
const region = () => ({ name: "北境", vertices: square, style: Drawing.regionStyle, layerId: 1,
  label: { visible: true, dx: 0, dy: 0 } });
const note = (layerId = 2) => ({ layerId, anchor: { type: "star", starId: 0, dx: 18, dy: -24 },
  text: "联邦首都\n<测试>", style: Drawing.textStyle });

test("凹多边形内部定位、边界归属及自交和接触校验", () => {
  const concave = [p(0, 0), p(80, 0), p(80, 5), p(5, 5), p(5, 80), p(0, 80)];
  assert.equal(geo.problem(concave, box), "");
  assert.ok(geo.contains(concave, geo.center(concave)));
  assert.ok(geo.contains(square, p(0, 30)));
  assert.equal(geo.problem(square.concat(p(0, 10)), box), "");
  assert.equal(geo.metrics(square).area, 1600);
  assert.equal(geo.metrics(square).perimeter, 160);
  for (const v of [[square[0], square[2], square[1], square[3]], square.concat(p(20, 0)),
    square.concat(p(10, 40)), square.concat(p(-1, 5)), square.concat(square[0])])
    assert.ok(geo.problem(v, box));
});

test("单星、共线、地图四角凸包和网格吸附", () => {
  for (const v of [[p(0, 0)], [p(10, 20), p(20, 20), p(90, 20)], [p(0, 0), p(100, 100)]]) {
    const hull = geo.hull(v, 20, box);
    assert.ok(v.every(a => geo.contains(hull, a)));
    assert.equal(geo.problem(hull, box), "");
    assert.throws(() => geo.hull(v, 0, box));
  }
  const grid = { step: 20, snap: true };
  const browserPoint = Object.create({ x: 11, y: 19 });
  assert.deepEqual({ ...geo.snap(browserPoint, grid, true) }, p(11, 19));
  assert.equal(geo.snap(p(11, 19), grid).x, 20);
  assert.equal(geo.snap(p(11, 19), grid, true).x, 11);
});

test("制图历史不重建星图，图层锁定、复制、移动及编号递增", () => {
  const doc = create(1), graph = doc.galaxy;
  doc.execute({ type: "addRegion", object: region() });
  doc.undo();
  assert.equal(doc.exportVersion(), 3);
  doc.execute({ type: "addRegion", object: region() });
  assert.equal(doc.drawing.regions[0].id, 4);
  doc.execute({ type: "updateLayer", id: 1, patch: { locked: true } });
  assert.throws(() => doc.execute({ type: "removeRegion", id: 4 }), /锁定/);
  doc.execute({ type: "duplicateLayer", id: 1, name: "副本" });
  assert.equal(doc.drawing.regions[1].id, 6);
  doc.execute({ type: "removeLayer", id: 5, destination: 2 });
  assert.equal(doc.drawing.regions[1].layerId, 2);
  doc.undo();
  assert.equal(doc.drawing.regions[1].layerId, 5);
  assert.equal(doc.galaxy, graph);
});

test("单删、批量删除、删除重连与解绑共用历史，锁定文字始终保留", () => {
  for (const type of ["removeStar", "removeStars", "removeStarAndReconnect"]) {
    const doc = create(80);
    for (const id of [1, 2]) doc.execute({ type: "addAnnotation", object: note(id) });
    doc.execute({ type: "updateLayer", id: 2, patch: { locked: true } });
    const original = doc.exportJSON();
    const at = Drawing.point(note().anchor, doc.galaxy);
    doc.execute({ type, id: 0, ids: type === "removeStars" ? [0, 1] : undefined, deleteNotes: true });
    assert.equal(doc.drawing.annotations.length, 1);
    assert.equal(doc.drawing.annotations[0].anchor.x, at.x);
    doc.undo();
    assert.equal(doc.exportJSON(), original);
    doc.redo();
    assert.equal(doc.drawing.annotations[0].anchor.type, "point");
  }
});

test("星群移动仅改变标注绝对位置，区域独立，撤销后恢复", () => {
  const doc = create(80);
  const ids = [0, 1, 2, 3];
  const vertices = geo.hull(ids.map(id => doc.galaxy.byId.get(id).position), 20, doc.galaxy);
  doc.execute({ type: "addRegion", object: { ...region(), vertices } });
  doc.execute({ type: "addAnnotation", object: note() });
  const original = doc.exportJSON();
  const at = () => Drawing.point(doc.drawing.annotations[0].anchor, doc.galaxy);
  const before = at();
  assert.ok(ids.every(id => geo.members(doc.galaxy, vertices).includes(id)));
  doc.execute({ type: "moveStars", ids, delta: { x: 3, y: 4 } });
  assert.equal(at().x, before.x + 3);
  assert.equal(at().y, before.y + 4);
  assert.deepEqual(doc.drawing.regions[0].vertices, structuredClone(vertices));
  doc.execute({ type: "removeStar", id: 0 });
  assert.equal(doc.drawing.annotations[0].anchor.type, "point");
  doc.undo();
  doc.undo();
  assert.equal(doc.exportJSON(), original);
});

test("V5 存档往返及无效图层、引用、样式、几何拒绝", async () => {
  const doc = create(80);
  doc.execute({ type: "addRegion", object: region() });
  doc.execute({ type: "addAnnotation", object: note() });
  const json = doc.exportJSON();
  assert.equal((await MapIO.read(new Blob([json]))).exportJSON(), json);
  for (const corrupt of [
    d => d.regions[0].layerId = 300, d => d.annotations[0].anchor.starId = 80,
    d => d.layers[0].id = 2, d => d.regions[0].vertices.pop() && d.regions[0].vertices.pop(),
    d => d.annotations[0].style.color = "url(test)", d => d.annotations[0].text = "星".repeat(501),
  ]) {
    const file = JSON.parse(json);
    corrupt(file.drawing);
    assert.throws(() => doc.importJSON(file));
    assert.equal(doc.exportJSON(), json);
  }
});

test("空白地图及多规模地图，千星百区域五百标注存档", () => {
  for (const doc of [new MapDocument().createEmpty("空白"), create(1), create(80), create(300), create(1000)]) {
    doc.execute({ type: "addRegion", object: region() });
    if (doc.galaxy.stars.length === 1000) {
      const data = JSON.parse(doc.exportJSON());
      const d = data.drawing;
      while (d.regions.length < 100) d.regions.push({ ...region(), id: d.nextId++ });
      while (d.annotations.length < 500) d.annotations.push({ ...note(), id: d.nextId++ });
      doc.importJSON(data);
      assert.equal(doc.drawing.annotations.length, 500);
    }
    assert.equal(doc.exportVersion(), 5);
  }
  const size = MapExport.dimensions({ w: 960, h: 610 }, 4);
  assert.deepEqual({ ...size }, { width: 3840, height: 2440, valid: true });
  assert.equal(MapExport.dimensions({ w: 1024, h: 1024 }, 8).valid, false);
});
