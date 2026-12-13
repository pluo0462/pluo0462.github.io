const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const context = vm.createContext();
for (const file of ["spatial-geometry.js", "map-placement.js"])
  vm.runInContext(readFileSync(join(__dirname, file), "utf8"), context, { filename: file });
const { checkPosition, prepareMove } = vm.runInContext("MapPlacement", context);
const stars = [0, 40, 120].map((x, i) => ({ id: i * 3, position: { x, y: 0 } }));
const galaxy = { stars, byId: new Map(stars.map(node => [node.id, node])), width: 120, height: 60 };

test("单星位置检查保留边界、重合容差、距离警告和自身排除", () => {
  const check = (x, y, id) => checkPosition(galaxy, { x, y }, id);
  for (const point of [[-1, 0], [0, Infinity], [NaN, 0], [121, 0], [0, 61]])
    assert.match(check(...point).error, /有效坐标/);
  assert.equal(check(120, 60).warning, "");
  assert.equal(check(0, 0, 0).warning, "");
  assert.match(check(0, 0.5e-9).error, /重合/);
  assert.match(check(0, 1e-9).warning, /不足 30/);
  assert.equal(check(0, 30).warning, "");
});

test("重复预检允许移入组内腾空位置，冲突不污染下一次预览", () => {
  const move = prepareMove(galaxy, [0, 3]);
  const conflict = move({ x: 80, y: 0 });
  assert.deepEqual([...conflict.invalid], [3]);
  assert.match(conflict.error, /重合/);
  assert.match(move({ x: 79, y: 0 }).warning, /不足 30/);
  assert.match(move({ x: 0, y: -1 }).error, /越界/);
  const valid = move({ x: 40, y: 0 });
  assert.equal(valid.error, "");
  assert.equal(valid.warning, "");
  assert.equal(valid.invalid.size, 0);
  assert.equal(valid.positions.get(0).x, 40);
  assert.equal(valid.positions.get(3).x, 80);
  assert.deepEqual(stars.map(node => node.position.x), [0, 40, 120]);
});
