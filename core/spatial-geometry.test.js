const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const context = vm.createContext();
for (const file of ["spatial-geometry.js", "drawing-geometry.js"])
  vm.runInContext(readFileSync(join(__dirname, file), "utf8"), context, { filename: file });
const { distance, bounds, inBox } = vm.runInContext("SpatialGeometry", context);
const geometry = vm.runInContext("DrawingGeometry", context);
const point = (x, y) => ({ x, y });
const stars = [
  { id: 9, position: point(0, 0) },
  { id: 0, position: point(4, 1) },
  { id: 5, position: point(3, 3) },
  { id: 8, position: point(6, 1) },
];
const galaxy = { stars, byId: new Map(stars.map(node => [node.id, node])) };

test("欧氏距离、单点和空集合的边界", () => {
  assert.equal(distance(point(3, 4), point(3, 4)), 0);
  assert.equal(distance(point(0, 0), point(3, 4)), 5);
  assert.deepEqual({ ...bounds([point(2, 3)]) }, { left: 2, top: 3, right: 2, bottom: 3 });
  assert.deepEqual({ ...bounds([]) }, { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
  assert.deepEqual(inBox(galaxy, bounds([])), []);
});

test("双向框选包含边界并保留星系原顺序和非连续编号", () => {
  const corners = [point(0, 0), point(4, 4)];
  assert.deepEqual(inBox(galaxy, bounds(corners)), [9, 0, 5]);
  assert.deepEqual(inBox(galaxy, bounds(corners.reverse())), [9, 0, 5]);
});

test("独立计算凹区域成员时排除外接矩形内的外部星系", () => {
  const vertices = [point(0, 0), point(4, 0), point(4, 1), point(1, 1), point(1, 4), point(0, 4)];
  assert.deepEqual(geometry.members(galaxy, vertices), [9, 0]);
});
