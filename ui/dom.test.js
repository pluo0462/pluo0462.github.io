const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const root = { children: [], append(node) { this.children.push(node); } };
const document = {
  getElementById: id => id === "root" ? root : null,
  createElement: tag => ({ tag }),
};
const source = readFileSync(join(__dirname, "dom.js"), "utf8");
const { el, element } = vm.runInNewContext(source + "\nAtlasUI", { document });

test("按编号查找已有节点，缺失时返回空值", () => {
  assert.equal(el("root"), root);
  assert.equal(el("missing"), null);
});

test("节点挂载到指定容器，中文与标签按纯文本写入", () => {
  const text = "<b>星域 & 航线</b>";
  const child = element(root, "span", text, "notice active");
  assert.equal(root.children.at(-1), child);
  assert.deepEqual(child, { tag: "span", textContent: text, className: "notice active" });
});

test("保留数字零和空字符串，省略内容时不写入文本", () => {
  assert.equal(element(root, "dd", 0).textContent, 0);
  assert.equal(element(root, "dd", "").textContent, "");
  assert.ok(!Object.hasOwn(element(root, "div"), "textContent"));
});
