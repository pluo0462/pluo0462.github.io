// 在仓库根目录运行 node --test editor/editor.test.js。
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const { shortestPath } = require("../galaxy");
const { SystemNode } = require("../star-system");

const files = [
  "../star-system", "../galaxy-generator", "../core/spatial-geometry", "../core/map-selection", "../core/map-placement",
  "../core/map-commands", "../core/map-history",
  "../core/drawing-geometry", "../core/drawing-commands", "../core/route-rules", "../core/map-validator", "../core/map-format", "../core/map-document", "../files/map-io",
];
const scripts = files.map(file => readFileSync(join(__dirname, file + ".js"), "utf8"));
const { MapDocument, MapFormat, MapIO } = vm.runInNewContext(
  scripts.join("\n") + "\n({ MapDocument, MapFormat, MapIO })",
  { JSON, crypto, structuredClone, TextEncoder, Blob },
);

function fixture(count) {
  const doc = new MapDocument().createGenerated("AT-01", count);
  async function run(command) {
    return typeof command === "string" ? doc[command]() : doc.execute(command);
  }
  return { doc, run, history: doc.history, get galaxy() { return doc.galaxy; } };
}

for (const count of [1, 80, 300, 1000]) {
  test(count + " 星系 · 移动、改名、删除和连续撤销", async () => {
    const f = fixture(count);
    const snapshot = () => JSON.stringify([f.galaxy.stars, f.galaxy.edges, f.galaxy.neighbors]);
    const original = snapshot();
    const system = f.galaxy.byId.get(0).system;
    const position = { x: 12.3456789, y: 13.9876543 };
    await f.run({ type: "moveStar", id: 0, position });
    assert.deepEqual(f.galaxy.byId.get(0).system, system);
    await f.run({ type: "updateStar", id: 0, name: " 测试 ", position });
    const renamed = f.galaxy.byId.get(0);
    assert.equal(renamed.system.name, "测试");
    assert.deepEqual({ ...renamed.position }, position);
    assert.deepEqual(renamed.system.planets, system.planets);
    const modified = snapshot();
    await f.run({ type: "removeStar", id: 0 });
    assert.equal(f.galaxy.stars.length, count - 1);
    assert.ok(f.galaxy.edges.every(edge => edge.a && edge.b));
    await f.run("undo");
    assert.equal(snapshot(), modified);
    await f.run("undo");
    await f.run("undo");
    assert.equal(snapshot(), original);
    await f.run("redo");
    await f.run("redo");
    assert.equal(snapshot(), modified);
  });
}

test("删空、重新添加、撤销分支不复用编号", async () => {
  const f = fixture(1);
  const add = { type: "addStar", name: "测试", position: { x: 0, y: 0 } };
  await f.run({ type: "removeStar", id: 0 });
  await f.run(add);
  await f.run("undo");
  await f.run("redo");
  assert.ok(f.galaxy.byId.has(1));
  await f.run("undo");
  await f.run(add);
  assert.ok(f.galaxy.byId.has(2));
  assert.equal(f.history.peek("redo"), undefined);
});

test("恒星系草稿一次提交、撤销和重做，V3 导出保留属性与设施", () => {
  const { doc } = fixture(8);
  const node = doc.galaxy.byId.get(0);
  node.system.sites.push({ name: "基地" });
  const original = doc.exportJSON();
  const draft = SystemNode.fromRecord(JSON.parse(original).galaxy.stars[0]).system;
  const apply = () => doc.execute({ type: "updateSystem", id: 0, system: draft });
  assert.equal(apply(), null);
  draft.name = "星桥";
  draft.primaryStar.spectralType = "G";
  const added = draft.addPlanet();
  added.name = "新伊甸";
  added.sizeClass = 4;
  added.type = "ocean";
  draft.sites.length = 0;
  assert.equal(doc.exportJSON(), original);
  apply();
  const saved = doc.exportJSON();
  added.name = "草稿改动";
  assert.equal(doc.exportJSON(), saved);
  const file = JSON.parse(saved);
  assert.equal(file.version, 3);
  assert.equal(file.galaxy.stars[0].system.sites[0].name, "基地");
  assert.equal(file.galaxy.stars[0].system.planets.at(-1).name, "新伊甸");
  assert.deepEqual(file.galaxy.edges, JSON.parse(original).galaxy.edges);
  assert.deepEqual(file.galaxy.stars[0].position, JSON.parse(original).galaxy.stars[0].position);
  assert.equal(new MapDocument().importJSON(file).exportJSON(), saved);
  doc.undo();
  assert.equal(doc.exportJSON(), original);
  assert.ok(doc.nextPlanetId(node.system) > added.id);
  assert.equal(doc.undo(), null);
  doc.redo();
  assert.equal(doc.exportJSON(), saved);
});

test("V1 用原种子恢复距离，保留超出新增上限的旧行星并可再次导入", () => {
  const doc = fixture(2).doc;
  const file = JSON.parse(doc.exportJSON());
  file.version = 1;
  for (const { system } of file.galaxy.stars) {
    delete system.nextBeltId;
    delete system.asteroidBelts;
    delete system.nextPlanetId;
    for (const planet of system.planets) delete planet.relativeOrbit;
  }
  const migrated = new MapDocument().importJSON(file);
  for (const node of migrated.galaxy.stars) {
    assert.equal(JSON.stringify(node.system.planets), JSON.stringify(doc.galaxy.byId.get(node.id).system.planets));
    assert.equal(node.system.asteroidBelts.length, 0);
  }
  const { planets } = file.galaxy.stars[0].system;
  while (planets.length < 33) planets.push({ ...planets[0], id: planets.length + 1, orbitOrder: planets.length + 1 });
  const legacy = new MapDocument().importJSON(file);
  assert.equal(legacy.galaxy.stars[0].system.planets.length, 33);
  assert.throws(() => legacy.galaxy.stars[0].system.addPlanet(), /32/);
  const json = legacy.exportJSON();
  assert.equal(new MapDocument().importJSON(JSON.parse(json)).exportJSON(), json);
});

test("V2 校验光谱型、轨道、名称和行星编号", () => {
  const doc = fixture(3).doc;
  const json = doc.exportJSON();
  for (const corrupt of [
    s => s.primaryStar.spectralType = "Z",
    s => s.planets[1].relativeOrbit = s.planets[0].relativeOrbit,
    s => s.planets[0].relativeOrbit = 0,
    s => s.planets.at(-1).relativeOrbit = 1001,
    s => s.planets[1].name = s.name + " I",
    s => s.nextPlanetId = 1,
  ]) {
    const file = JSON.parse(json);
    file.version = 2;
    corrupt(file.galaxy.stars[0].system);
    assert.throws(() => doc.importJSON(file));
    assert.equal(doc.exportJSON(), json);
  }
});

test("V2 导入保留自定义属性，不给旧星系补充小行星带", () => {
  const file = JSON.parse(fixture(3).doc.exportJSON());
  file.version = 2;
  for (const { system } of file.galaxy.stars) {
    delete system.asteroidBelts;
    delete system.nextBeltId;
  }
  const original = file.galaxy.stars[1].system;
  original.primaryStar.spectralType = "A";
  original.planets[0].name = "晨星";
  const doc = new MapDocument().importJSON(file);
  const saved = JSON.parse(doc.exportJSON());
  assert.equal(saved.version, 3);
  assert.deepEqual(saved.galaxy.stars[1].system, { ...original, asteroidBelts: [], nextBeltId: 1 });
});

test("小行星带独立编号、整套撤销和重做，删除后读档不重新生成", () => {
  const { doc } = fixture(3);
  const original = doc.exportJSON();
  const draft = SystemNode.fromRecord(JSON.parse(original).galaxy.stars[1]).system;
  assert.equal(draft.asteroidBelts.length, 1);
  const apply = () => doc.execute({ type: "updateSystem", system: draft, id: 1 });
  const added = draft.addBelt();
  added.name = "塞壬矿带";
  added.composition = "metallic";
  added.density = 100;
  apply();
  const saved = doc.exportJSON();
  assert.equal(new MapDocument().importJSON(JSON.parse(saved)).exportJSON(), saved);
  assert.equal(doc.galaxy.stars[1].system.asteroidBelts.length, 2);
  doc.undo();
  assert.equal(doc.exportJSON(), original);
  assert.ok(doc.nextBeltId(doc.galaxy.stars[1].system) > added.id);
  doc.redo();
  assert.equal(doc.exportJSON(), saved);
  draft.asteroidBelts.length = 0;
  apply();
  const restored = new MapDocument().importJSON(JSON.parse(doc.exportJSON())).galaxy.stars[1].system;
  assert.equal(restored.asteroidBelts.length, 0);
  assert.equal(restored.addBelt().id, added.id + 1);
});

test("V3 导入与编辑均拒绝环带相交、间距不足和无效属性", () => {
  const { doc } = fixture(3);
  const original = doc.exportJSON();
  for (const corrupt of [
    b => b.density = 0, b => b.density = 101, b => b.composition = "mist",
    b => b.innerOrbit = -1, b => b.outerOrbit = Infinity, b => b.outerOrbit = b.innerOrbit * 1.04,
    (b, s) => b.innerOrbit = s.planets[2].relativeOrbit * 1.04,
    (b, s) => b.outerOrbit = s.planets[3].relativeOrbit,
    (b, s) => s.nextBeltId = b.id,
    (b, s) => s.asteroidBelts.push({ ...b, id: s.nextBeltId++ }),
    (b, s) => s.asteroidBelts.push({ ...b, id: s.nextBeltId++, innerOrbit: b.outerOrbit * 1.01, outerOrbit: b.outerOrbit * 1.1 }),
  ]) {
    const file = JSON.parse(original);
    const system = file.galaxy.stars[1].system;
    corrupt(system.asteroidBelts[0], system);
    assert.throws(() => doc.importJSON(file));
    assert.throws(() => doc.execute({ type: "updateSystem", system, id: 1 }));
    assert.equal(doc.exportJSON(), original);
  }
});

test("路由复用档案模板，切换恒星系时不沿用旧的天体编号", async () => {
  const source = ["map-state", "router"].map(f => readFileSync(join(__dirname, "../core/" + f + ".js"), "utf8"));
  const document = { getElementById: id => ({ content: { id } }) };
  const app = vm.runInNewContext(source.join("\n") + "\nAtlas", {
    URLSearchParams, document, fetch: async () => ({ ok: true, text: async () => "" }),
    DOMParser: class { parseFromString() { return document; } },
  });
  await app.loadTemplates();
  assert.equal(app.templates.get("belt"), app.templates.get("planet"));
  const route = app.parse("#belt?star=1&belt=2");
  assert.equal(route.view, "belt");
  app.params = route.params;
  assert.equal(app.href("system"), "#system?star=1&belt=2");
  assert.equal(app.href("system", { star: 2 }), "#system?star=2");
});

test("无向边校验、断开恢复、最短航线", async () => {
  const f = fixture(1);
  await f.run({ type: "addStar", name: "测试", position: { x: 0, y: 0 } });
  const connect = { type: "addRoute", a: 1, b: 0 };
  await assert.rejects(f.run({ ...connect, b: 1 }), /不同/);
  await f.run(connect);
  await assert.rejects(f.run({ ...connect, a: 0, b: 1 }), /已有/);
  await f.run({ ...connect, type: "removeRoute" });
  assert.deepEqual(shortestPath(f.galaxy.neighbors, 0, 1), []);
  await f.run("undo");
  assert.deepEqual(shortestPath(f.galaxy.neighbors, 0, 1), [0, 1]);
});

test("非法编辑不改变历史", async () => {
  const f = fixture(1);
  const move = { type: "moveStar", id: 0, position: { x: 1, y: 2 } };
  await assert.rejects(f.run({ ...move, position: { x: -1, y: 0 } }), /范围/);
  await f.run(move);
  await assert.rejects(f.run({ type: "addStar", name: "测试", position: move.position }), /重合/);
  await assert.rejects(f.run({ type: "addStar", name: f.galaxy.stars[0].system.name, position: move.position }), /名称/);
  assert.equal(f.history.peek("undo").type, "moveStar");
  assert.equal(f.history.peek("redo"), undefined);
  assert.deepEqual({ ...f.galaxy.stars[0].position }, move.position);
});

test("最多保留 50 步，原地移动不占用历史", async () => {
  const f = fixture(1);
  for (let x = 0; x <= 50; x++) await f.run({ type: "moveStar", id: 0, position: { x, y: 1 } });
  await f.run({ type: "moveStar", id: 0, position: { x: 50, y: 1 } });
  for (let step = 0; step < 50; step++) await f.run("undo");
  assert.equal(f.history.peek("undo"), undefined);
  assert.equal(f.galaxy.stars[0].position.x, 0);
});

for (const count of [0, 1, 80, 300, 1000]) {
  test(count + " 星系 · 文件无损往返、无共享引用", () => {
    const doc = count ? fixture(count).doc : new MapDocument().createEmpty("空白");
    if (count) {
      assert.deepEqual(doc.galaxy.stars, fixture(count).galaxy.stars);
      doc.galaxy.stars[0].system.sites.push({ name: "测试设施" });
    }
    const json = doc.exportJSON();
    const data = JSON.parse(json);
    const copy = new MapDocument().importJSON(data);
    assert.equal(copy.exportJSON(), json);
    assert.equal(copy.dirty, false);
    assert.equal(copy.history.peek("undo"), undefined);
    assert.equal(data.galaxy.neighbors, undefined);
    if (count) {
      data.galaxy.stars[0].system.sites.length = 0;
      assert.equal(copy.galaxy.stars[0].system.sites.length, 1);
      assert.equal(typeof copy.galaxy.stars[0].system.planets[0].positionOnOrbit, "function");
      assert.deepEqual(JSON.stringify(copy.galaxy.neighbors), JSON.stringify(doc.galaxy.neighbors));
    }
  });
}

test("元数据、导出版本、撤销重做和新分支", () => {
  const doc = fixture(2).doc;
  const rename = name => doc.execute({ type: "metadata", name, description: "中文描述" });
  rename("一");
  assert.ok(doc.dirty);
  doc.markExported();
  rename("二");
  doc.undo();
  assert.equal(doc.dirty, false);
  doc.redo();
  assert.ok(doc.dirty);
  doc.undo();
  doc.undo();
  rename("新分支");
  assert.ok(doc.dirty);
  assert.equal(doc.redo(), null);
  assert.equal(MapIO.filename("中文星域?"), "中文星域_.json");
});

test("导入不连续编号后继续添加，运行时副本隔离", () => {
  const doc = fixture(4).doc;
  doc.execute({ type: "removeStar", id: 1 });
  const copy = new MapDocument().importJSON(JSON.parse(doc.exportJSON()));
  copy.execute({ type: "addStar", name: "星桥", position: { x: 1.234567891, y: 2 } });
  assert.equal(copy.galaxy.byId.get(4).position.x, 1.234567891);
  assert.equal(copy.galaxy.byId.has(1), false);
  assert.equal(doc.galaxy.byId.has(4), false);
});

test("拒绝无效存档，不替换原文档或历史", async () => {
  const doc = fixture(3).doc;
  doc.execute({ type: "metadata", name: "旧图", description: "" });
  const json = doc.exportJSON();
  for (const corrupt of [
    data => data.version = 6,
    data => data.format = "unknown",
    data => data.galaxy.width = 0,
    data => data.galaxy.nextId = 0,
    data => data.galaxy.stars[0].system.id = 1,
    data => data.galaxy.stars[0].position.y = Infinity,
    data => data.galaxy.stars[0].system.planets[0].phase = null,
    data => data.galaxy.edges.push({ a: 1, b: 1 }),
    data => data.galaxy.edges.push({ a: 1, b: 0 }),
    data => data.galaxy.edges.push({ a: 0, b: 5 }),
  ]) {
    const data = JSON.parse(json);
    corrupt(data);
    assert.throws(() => doc.importJSON(data));
    assert.equal(doc.exportJSON(), json);
    assert.equal(doc.history.peek("undo").type, "metadata");
  }
  await assert.rejects(MapIO.read(new Blob(["{"])), /格式错误/);
  await assert.rejects(MapIO.read({ size: 32 * 1024 * 1024 + 1 }), /32 MiB/);
  const restored = await MapIO.read(new Blob([json]));
  assert.equal(restored.metadata.name, "旧图");
});

test("旧存档迁移仅读取目标前缀，损坏记录不阻断后续导出", () => {
  const rows = [];
  const list = { append(row) { rows.push(row); } };
  const entries = {
    unrelated: "无关",
    'astral-atlas:sector:v1:["bad",1]': "{",
    'astral-atlas:sector:v1:["AT-01",3]': JSON.stringify(JSON.parse(fixture(3).doc.exportJSON()).galaxy),
  };
  let exported;
  const context = {
    MapDocument,
    SystemNode,
    MapIO: { download(doc) { exported = doc; } },
    localStorage: {
      length: 3,
      key: i => Object.keys(entries)[i],
      getItem(key) {
        assert.notEqual(key, "unrelated");
        return entries[key];
      },
    },
    document: {
      getElementById: () => list,
      createElement: () => ({ append(child) { this.child = child; } }),
    },
  };
  vm.runInNewContext(readFileSync(join(__dirname, "../migration/legacy-export.js"), "utf8"), context);
  assert.match(rows[0].textContent, /损坏/);
  rows[1].child.onclick();
  assert.equal(exported.galaxy.stars.length, 3);
  assert.equal(exported.generator.seed, "AT-01");
});

test("默认存档只读取同目录 JSON，按自然顺序跳过损坏文件并恢复编辑结果", async () => {
  const links = ["manifest.json", "../bad.json", "sub/test.json", "https://example.com/x.json", "README.md",
    "10.json", "2%20%E6%98%9F.JSON", "1.json", "2%20%E6%98%9F.JSON"];
  const doc = fixture(3).doc;
  doc.execute({ type: "removeStar", id: 1 });
  const requests = [];
  const io = vm.runInNewContext(scripts.at(-1) + "\nMapIO", {
    URL, MapDocument, MapFormat, document: { baseURI: "http://localhost/maps/index.html#editor" },
    DOMParser: class {
      parseFromString() {
        return { querySelectorAll: () => links.map(href => ({ getAttribute: () => href })) };
      }
    },
    fetch(url) {
      requests.push(decodeURIComponent(url.pathname));
      return new Response(url.pathname.endsWith(".JSON") ? doc.exportJSON() : "{");
    },
  });
  const result = await io.loadDefault();
  assert.deepEqual(requests, ["/maps/save/manifest.json", "/maps/save/", "/maps/save/1.json", "/maps/save/2 星.JSON"]);
  assert.equal(result.doc.exportJSON(), doc.exportJSON());
  assert.equal(result.doc.dirty, false);
  links.splice(0, links.length, "broken.json");
  await assert.rejects(io.loadDefault(), /没有可用/);
  links.length = 0;
  assert.equal(await io.loadDefault(), null);
});

test("Pages 发布生成独立索引，项目子路径无需目录列表即可启动", async t => {
  const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
  const buildPages = require("../scripts/build-pages");
  const root = mkdtempSync(join(require("node:os").tmpdir(), "atlas-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const folder of ["core", "editor", "files", "migration", "paint", "ui", "save", "save/sub.json"]) {
    mkdirSync(join(root, folder));
  }
  const output = join(root, "site");
  writeFileSync(join(root, "paint", "svg.js"), "// 绘图");
  writeFileSync(join(root, "paint", "star-art.test.js"), "// 测试");
  writeFileSync(join(root, "ui", "dom.js"), "// 公共界面");
  writeFileSync(join(root, "ui", "controls.test.js"), "// 测试");
  const manifest = join(root, "save", "manifest.json");
  const local = '{"source":"directory"}';
  writeFileSync(manifest, local);
  const doc = fixture(2).doc;
  writeFileSync(join(root, "save", "10.json"), "{}");
  writeFileSync(join(root, "save", "2 星#%.json"), doc.exportJSON());
  assert.deepEqual(buildPages(root, output), ["2 星#%.json", "10.json"]);
  assert.equal(readFileSync(join(output, "paint", "svg.js"), "utf8"), "// 绘图");
  assert.throws(() => readFileSync(join(output, "paint", "star-art.test.js")), { code: "ENOENT" });
  assert.equal(readFileSync(join(output, "ui", "dom.js"), "utf8"), "// 公共界面");
  assert.throws(() => readFileSync(join(output, "ui", "controls.test.js")), { code: "ENOENT" });
  assert.equal(readFileSync(manifest, "utf8"), local);
  const requests = [];
  const io = vm.runInNewContext(scripts.at(-1) + "\nMapIO", {
    URL, MapDocument, MapFormat, document: { baseURI: "https://example.org/star_map/" },
    fetch(url) {
      requests.push(decodeURIComponent(url.pathname));
      return new Response(readFileSync(join(output, "save", decodeURIComponent(url.pathname.split("/").pop()))));
    },
  });
  assert.equal((await io.loadDefault()).doc.exportJSON(), doc.exportJSON());
  assert.deepEqual(requests, ["/star_map/save/manifest.json", "/star_map/save/2 星#%.json"]);
  writeFileSync(join(output, "save", "manifest.json"), '{"files":[]}');
  assert.equal(await io.loadDefault(), null);
  assert.equal(requests.length, 3);
});

test("默认入口刷新继续查找存档，空目录随机生成，显式种子优先", async () => {
  const source = ["map-state", "router", "application"].map(name =>
    readFileSync(join(__dirname, "../core/" + name + ".js"), "utf8"));
  let calls = 0;
  async function boot(search, doc) {
    const context = {
      URLSearchParams, MapDocument, crypto, window: new EventTarget(),
      location: { pathname: "/index.html", search, hash: "#overview" },
      history: { replaceState() {} }, document: { querySelectorAll: () => [] },
      MapIO: { loadDefault() { calls++; return doc ? { doc, message: "已载入" } : null; } },
      installFileMenu() {},
    };
    const app = vm.runInNewContext(source.slice(0, 2).join("\n") + "\nAtlas", context);
    app.loadTemplates = app.startRouter = app.message = () => {};
    app.show = function(view) { this.view = view; this.update(); };
    await vm.runInNewContext(source[2], context);
    return app;
  }
  const saved = fixture(3).doc;
  const loaded = await boot("", saved);
  assert.equal(loaded.doc, saved);
  assert.equal(loaded.url, "/index.html#overview");
  const random = await boot("?count=2");
  assert.equal(random.doc.galaxy.stars.length, 2);
  assert.equal(random.url, "/index.html?count=2#overview");
  assert.notEqual(random.doc.generator.seed, (await boot("")).doc.generator.seed);
  const explicit = await boot("?seed=QA&count=1", saved);
  assert.equal(explicit.doc.generator.seed, "QA");
  assert.equal(calls, 3);
});

test("刷新提示保护未保存修改、草稿和写入中的副本", async () => {
  const events = new EventTarget();
  const app = {
    loadTemplates() {},
    parse() { return { view: "overview", params: new URLSearchParams() }; },
    startRouter() {},
    activate(doc) { this.doc = doc; },
  };
  await vm.runInNewContext(readFileSync(join(__dirname, "../core/application.js"), "utf8"), {
    Atlas: app, MapDocument, URLSearchParams, window: events,
    location: { search: "?seed=离开测试&count=2", hash: "" },
    installFileMenu() {},
  });
  function warned() {
    const event = new Event("beforeunload", { cancelable: true });
    Object.defineProperty(event, "returnValue", { writable: true });
    events.dispatchEvent(event);
    return event.defaultPrevented && event.returnValue;
  }
  assert.equal(warned(), false);
  app.saving = true;
  assert.equal(warned(), true);
  app.saving = false;
  app.pending = true;
  assert.equal(warned(), true);
  app.pending = false;
  app.doc.execute({ type: "metadata", name: "修改名称", description: "" });
  assert.equal(warned(), true);
  app.doc.markExported();
  assert.equal(warned(), false);
  app.doc.undo();
  assert.equal(warned(), true);
  app.doc.redo();
  assert.equal(warned(), false);
});
