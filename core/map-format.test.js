const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function fixture() {
  const context = vm.createContext({ crypto, structuredClone, TextEncoder });
  for (const file of ["drawing-commands", "route-rules", "map-validator", "map-format", "map-history", "map-document"]) {
    const filename = join(__dirname, file + ".js");
    vm.runInContext(readFileSync(filename, "utf8"), context, { filename });
  }
  const { MapDocument, MapFormat } = vm.runInContext("({ MapDocument, MapFormat })", context);
  const doc = new MapDocument().createEmpty("星图");
  return { MapDocument, MapFormat, doc };
}

test("按 UTF-8 字节限制紧凑输出，保留中文、转义字符及表情", () => {
  const { doc, MapFormat, MapDocument } = fixture();
  doc.execute({ type: "metadata", name: "地图", description: '北境🌍\n"测试"' });
  const formatted = doc.exportJSON();
  const compact = JSON.stringify(JSON.parse(formatted));
  const size = Buffer.byteLength(compact);
  assert.equal(MapFormat.limit, 32 * 1024 * 1024);
  assert.ok(formatted.length > compact.length);
  MapFormat.limit = size;
  assert.equal(doc.exportJSON(), compact);
  assert.equal(new MapDocument().importJSON(JSON.parse(compact)).exportJSON(), compact);
  MapFormat.limit = size - 1;
  assert.throws(() => doc.exportJSON(), /32 MiB/);
});

test("超限属性和导入在提交前失败，原文档、重做分支和修订序列不变", () => {
  const { doc, MapFormat } = fixture();
  doc.execute({ type: "metadata", name: "同名", description: "" });
  doc.undo();
  const original = doc.exportJSON(), sequence = doc.history.sequence;
  MapFormat.limit = Buffer.byteLength(original);
  const description = "中文".repeat(200);
  const data = JSON.parse(original);
  data.metadata.description = description;
  assert.throws(() => doc.execute({ type: "metadata", name: "同名", description }), /32 MiB/);
  assert.throws(() => doc.importJSON(data), /32 MiB/);
  assert.equal(doc.exportJSON(), original);
  assert.equal(doc.history.sequence, sequence);
  assert.equal(doc.revision, 0);
  doc.redo();
  assert.equal(doc.metadata.name, "同名");
});
