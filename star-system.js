const planetTypes = ["ocean", "rocky", "ice", "gas"];

class Planet {
  constructor({ id, orbitOrder, phase, sizeClass, type }) {
    this.id = id;
    this.orbitOrder = orbitOrder;
    this.phase = phase;
    this.sizeClass = sizeClass;
    this.type = type;
  }

  static generate({ first, second }, index) {
    return new Planet({
      id: index + 1,
      orbitOrder: index + 1,
      phase: first + index * 2.4 + second * 0.01,
      sizeClass: (second + index) % 5,
      type: planetTypes[(first + index) % planetTypes.length],
    });
  }

  positionOnOrbit(radiusX, radiusY) {
    return { x: radiusX * Math.cos(this.phase), y: radiusY * Math.sin(this.phase) };
  }
}

function generatePlanets(seed) {
  const count = 3 + ((seed.first + seed.second) % 5);
  return Array.from({ length: count }, (_, index) => Planet.generate(seed, index));
}

class StarSystem {
  constructor({ id, name, generationSeed, primaryStar, planets, sites = [] }) {
    this.id = id;
    this.name = name;
    this.generationSeed = generationSeed;
    this.primaryStar = primaryStar;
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

if (typeof module !== "undefined") module.exports = { Planet, StarSystem, SystemNode };
