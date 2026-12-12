const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { buildGalaxy } = require("../galaxy-generator");
const { systemRandom, SystemNode, orbitLimits } = require("../star-system");
const AtlasProfile = require("../system-profile");

test("椭圆轨道坐标反算、按键锁定和边界", () => {
  const source = ["system-map", "../system-interaction"]
    .map(name => readFileSync(join(__dirname, name + ".js"), "utf8")).join("\n");
  const { orbitProjection, orbitFromPoint } = vm.runInNewContext(
    source + "\n({ orbitProjection, orbitFromPoint })", { orbitLimits });
  const profile = AtlasProfile.generateSystemProfile(buildGalaxy("AT-01", 80).stars[0].system);
  const scale = Math.sqrt(profile.star.luminosity);
  const projection = orbitProjection(profile);
  for (const planet of profile.planets) {
    const r = projection.project(planet.orbit.distance);
    const x = r * Math.cos(planet.phase), y = r * 0.64 * Math.sin(planet.phase);
    const point = orbitFromPoint(x, y, projection, scale, planet, {});
    assert.ok(Math.abs(point.relativeOrbit - planet.relativeOrbit) < 1e-9);
    assert.ok(Math.abs(Math.cos(point.phase) - Math.cos(planet.phase)) < 1e-9);
    assert.equal(orbitFromPoint(0, 0, projection, scale, planet, { shiftKey: true }).relativeOrbit, planet.relativeOrbit);
    assert.equal(orbitFromPoint(0, 100, projection, scale, planet, { altKey: true }).phase, planet.phase);
    assert.equal(orbitFromPoint(0, 100, projection, scale, planet, {}).phase, Math.PI / 2);
  }
  for (const planets of [[], profile.planets.slice(0, 1)]) {
    const p = orbitProjection({ ...profile, planets });
    assert.ok(Number.isFinite(p.inverse(82)));
  }
});

function element(tag) {
  return {
    tag, attrs: {}, children: [],
    append(child) { this.children.push(child); },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    replaceChildren() { this.children = []; },
    getBBox() { return { x: 0, y: 0, width: 24, height: 12 }; },
    classList: { contains() { return false; } },
  };
}

function setup() {
  const frames = new Set();
  const source = ["svg", "star-art", "body-art", "system-map", "label-layout", "star-map"]
    .map(name => readFileSync(join(__dirname, name + ".js"), "utf8")).join("\n");
  const api = vm.runInNewContext(source + `
    ({ AtlasStarArt, renderBody, createStarMap, UniformGrid, placeLabel,
       drawSystemOrbits, drawBodyThumbnail, drawBodyPortrait })`, {
    systemRandom, AtlasProfile, document: { createElementNS: (_, tag) => element(tag) },
    requestAnimationFrame(fn) { frames.add(fn); return fn; },
    cancelAnimationFrame(fn) { frames.delete(fn); },
    performance: { now: () => 0 },
  });
  function tick() {
    const tasks = [...frames];
    frames.clear();
    tasks.forEach(fn => fn());
  }
  return { ...api, frames, tick };
}

test("环带跨间隙拖动，经过行星时报警，移出后恢复并保持带宽", () => {
  const model = require("../star-system");
  const source = readFileSync(join(__dirname, "../system-interaction.js"), "utf8");
  const move = vm.runInNewContext(source + "\nmoveBelt", { ...model });
  const belt = { innerOrbit: 2.5, outerOrbit: 3.5 };
  const planets = [{ relativeOrbit: 2 }, { relativeOrbit: 4 }];
  const conflicts = b => model.orbitConflicts({ planets, asteroidBelts: [b] });
  assert.equal(conflicts(belt).length, 0);
  const crossing = move(belt, null, 1);
  assert.equal(conflicts(crossing)[0].overlap, true);
  assert.equal(conflicts(move(belt, null, 1.6))[0].overlap, false);
  const beyond = move(crossing, null, 1);
  assert.equal(conflicts(beyond).length, 0);
  assert.deepEqual({ ...beyond }, { innerOrbit: 4.5, outerOrbit: 5.5 });
  assert.equal(conflicts(move(belt, "outer", 0.5))[0].overlap, true);
  assert.equal(conflicts(move(belt, "inner", -0.5))[0].overlap, true);
  assert.equal(move(belt, "outer", -50).outerOrbit, 2.5 * 1.05);
  assert.equal(move(belt, "inner", 50).innerOrbit, 3.5 / 1.05);
  assert.equal(move(belt, "inner", -50).innerOrbit, model.orbitLimits.min);
  assert.equal(move(belt, "outer", 2000).outerOrbit, model.orbitLimits.max);
});

test("行星穿带、环带互相覆盖及临界安全间隔", () => {
  const { orbitConflicts } = require("../star-system");
  const belt = { innerOrbit: 2, outerOrbit: 4 };
  const check = relativeOrbit => orbitConflicts({ planets: [{ relativeOrbit }], asteroidBelts: [belt] });
  for (const distance of [2, 3, 4]) assert.equal(check(distance)[0].overlap, true);
  for (const distance of [2 / 1.05, 4 * 1.05]) assert.equal(check(distance).length, 0);
  const other = { innerOrbit: 1, outerOrbit: 5 };
  assert.equal(orbitConflicts({ planets: [], asteroidBelts: [other, belt] })[0].overlap, true);
});

test("满载星系的 32 颗行星和 8 条环带可独立选择，碎石按六条路径合并", () => {
  const { drawSystemOrbits, drawBodyThumbnail, drawBodyPortrait } = setup();
  const { system } = buildGalaxy("AT-01", 3).stars[1];
  while (system.asteroidBelts.length < 8) system.addBelt();
  assert.throws(() => system.addBelt(), /8/);
  while (system.planets.length < 32) system.addPlanet();
  const profile = AtlasProfile.generateSystemProfile(system);
  const points = drawSystemOrbits(element("svg"), profile, profile.bodies);
  assert.equal(points.length, 41);
  points.forEach(({ marker }, i) => {
    assert.equal(marker.attrs["data-index"], String(i));
    const body = profile.bodies[i];
    if (i > 1) assert.ok(body.orbit.distance > profile.bodies[i - 1].orbit.distance);
    if (body.kind !== "belt") return;
    assert.equal(find(marker, "path").length, 6);
    const card = element("button"), portrait = element("svg");
    drawBodyThumbnail(card, body, i);
    drawBodyPortrait(portrait, body, true);
    assert.equal(find(card, "path").length, 6);
    assert.equal(find(portrait, "path").length, 6);
  });
});

test("轨道图、缩略图与头像绘制保留天体顺序和选择目标", () => {
  const { drawSystemOrbits, drawBodyThumbnail, drawBodyPortrait } = setup();
  const profile = AtlasProfile.generateSystemProfile(buildGalaxy("AT-01", 80).stars[0].system);
  const bodies = [profile.star, ...profile.planets];
  const chart = element("svg"), portrait = element("svg");
  const points = drawSystemOrbits(chart, profile, bodies);
  assert.equal(points.length, bodies.length);
  assert.equal(points[0].caption, "恒星");
  assert.equal(find(chart, "ellipse").filter(node => node.attrs["data-index"]).length, profile.planets.length);
  points.forEach(({ marker, orbit }, i) => {
    assert.equal(marker.attrs["data-index"], String(i));
    if (i) assert.equal(orbit.attrs["data-index"], String(i));
    const card = element("button");
    drawBodyThumbnail(card, bodies[i], i);
    assert.equal(find(card, "svg").length, 1);
    drawBodyPortrait(portrait, bodies[i], i !== 0);
    assert.equal(portrait.children.length, 1);
    assert.equal(portrait.children[0].attrs.class === "star-art", i === 0);
  });
});

function find(root, tag) {
  return [...(root.tag === tag ? [root] : []), ...root.children.flatMap(child => find(child, tag))];
}

test("五种光谱与档案一致，读取、缓存、生成纹理不影响存档", () => {
  const { AtlasStarArt: art, renderBody } = setup();
  const stars = buildGalaxy("AT-01", 80).stars;
  for (const id of [1, 0, 10, 3, 14]) {
    const { system } = stars[id];
    const before = JSON.stringify(stars[id]);
    const star = art.getProfile(system);
    assert.equal(art.getProfile(system), star);
    assert.deepEqual(star, AtlasProfile.generateSystemProfile(system).star);
    assert.deepEqual(star, art.getProfile(SystemNode.fromRecord(JSON.parse(before)).system));
    const map = element("svg"), portrait = element("svg");
    const handle = art.render(map, star, { level: 0, key: "test", radius: 73 });
    art.updateDetail(handle, 1);
    assert.equal(find(map, "filter").length, 0);
    art.updateDetail(handle, 2);
    renderBody(portrait, star, 73, "test", true);
    assert.equal(JSON.stringify(map), JSON.stringify(portrait));
    assert.equal(find(map, "circle").filter(n => n.attrs.opacity === "0.23").length, 48);
    assert.equal(find(map, "feTurbulence").length, 1);
    assert.equal(find(map, "stop")[0].attrs["stop-color"], star.color);
    assert.equal(JSON.stringify(stars[id]), before);
  }
});

test("半径压缩、激活放大和缩放缓冲区", () => {
  const { AtlasStarArt: art } = setup();
  assert.equal(art.getMapRadius({ radius: 0.01 }), 2.5);
  assert.equal(art.getMapRadius({ radius: 1 }), 3.7);
  assert.equal(art.getMapRadius({ radius: 30 }, true), art.maxMapRadius);
  for (const [size, previous, expected] of [
    [11, 0, 0], [12, 0, 1], [10, 1, 1], [9, 1, 0], [32, 0, 2],
    [31, 1, 1], [28, 2, 2], [27, 2, 1], [8, 2, 0],
  ]) assert.equal(art.getDetailLevel(size, previous), expected);
});

test("全图共享光谱，放大分帧，平移释放，重绘和退出取消任务", () => {
  const { createStarMap, tick, frames } = setup();
  const galaxy = buildGalaxy("AT-01", 80);
  const world = element("g");
  let scale = 1, offset = 0;
  world.ownerSVGElement = {
    getScreenCTM: () => ({ a: scale, d: scale, e: offset, f: 0 }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960 * scale, height: 610 * scale }),
  };
  const render = createStarMap(world, { ...galaxy, edges: [] });
  const layout = render();
  layout();
  tick();
  assert.equal(find(world, "use").length, 80);
  assert.equal(find(world, "radialGradient").length, 5);
  assert.equal(find(world, "filter").length, 0);
  scale = 3;
  layout.viewChanged();
  tick();
  assert.equal(find(world, "radialGradient").length, 15);
  assert.equal(find(world, "filter").length, 0);
  scale = 8;
  layout.viewChanged();
  layout.viewChanged();
  tick();
  assert.equal(find(world, "filter").length, 8);
  offset = 20000;
  layout.viewChanged();
  tick();
  assert.equal(find(world, "filter").length, 0);
  offset = 0;
  layout.viewChanged();
  tick();
  const next = render();
  assert.equal(frames.size, 0);
  assert.equal(find(world, "radialGradient").length, 5);
  next();
  tick();
  next.dispose();
  assert.equal(frames.size, 0);
});

test("跨网格避让放大后的星核，保留行星程序化滤镜", () => {
  const { placeLabel, UniformGrid, renderBody } = setup();
  const grid = new UniformGrid();
  const star = { position: { x: 0, y: 0 } };
  grid.insert({ position: { x: 33, y: -12 } }, 33, -12, 33, -12);
  const label = placeLabel(star, { x: 0, y: 0, width: 19, height: 12 }, grid, new UniformGrid(), () => 5.5);
  assert.ok(label.x < 0);
  const root = element("svg");
  const { planets } = AtlasProfile.generateSystemProfile(buildGalaxy("AT-01", 80).stars[0].system);
  renderBody(root, planets[0], 98, "hero", true);
  assert.equal(find(root, "feTurbulence").length, 1);
  assert.equal(find(root, "g").some(n => n.attrs.class === "star-art"), false);
});

test("窄屏能放大至精细级，缩放、定位及复位均通知视口，离开时解除观察", () => {
  const buttons = { plus: {}, minus: {}, fit: {} };
  let changes = 0, disconnected = false;
  const controller = new AbortController();
  const createViewport = vm.runInNewContext(
    readFileSync(join(__dirname, "map-viewport.js"), "utf8") + "\ncreateMapViewport", {
      document: { getElementById: id => buttons[id] },
      ResizeObserver: class {
        observe() {}
        disconnect() { disconnected = true; }
      },
    },
  );
  const map = { ...element("svg"), clientWidth: 360, clientHeight: 400, addEventListener() {} };
  const viewport = createViewport(map, () => {}, {
    signal: controller.signal, onViewChange() { changes++; },
  });
  viewport({ width: 960, height: 610 });
  for (let i = 0; i < 12; i++) buttons.plus.onclick();
  assert.ok(viewport.getScale() * 360 / 960 * 5 >= 32);
  viewport.center({ x: 420, y: 320 });
  buttons.fit.onclick();
  assert.equal(viewport.getScale(), 1);
  assert.equal(changes, 15);
  controller.abort();
  assert.ok(disconnected);
});
