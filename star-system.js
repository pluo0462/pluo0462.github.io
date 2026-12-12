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

function planetType(distance, roll) {
  if (distance < 0.48) return roll < 0.72 ? "lava" : "rocky";
  if (distance < 0.95) return roll < 0.55 ? "rocky" : "desert";
  if (distance <= 1.67)
    return roll < 0.32 ? "terrestrial" : roll < 0.58 ? "ocean" : roll < 0.8 ? "desert" : "rocky";
  if (distance < 3) return roll < 0.35 ? "rocky" : roll < 0.7 ? "ice" : "gas";
  return roll < 0.32 ? "ice" : roll < 0.65 ? "iceGiant" : "gas";
}

class Planet {
  constructor({ id, orbitOrder, phase, sizeClass, type }) {
    this.id = id;
    this.orbitOrder = orbitOrder;
    this.phase = phase;
    this.sizeClass = sizeClass;
    this.type = type;
  }

  static generate(seed, index, distance) {
    const { first, second } = seed;
    return new Planet({
      id: index + 1,
      orbitOrder: index + 1,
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
  constructor({ id, name, generationSeed, primaryStar, planets, sites = [], generationVersion }) {
    this.id = id;
    this.name = name;
    this.generationSeed = generationSeed;
    this.primaryStar = primaryStar;
    this.generationVersion = generationVersion ?? (planets === undefined ? 2 : 1);
    this.planets = planets === undefined
      ? generatePlanets(generationSeed)
      : planets.map(planet => planet instanceof Planet ? planet : new Planet(planet));
    this.sites = sites;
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

if (typeof module !== "undefined") module.exports = { Planet, StarSystem, SystemNode, systemRandom, relativeOrbits };
