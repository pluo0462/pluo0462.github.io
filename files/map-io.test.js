const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function fixture() {
  const answers = [];
  let downloaded, keydown, task;
  const app = {
    doc: {
      revision: 1, dirty: true, metadata: { name: "北境" }, galaxy: { stars: [], edges: [] },
      exportJSON() { return JSON.stringify(this.metadata); },
      markExported() { this.dirty = false; },
    },
    message() {}, status() {},
    guard(action) { task = action(); },
    activate(doc) { this.doc = doc; },
  };
  const context = vm.createContext({
    app, Blob, crypto, structuredClone, TextEncoder, setTimeout() {}, fileDialog: async () => answers.shift(),
    URL: class extends URL {
      static createObjectURL(blob) { downloaded = blob; return "blob:test"; }
    },
    document: {
      baseURI: "https://example.org/atlas/",
      getElementById: () => ({}), querySelector: () => null,
      addEventListener(type, fn) { if (type === "keydown") keydown = fn; }, body: { append() {} },
      createElement: () => ({ click() {}, remove() {} }),
    },
  });
  for (const file of ["../core/drawing-commands.js", "../core/map-format.js", "../core/map-history.js",
    "../core/map-document.js", "../ui/dom.js", "../ui/controls.js", "map-io.js", "save-library.js", "file-menu.js"])
    vm.runInContext(readFileSync(join(__dirname, file), "utf8"), context, { filename: file });
  vm.runInContext("installFileMenu(app)", context);
  const { MapIO, SaveLibrary, MapDocument } = vm.runInContext("({ MapIO, SaveLibrary, MapDocument })", context);
  function press(key, shiftKey = false) {
    task = null;
    keydown({ ctrlKey: true, key, shiftKey, preventDefault() {} });
    return task;
  }
  return { app, answers, MapIO, SaveLibrary, MapDocument, press, download: () => downloaded };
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
  answers.push({ action: "export" }, null);
  await app.replace(candidate);
  assert.equal(app.doc, original);
  assert.equal(original.dirty, true);
  answers.push({ action: "export" }, { action: "confirm" });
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

test("普通 JSON 导出仅确认当前修订后解除保护，已有保存依据时不询问", async () => {
  const { app, answers, press, download, MapIO } = fixture();
  answers.push(null);
  await press("e", true);
  assert.ok(download());
  assert.equal(app.doc.dirty, true);
  answers.push({ action: "confirm" });
  const pending = press("e", true);
  app.doc.revision++;
  await pending;
  assert.equal(app.doc.dirty, true);
  answers.push({ action: "confirm" });
  await press("e", true);
  assert.equal(app.doc.dirty, false);
  answers.push(null);
  await press("e", true);
  assert.equal(answers.length, 1);
  app.doc.dirty = true;
  MapIO.download = () => { throw new Error("下载失败"); };
  await press("e", true);
  assert.equal(app.doc.dirty, true);
  assert.equal(answers.length, 1);
});

function localFixture() {
  const f = fixture();
  const doc = f.app.doc = new f.MapDocument().createEmpty("北境");
  const entries = new Map();
  f.SaveLibrary.list = async () => [...entries.values()];
  f.SaveLibrary.create = async data => {
    const entry = { ...data, id: String(entries.size), version: 1 };
    entries.set(entry.id, entry);
    return entry;
  };
  f.SaveLibrary.replace = async (previous, data) => {
    const entry = { ...data, id: previous.id, version: previous.version + 1 };
    entries.set(entry.id, entry);
    return entry;
  };
  f.SaveLibrary.verify = async entry => assert.equal(entries.get(entry.id).version, entry.version);
  const edit = name => doc.execute({ type: "metadata", name, description: "" });
  return { ...f, doc, entries, edit };
}

test("直接保存、跳过重复写入、同名另存为与撤销后的目标互相独立", async () => {
  const { doc, entries, edit, answers, press } = localFixture();
  const save = { action: "save", values: { copyName: "同名" } };
  answers.push(save);
  await press("s");
  await press("s");
  assert.equal(doc.activeLocal.version, 1);
  edit("甲");
  await press("s");
  assert.equal(doc.activeLocal.version, 2);
  answers.push(save);
  await press("s", true);
  assert.equal(entries.size, 2);
  assert.equal(doc.activeLocalId, "1");
  edit("乙");
  await press("s");
  assert.equal(JSON.parse(await entries.get("0").blob.text()).metadata.name, "甲");
  doc.undo();
  assert.equal(doc.locallySaved, true);
  await press("s");
  assert.equal(doc.activeLocal.version, 3);
  assert.equal(doc.activeLocalId, "1");
  doc.unlinkLocal("1");
  assert.equal(doc.activeLocalId, null);
  assert.equal(doc.locallySaved, true);
  doc.unlinkLocal("0");
  assert.equal(doc.dirty, true);
});

test("写入中拒绝重复保存，事务失败或版本冲突时保留修改并终止替换", async () => {
  const { app, doc, edit, answers, press, SaveLibrary } = localFixture();
  answers.push({ action: "save", values: { copyName: "原图" } });
  await press("s");
  edit("新修改");
  let fail;
  SaveLibrary.replace = () => new Promise((resolve, reject) => { fail = reject; });
  const pending = press("s");
  assert.equal(app.saving, true);
  assert.equal(press("s"), null);
  answers.push(null);
  fail(new Error("空间不足"));
  await pending;
  assert.equal(app.saving, false);
  assert.equal(doc.activeLocal.version, 1);
  assert.equal(doc.dirty, true);
  SaveLibrary.replace = async () => { throw new Error("已更新", { cause: "version-conflict" }); };
  answers.push({ action: "local" }, null);
  await app.replace({}, "editor");
  assert.equal(app.doc, doc);
  assert.equal(doc.activeLocalId, null);
  assert.equal(doc.dirty, true);
});

test("替换前取消命名保留原图，提交成功才可继续替换", async () => {
  const { app, doc, edit, answers } = localFixture();
  edit("新修改");
  const next = { metadata: { name: "下一份" } };
  answers.push({ action: "local" }, null);
  await app.replace(next);
  assert.equal(app.doc, doc);
  assert.equal(doc.dirty, true);
  answers.push({ action: "local" }, { action: "save", values: { copyName: "副本" } });
  await app.replace(next);
  assert.equal(app.doc, next);
  assert.equal(doc.locallySaved, true);
});
