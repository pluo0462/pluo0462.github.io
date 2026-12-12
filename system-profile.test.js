const test = require("node:test");
const assert = require("node:assert/strict");
const { buildGalaxy } = require("./galaxy-generator");
const { StarSystem, SystemNode, orderPlanets, orbitGaps, fitsGap } = require("./star-system");
const { generateSystemProfile, featureNotes } = require("./system-profile");

test("小行星带在较宽间隙内稳定生成，不改变已有行星档案", () => {
  const { stars } = buildGalaxy("AT-01", 80);
  assert.equal(stars.filter(s => s.system.asteroidBelts.length).length, 27);
  for (const { system } of stars) {
    assert.ok(system.asteroidBelts.length <= 1);
    if (!system.asteroidBelts.length) continue;
    const [belt] = system.asteroidBelts;
    const gap = orbitGaps(system, "belt", belt.id).find(g => fitsGap(g, belt.innerOrbit, belt.outerOrbit));
    assert.ok(gap.right.start / gap.left.end >= 1.8);
    assert.ok(belt.density >= 20 && belt.density <= 90);
    const profile = generateSystemProfile(system);
    assert.deepEqual(profile.planets, generateSystemProfile(new StarSystem({ ...system, asteroidBelts: [] })).planets);
    assert.deepEqual(profile, generateSystemProfile(new StarSystem(JSON.parse(JSON.stringify(system)))));
    assert.equal(profile.bodies.filter(b => b.id === 1).length, 2);
  }
});

test("纯环带星系、资源变化、改名与光谱缩放", () => {
  const system = StarSystem.create("AT-01", 3, "云河");
  system.planets = [];
  system.asteroidBelts = [];
  const belt = system.addBelt();
  const profile = () => generateSystemProfile(system).asteroidBelts[0];
  assert.equal((belt.innerOrbit + belt.outerOrbit) / 2, 2.5);
  const first = profile();
  assert.equal(first.habitability, undefined);
  assert.equal(Object.keys(first.resources).length, 4);
  belt.name = "碎星";
  system.primaryStar.spectralType = "M";
  const red = profile();
  system.primaryStar.spectralType = "A";
  const white = profile();
  assert.deepEqual(white.resources, first.resources);
  assert.deepEqual(white.textureSeed, first.textureSeed);
  assert.ok(white.orbit.inner > red.orbit.inner && white.orbit.outer > red.orbit.outer);
  belt.composition = "metallic";
  belt.density = 1;
  const low = profile();
  belt.density = 100;
  assert.ok(profile().resources["金属矿物"] > low.resources["金属矿物"]);
  belt.composition = "icy";
  assert.ok(profile().resources["水资源"] > profile().resources["金属矿物"]);
  belt.innerOrbit = 0.01;
  belt.outerOrbit = 1000;
  assert.throws(() => system.addPlanet(), /空间/);
  assert.throws(() => system.addBelt(), /空间/);
});

test("光谱型覆盖缩放轨道，恢复自动后档案一致", () => {
  const system = StarSystem.create("AT-01", 2, "星桥");
  const original = generateSystemProfile(system);
  system.primaryStar.spectralType = original.star.spectralType === "M" ? "A" : "M";
  const changed = generateSystemProfile(system);
  const ratio = Math.sqrt(changed.star.luminosity / original.star.luminosity);
  assert.notEqual(ratio, 1);
  changed.planets.forEach((planet, i) => {
    const old = original.planets[i];
    assert.ok(Math.abs(planet.orbit.distance / old.orbit.distance - ratio) < 1e-10);
    assert.notEqual(planet.orbit.period, old.orbit.period);
    assert.equal(planet.environment.temperature, old.environment.temperature);
    assert.deepEqual(planet.appearance, old.appearance);
  });
  delete system.primaryStar.spectralType;
  assert.deepEqual(generateSystemProfile(system), original);
});

test("删内轨、跨轨和删空不改变其他行星身份，支持 32 颗行星", () => {
  const system = StarSystem.create("AT-01", 5, "星桥");
  const last = system.planets.at(-1);
  last.name = "新伊甸";
  const before = generateSystemProfile(system).planets.at(-1);
  system.planets.shift();
  orderPlanets(system.planets);
  assert.deepEqual(generateSystemProfile(system).planets.at(-1).orbit, before.orbit);
  last.relativeOrbit = 0.01;
  orderPlanets(system.planets);
  const first = generateSystemProfile(system).planets[0];
  assert.equal(first.id, last.id);
  assert.equal(first.caption, "新伊甸");
  assert.deepEqual(first.appearance, before.appearance);
  system.planets.length = 0;
  assert.equal(generateSystemProfile(system).planets.length, 0);
  const added = system.addPlanet();
  assert.ok(added.id > last.id);
  assert.equal(added.relativeOrbit, 1.31);
  while (system.planets.length < 32) system.addPlanet();
  const planets = generateSystemProfile(system).planets;
  assert.equal(planets[7].name, "星桥 VIII");
  assert.equal(planets[31].caption, "XXXII");
  assert.ok(planets.every((p, i) => p.relativeOrbit <= 1000 && (!i || p.relativeOrbit > planets[i - 1].relativeOrbit)));
  assert.throws(() => system.addPlanet(), /32/);
});

test("重复生成和重新读取存档保持相同，生成档案不改动源数据", () => {
  const node = buildGalaxy("AT-01", 80).stars[0];
  const before = JSON.stringify(node);
  const profile = generateSystemProfile(node.system);
  assert.deepEqual(profile, generateSystemProfile(buildGalaxy("AT-01", 80).stars[0].system));
  assert.deepEqual(profile, generateSystemProfile(SystemNode.fromRecord(JSON.parse(before)).system));
  assert.equal(JSON.stringify(node), before);
  assert.equal(profile.planets[2].type, "terrestrial");
  assert.equal(profile.planets[2].habitability.value, 89);
});

test("旧行星保留类型和相位，手动添加的星系按独立种子生成", () => {
  const saved = JSON.parse(JSON.stringify(StarSystem.create("AT-01", 90, "新星")));
  delete saved.generationVersion;
  saved.planets[0].type = "gas";
  const old = new StarSystem(saved);
  assert.equal(old.generationVersion, 1);
  const planet = generateSystemProfile(old).planets[0];
  assert.equal(planet.phase, saved.planets[0].phase);
  assert.equal(planet.type, "gas");
  assert.equal(planet.habitability, null);
  assert.equal(planet.environment.water, null);
  assert.equal(new StarSystem(saved).planets.length, saved.planets.length);
  const fresh = StarSystem.create("AT-01", 90, "新星");
  assert.equal(fresh.generationVersion, 2);
  assert.deepEqual(generateSystemProfile(fresh), generateSystemProfile(StarSystem.create("AT-01", 90, "新星")));
});

test("千星系的轨道、属性、评分及地貌符合生成约束", () => {
  const types = new Set();
  const spectra = new Set();
  for (const { system } of buildGalaxy("AT-01", 1000).stars) {
    const { star, planets } = generateSystemProfile(system);
    spectra.add(star.spectralType);
    assert.ok(star.zone[1] > star.zone[0] && star.zone[0] > 0);
    assert.ok(planets.length >= 3 && planets.length <= 7);
    planets.forEach((p, i) => {
      types.add(p.type);
      assert.equal(p.orbitOrder, i + 1);
      if (i) {
        const ratio = p.orbit.distance / planets[i - 1].orbit.distance;
        assert.ok(ratio >= 1.5 && ratio <= 2.1);
      }
      assert.ok(p.orbit.period > 0 && Number.isFinite(p.environment.temperature));
      assert.ok(p.physical.gravity > 0);
      assert.ok(p.features.length <= 2 && new Set(p.features).size === p.features.length);
      assert.ok(p.features.every(f => featureNotes[f]));
      assert.ok(Object.values(p.resources).every(amount => amount >= 0 && amount <= 100));
      if (p.giant) assert.equal(p.habitability, null);
      else {
        assert.ok(p.habitability.value >= 0 && p.habitability.value <= 100);
        if (!p.environment.water || !p.environment.pressure) assert.ok(p.habitability.value <= 39);
        if (p.habitability.value < 75) assert.equal(p.resources["生物资源"], 0);
      }
    });
  }
  assert.equal(types.size, 8);
  assert.equal(spectra.size, 5);
});
