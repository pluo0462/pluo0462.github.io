const test = require("node:test");
const assert = require("node:assert/strict");
const { key } = require("./route-rules");

test("无向航线键按数值排序，保留零和稀疏编号", () => {
  assert.equal(key(105, 2), "2:105");
  assert.equal(key(0, 105), key(105, 0));
  assert.equal(key(105, 0), "0:105");
  assert.notEqual(key(1, 234), key(12, 34));
});
