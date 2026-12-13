const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

function createElement(tag) {
  return {
    tag, children: [],
    append(node) { this.children.push(node); },
  };
}

const context = vm.createContext({ document: { createElement } });
for (const file of ["dom.js", "controls.js"])
  vm.runInContext(readFileSync(join(__dirname, file), "utf8"), context, { filename: file });
const { button, submit, stats } = vm.runInContext("AtlasUI", context);

test("表单中的普通按钮只绑定操作，提交按钮保留表单提交语义", () => {
  const form = createElement("form");
  let clicks = 0;
  const cancel = button(form, "取消", () => clicks++, "secondary");
  const save = submit(form, "应用", "primary");
  assert.deepEqual(form.children, [cancel, save]);
  assert.equal(cancel.tag, "button");
  assert.equal(cancel.type, "button");
  assert.equal(cancel.className, "secondary");
  assert.equal(clicks, 0);
  cancel.onclick();
  assert.equal(clicks, 1);
  assert.equal(save.tag, "button");
  assert.equal(save.type, "submit");
  assert.equal(save.className, "primary");
  assert.equal(save.textContent, "应用");
  assert.equal(save.onclick, undefined);
});

test("统计列表按输入顺序生成键值对，容器由调用方指定", () => {
  const panel = createElement("section");
  const list = stats(panel, [["星系编号", 0], ["名称", "北境"]]);
  assert.equal(panel.children[0], list);
  assert.equal(list.tag, "dl");
  assert.deepEqual(list.children.map(node => [node.tag, node.textContent]), [
    ["dt", "星系编号"], ["dd", 0], ["dt", "名称"], ["dd", "北境"],
  ]);
  assert.equal(stats(panel, []).children.length, 0);
  assert.equal(panel.children.length, 2);
});
