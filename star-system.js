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
  constructor({ id, name, generationSeed, primaryStar, planets, sites = [], generationVersion, nextPlanetId }) {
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
    this.sites = sites;
  }

  addPlanet(nextId = this.nextPlanetId) {
    if (this.planets.length >= orbitLimits.count) throw new Error("行星已达 32 颗");
    if (nextId < this.nextPlanetId || !Number.isSafeInteger(nextId + 1)) throw new Error("行星编号已达上限");
    const outer = this.planets.at(-1);
    let distance = outer ? outer.relativeOrbit * 1.6 : 1.31;
    // 外侧没有空间时，选择对数图上最大的空隙。
    if (distance > orbitLimits.max) {
      const bounds = [orbitLimits.min, ...this.planets.map(p => p.relativeOrbit).filter(r => r < orbitLimits.max), orbitLimits.max];
      let ratio = 1;
      for (let i = 1; i < bounds.length; i++) {
        if (bounds[i] / bounds[i - 1] > ratio) {
          ratio = bounds[i] / bounds[i - 1];
          distance = Math.sqrt(bounds[i] * bounds[i - 1]);
        }
      }
    }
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
  constructor(system, { x, y }) {
    this.system = system;
    this.position = { x, y };
  }

  get id() {
    return this.system.id;
  }

  static fromRecord(record) {
    if (record.system)
      return new SystemNode(new StarSystem(record.system), record.position);
    const { id, name, hot, seedX, seedY, x, y } = record;
    const generationSeed = { first: seedX ?? Math.round(x), second: seedY ?? Math.round(y) };
    return new SystemNode(new StarSystem({ id, name, generationSeed, primaryStar: { hot } }), { x, y });
  }
}

if (typeof module !== "undefined") module.exports = { Planet, StarSystem, SystemNode, systemRandom, relativeOrbits, orbitNumber, orderPlanets, orbitLimits };
