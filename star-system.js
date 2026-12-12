// 各属性使用独立序列，增加纹理细节不会改变轨道或资源。
function systemRandom({ first, second }, key) {
  let state = 2166136261;
  for (const ch of first + "/" + second + "/" + key)
    state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let n = Math.imul(state ^ (state >>> 15), state | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

// 以地球接收同等辐照的距离为单位，实际 AU 在打开档案时换算。
function relativeOrbits(seed, count) {
  const random = systemRandom(seed, "orbit");
  let distance = 0.2 + random() * 0.52;
  return Array.from({ length: count }, (_, i) => {
    if (i) distance *= 1.5 + random() * 0.6;
    return distance;
  });
}

const planetTypes = ["lava", "rocky", "desert", "terrestrial", "ocean", "ice", "iceGiant", "gas"];
const orbitLimits = { min: 0.01, max: 1000, count: 32 };
const beltTypes = { rocky: "岩质", metallic: "金属质", icy: "冰质", mixed: "混合型" };
const clearance = 1.05;

class AsteroidBelt {
  constructor({ id, name, composition, density, innerOrbit, outerOrbit }) {
    this.id = id;
    if (name) this.name = name;
    this.composition = composition;
    this.density = density;
    this.innerOrbit = innerOrbit;
    this.outerOrbit = outerOrbit;
  }

  static generate(seed, planets) {
    if (systemRandom(seed, "belt:spawn")() >= 0.35) return [];
    const gap = orbitGaps({ planets, asteroidBelts: [] }, "belt")
      .filter(g => g.left && g.right && g.right.start / g.left.end >= 1.8)
      .sort((a, b) => b.max / b.min - a.max / a.min)[0];
    if (!gap) return [];
    const bounds = defaultBand(gap);
    const center = (bounds.innerOrbit + bounds.outerOrbit) / 2;
    const roll = systemRandom(seed, "belt:composition")();
    const composition = center < 0.95 ? (roll < 0.5 ? "metallic" : "rocky")
      : center > 2.5 ? (roll < 0.8 ? "icy" : "mixed") : (roll < 0.7 ? "mixed" : "rocky");
    return [new AsteroidBelt({ id: 1, ...bounds, composition,
      density: 20 + Math.floor(systemRandom(seed, "belt:density")() * 71) })];
  }
}

// 行星可以跨过其他行星，环带的两侧必须同时避开行星和其他环带。
function orbitGaps(system, kind, id) {
  const obstacles = system.asteroidBelts.flatMap((belt, i) =>
    kind === "belt" && belt.id === id ? [] : [{ start: belt.innerOrbit, end: belt.outerOrbit,
      label: belt.name || "小行星带 " + String.fromCharCode(65 + i), id: belt.id, kind: "belt" }]);
  if (kind === "belt") {
    for (const p of system.planets) obstacles.push({ start: p.relativeOrbit, end: p.relativeOrbit,
      label: p.name || "轨道 " + orbitNumber(p.orbitOrder), id: p.id, kind: "planet" });
  }
  obstacles.sort((a, b) => a.start - b.start);
  return [...obstacles, null].map((right, i) => {
    const left = obstacles[i - 1];
    const min = left ? left.end * clearance : orbitLimits.min;
    const max = right ? Math.min(orbitLimits.max, right.start / clearance) : orbitLimits.max;
    const label = left && right ? left.label + " 与 " + right.label + " 之间"
      : left ? left.label + " 外侧" : right ? right.label + " 内侧" : "全部轨道";
    return { left, right, min, max, label };
  });
}

function fitsGap(gap, inner, outer = inner) {
  return inner >= gap.min * (1 - 1e-12) && outer <= gap.max * (1 + 1e-12);
}

// 拖动允许暂时相交，预览和提交使用同一套间距判断。
function orbitConflicts({ planets, asteroidBelts }) {
  const conflicts = [];
  function compare(belt, other, inner, outer) {
    const separated = belt.outerOrbit * clearance <= inner * (1 + 1e-12) ||
      outer * clearance <= belt.innerOrbit * (1 + 1e-12);
    if (!separated) conflicts.push({
      belt, other, overlap: belt.innerOrbit <= outer && belt.outerOrbit >= inner,
    });
  }
  asteroidBelts.forEach((belt, i) => {
    for (const p of planets) compare(belt, p, p.relativeOrbit, p.relativeOrbit);
    for (const b of asteroidBelts.slice(0, i)) compare(belt, b, b.innerOrbit, b.outerOrbit);
  });
  return conflicts;
}

function clampOrbit(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// 固定宽度移动时，外边界还需满足最小带宽占比。
function bandRange(gap, width) {
  return { min: gap.min, max: Math.min(gap.max - width, width / (clearance - 1)) };
}

function defaultBand(gap) {
  const { min, max, left, right } = gap;
  if (max < min * clearance) return null;
  const center = left && right ? Math.sqrt(left.end * right.start)
    : left ? min * 1.6 : right ? max / 1.6 : 2.5;
  const width = Math.min(max - min, Math.max(min * (clearance - 1),
    left && right ? (right.start - left.end) * 0.4 : center * 0.3));
  const range = bandRange(gap, width);
  const innerOrbit = clampOrbit(center - width / 2, min, range.max);
  return { innerOrbit, outerOrbit: innerOrbit + width };
}

function newBeltBounds(system) {
  const gaps = orbitGaps(system, "belt").filter(g => g.max >= g.min * clearance);
  const internal = gaps.filter(g => g.left && g.right);
  const gap = (internal.length ? internal : gaps).sort((a, b) => b.max / b.min - a.max / a.min)[0];
  return gap && defaultBand(gap);
}

function freePlanetOrbit(system, gap, excludedId) {
  const radii = system.planets.filter(p => p.id !== excludedId && fitsGap(gap, p.relativeOrbit))
    .map(p => p.relativeOrbit);
  const bounds = [gap.min, ...radii, gap.max];
  let ratio = 1, distance;
  for (let i = 1; i < bounds.length; i++) {
    if (bounds[i] / bounds[i - 1] > ratio) {
      ratio = bounds[i] / bounds[i - 1];
      distance = Math.sqrt(bounds[i] * bounds[i - 1]);
    }
  }
  return distance;
}

function newPlanetOrbit(system) {
  const outer = system.planets.at(-1);
  const target = outer ? outer.relativeOrbit * 1.6 : 1.31;
  const gaps = orbitGaps(system, "planet").filter(g => g.max > g.min);
  if (gaps.some(g => fitsGap(g, target))) return target;
  for (const gap of gaps.sort((a, b) => b.max / b.min - a.max / a.min)) {
    const distance = freePlanetOrbit(system, gap);
    if (distance) return distance;
  }
}

function orbitNumber(order) {
  let result = "";
  for (const [value, symbol] of [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]) {
    result += symbol.repeat(Math.floor(order / value));
    order %= value;
  }
  return result;
}

function orderPlanets(planets) {
  planets.sort((a, b) => a.relativeOrbit - b.relativeOrbit);
  planets.forEach((planet, i) => { planet.orbitOrder = i + 1; });
}

function planetType(distance, roll) {
  if (distance < 0.48) return roll < 0.72 ? "lava" : "rocky";
  if (distance < 0.95) return roll < 0.55 ? "rocky" : "desert";
  if (distance <= 1.67)
    return roll < 0.32 ? "terrestrial" : roll < 0.58 ? "ocean" : roll < 0.8 ? "desert" : "rocky";
  if (distance < 3) return roll < 0.35 ? "rocky" : roll < 0.7 ? "ice" : "gas";
  return roll < 0.32 ? "ice" : roll < 0.65 ? "iceGiant" : "gas";
}

class Planet {
  constructor({ id, orbitOrder, phase, sizeClass, type, name, relativeOrbit }) {
    this.id = id;
    this.orbitOrder = orbitOrder;
    this.phase = phase;
    this.sizeClass = sizeClass;
    this.type = type;
    this.relativeOrbit = relativeOrbit;
    if (name) this.name = name;
  }

  static generate(seed, index, distance) {
    const { first, second } = seed;
    return new Planet({
      id: index + 1,
      orbitOrder: index + 1,
      relativeOrbit: distance,
      phase: first + index * 2.4 + second * 0.01,
      sizeClass: (second + index) % 5,
      type: planetType(distance, systemRandom(seed, "type:" + (index + 1))()),
    });
  }

  positionOnOrbit(radiusX, radiusY) {
    return { x: radiusX * Math.cos(this.phase), y: radiusY * Math.sin(this.phase) };
  }
}

function generatePlanets(seed) {
  const count = 3 + ((seed.first + seed.second) % 5);
  return relativeOrbits(seed, count).map((distance, index) => Planet.generate(seed, index, distance));
}

class StarSystem {
  constructor({ id, name, generationSeed, primaryStar, planets, sites = [], generationVersion, nextPlanetId,
    asteroidBelts, nextBeltId }) {
    this.id = id;
    this.name = name;
    this.generationSeed = generationSeed;
    this.primaryStar = primaryStar;
    this.generationVersion = generationVersion ?? (planets === undefined ? 2 : 1);
    this.planets = planets === undefined ? generatePlanets(generationSeed) : planets.map(p => new Planet(p));
    if (this.planets.some(p => p.relativeOrbit == null)) {
      const distances = relativeOrbits(generationSeed, this.planets.length);
      this.planets.forEach((p, i) => { p.relativeOrbit ??= distances[i]; });
      orderPlanets(this.planets);
    }
    this.nextPlanetId = nextPlanetId ?? this.planets.reduce((next, p) => Math.max(next, p.id + 1), 1);
    this.asteroidBelts = planets === undefined && asteroidBelts === undefined
      ? AsteroidBelt.generate(generationSeed, this.planets) : (asteroidBelts ?? []).map(b => new AsteroidBelt(b));
    this.nextBeltId = nextBeltId ?? this.asteroidBelts.reduce((next, b) => Math.max(next, b.id + 1), 1);
    this.sites = sites;
  }

  addBelt(nextId = this.nextBeltId) {
    if (this.asteroidBelts.length >= 8) throw new Error("小行星带已达 8 条");
    if (nextId < this.nextBeltId || !Number.isSafeInteger(nextId + 1)) throw new Error("小行星带编号已达上限");
    const bounds = newBeltBounds(this);
    if (!bounds) throw new Error("没有足够的空间添加小行星带");
    const belt = new AsteroidBelt({ id: nextId, ...bounds, composition: "mixed", density: 55 });
    this.nextBeltId = nextId + 1;
    this.asteroidBelts.push(belt);
    this.asteroidBelts.sort((a, b) => a.innerOrbit - b.innerOrbit);
    return belt;
  }

  addPlanet(nextId = this.nextPlanetId) {
    if (this.planets.length >= orbitLimits.count) throw new Error("行星已达 32 颗");
    if (nextId < this.nextPlanetId || !Number.isSafeInteger(nextId + 1)) throw new Error("行星编号已达上限");
    const distance = newPlanetOrbit(this);
    if (!distance) throw new Error("没有足够的空间添加行星");
    const planet = Planet.generate(this.generationSeed, nextId - 1, distance);
    this.nextPlanetId = nextId + 1;
    this.planets.push(planet);
    orderPlanets(this.planets);
    return planet;
  }

  static create(sectorSeed, id, name) {
    let hash = 2166136261;
    for (const ch of JSON.stringify([sectorSeed, id]))
      hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
    const generationSeed = { first: hash >>> 16, second: hash & 65535 };
    return new StarSystem({ id, name, generationSeed, primaryStar: { hot: false } });
  }
}

class SystemNode {
  constructor(system, { x, y }, note = "") {
    if (note) this.note = note;
    this.system = system;
    this.position = { x, y };
  }

  get id() {
    return this.system.id;
  }

  static fromRecord(record) {
    if (record.system)
      return new SystemNode(new StarSystem(record.system), record.position, record.note);
    const { id, name, hot, seedX, seedY, x, y } = record;
    const generationSeed = { first: seedX ?? Math.round(x), second: seedY ?? Math.round(y) };
    return new SystemNode(new StarSystem({ id, name, generationSeed, primaryStar: { hot } }), { x, y });
  }
}

if (typeof module !== "undefined") module.exports = { Planet, StarSystem, SystemNode, systemRandom, relativeOrbits,
  orbitNumber, orderPlanets, orbitLimits, AsteroidBelt, beltTypes, orbitGaps, fitsGap, orbitConflicts, bandRange, clampOrbit, clearance };
