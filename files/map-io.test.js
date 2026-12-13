const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function fixture() {
  const answers = [];
  let downloaded;
  const app = {
    doc: {
      revision: 1, dirty: true, metadata: { name: "北境" }, galaxy: { stars: [], edges: [] },
      exportJSON() { return JSON.stringify(this.metadata); },
      markExported() { this.dirty = false; },
    },
    message() {},
    activate(doc) { this.doc = doc; },
  };
  const context = vm.createContext({
    app, Blob, setTimeout() {}, fileDialog: async () => answers.shift(),
    URL: class extends URL {
      static createObjectURL(blob) { downloaded = blob; return "blob:test"; }
    },
    document: {
      baseURI: "https://example.org/atlas/",
      getElementById: () => ({}), addEventListener() {}, body: { append() {} },
      createElement: () => ({ click() {}, remove() {} }),
    },
  });
  for (const file of ["../ui/dom.js", "../ui/controls.js", "map-io.js", "save-library.js", "file-menu.js"])
    vm.runInContext(readFileSync(join(__dirname, file), "utf8"), context, { filename: file });
  vm.runInContext("installFileMenu(app)", context);
  const { MapIO, SaveLibrary } = vm.runInContext("({ MapIO, SaveLibrary })", context);
  return { app, answers, MapIO, SaveLibrary, download: () => downloaded };
}

test("下载和本机快照使用相同正文，文件操作不改文档状态", async () => {
  const { app, MapIO, SaveLibrary, download } = fixture();
  MapIO.download(app.doc);
  const local = SaveLibrary.snapshot(app.doc, "副本");
  assert.equal(await download().text(), app.doc.exportJSON());
  assert.equal(await local.blob.text(), await download().text());
  assert.equal(app.doc.dirty, true);
});

test("取消下载确认后再次替换仍需保护，确认后才标记并替换", async () => {
  const { app, answers } = fixture();
  const original = app.doc, candidate = { metadata: { name: "另一个星区" } };
  answers.push({ action: "save" }, null);
  await app.replace(candidate);
  assert.equal(app.doc, original);
  assert.equal(original.dirty, true);
  answers.push({ action: "save" }, { action: "replace" });
  await app.replace(candidate);
  assert.equal(answers.length, 0);
  assert.equal(original.dirty, false);
  assert.equal(app.doc, candidate);
});

test("等待本机版本复核时产生的新修改不会被覆盖", async () => {
  const { app, answers } = fixture();
  const original = app.doc;
  answers.push({ action: "discard" });
  await app.replace({ metadata: { name: "另一张图" } }, "editor", async () => { original.revision++; });
  assert.equal(app.doc, original);
  assert.equal(original.dirty, true);
});
