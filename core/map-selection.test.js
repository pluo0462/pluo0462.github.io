const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const source = readFileSync(join(__dirname, "map-selection.js"), "utf8");
const selection = vm.runInNewContext(source + "\nMapSelection");
const galaxy = { byId: new Map([[0, {}], [12, {}], [3, {}]]) };

test("单星保留编号零，航线端点按编号排序", () => {
  assert.deepEqual({ ...selection.star(0) }, { type: "star", id: 0 });
  assert.deepEqual({ ...selection.route(8, 2) }, { type: "route", a: 2, b: 8 });
  assert.deepEqual([...selection.ids(selection.star(0))], [0]);
});

test("空选区、航线及制图对象均无选中星系", () => {
  for (const item of [null, selection.route(1, 2), { type: "annotation", id: 0 }, { type: "region", id: 3 }])
    assert.deepEqual([...selection.ids(item)], []);
});

test("归一化过滤失效编号、去重并按有效成员数量选择类型", () => {
  assert.equal(selection.normalize(galaxy, [9]), null);
  assert.deepEqual(selection.normalize(galaxy, [0, 9, 0]), selection.star(0));
  const group = selection.normalize(galaxy, new Set([12, 3, 99, 0]));
  assert.equal(group.type, "stars");
  assert.deepEqual([...selection.ids(group)], [0, 3, 12]);
});
