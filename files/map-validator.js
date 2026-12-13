function validateSystemBodies(system, version = 3, prefix = "") {
  const { primaryStar, planets, nextPlanetId, generationSeed, name } = system;
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  function check(ok, message) {
    if (!ok) throw new Error(prefix + message);
  }
  check(typeof primaryStar?.hot === "boolean" && !Array.isArray(primaryStar), "恒星属性无效");
  const star = { hot: primaryStar.hot };
  if (version >= 2 && primaryStar.spectralType !== undefined) {
    check(["M", "K", "G", "F", "A"].includes(primaryStar.spectralType), "光谱型无效");
    star.spectralType = primaryStar.spectralType;
  }
  check(Array.isArray(planets), "行星列表无效");
  const ids = new Set(), orders = new Set(), names = new Set();
  const legacy = version === 1;
  if (!legacy) check(integer(nextPlanetId), "下一行星编号无效");
  let previous = 0;
  let oldDistances;
  const bodies = planets.map((planet, i) => {
    check(planet && typeof planet === "object" && !Array.isArray(planet), "行星记录无效");
    const { id, orbitOrder, phase, sizeClass, type, relativeOrbit } = planet;
    check(integer(id) && !ids.has(id) && integer(orbitOrder) && orbitOrder > 0 &&
      !orders.has(orbitOrder) && Number.isFinite(phase) && integer(sizeClass) &&
      sizeClass <= 4 && planetTypes.includes(type), "行星属性无效");
    ids.add(id);
    orders.add(orbitOrder);
    const body = { id, orbitOrder, phase, sizeClass, type };
    if (legacy) return body;
    check(id < nextPlanetId, "下一行星编号必须大于已有编号");
    // 早期存档没有行星数量限制，允许保留按同一种子生成的超远轨道。
    if (relativeOrbit > orbitLimits.max && !oldDistances) {
      const count = Math.ceil((Math.log(Number.MAX_VALUE) - Math.log(0.2)) / Math.log(1.5));
      oldDistances = new Set(relativeOrbits(generationSeed, count));
    }
    check(orbitOrder === i + 1 && Number.isFinite(relativeOrbit) && relativeOrbit > previous &&
      relativeOrbit >= orbitLimits.min && (relativeOrbit <= orbitLimits.max || oldDistances?.has(relativeOrbit)),
      "轨道距离越界、重复或顺序错误");
    previous = body.relativeOrbit = relativeOrbit;
    if (planet.name !== undefined) {
      check(typeof planet.name === "string" && planet.name.trim(), "行星名称无效");
      body.name = planet.name.trim();
    }
    const label = body.name || name.trim() + " " + orbitNumber(i + 1);
    check(!names.has(label), "行星名称重复：" + label);
    names.add(label);
    return body;
  });
  if (legacy) {
    const distances = relativeOrbits(generationSeed, bodies.length);
    bodies.forEach((p, i) => {
      check(Number.isFinite(distances[i]) && Number.isSafeInteger(p.id + 1), "旧版行星数据超出可表示范围");
      p.relativeOrbit = distances[i];
      p.orbitOrder = i + 1;
    });
  }
  const result = { primaryStar: star, planets: bodies, nextPlanetId: legacy ? undefined : nextPlanetId,
    asteroidBelts: [], nextBeltId: 1 };
  if (version < 3) return result;
  const { asteroidBelts, nextBeltId } = system;
  check(Array.isArray(asteroidBelts) && asteroidBelts.length <= 8, "小行星带列表无效");
  check(integer(nextBeltId) && nextBeltId > 0, "下一小行星带编号无效");
  result.nextBeltId = nextBeltId;
  const beltIds = new Set();
  for (const belt of asteroidBelts) {
    check(belt && typeof belt === "object" && !Array.isArray(belt), "小行星带记录无效");
    const { id, innerOrbit, outerOrbit, density, composition } = belt;
    check(integer(id) && id > 0 && id < nextBeltId && !beltIds.has(id), "小行星带编号无效");
    beltIds.add(id);
    check(typeof composition === "string" && Object.hasOwn(beltTypes, composition) &&
      integer(density) && density >= 1 && density <= 100, "小行星带组成或密度无效");
    check(Number.isFinite(innerOrbit) && Number.isFinite(outerOrbit) && innerOrbit >= orbitLimits.min &&
      outerOrbit <= orbitLimits.max && outerOrbit >= innerOrbit * clearance * (1 - 1e-12), "小行星带边界无效，带宽至少为内半径的 5%");
    check(!result.asteroidBelts.length || innerOrbit > result.asteroidBelts.at(-1).outerOrbit, "小行星带顺序或间距无效");
    if (belt.name !== undefined) check(typeof belt.name === "string" && belt.name.trim(), "小行星带名称无效");
    const label = belt.name?.trim() || name.trim() + " 小行星带 " + String.fromCharCode(65 + result.asteroidBelts.length);
    check(!names.has(label), "天体名称重复：" + label);
    names.add(label);
    result.asteroidBelts.push(new AsteroidBelt({ ...belt, name: belt.name?.trim() }));
  }
  check(!orbitConflicts(result).length, "小行星带与相邻轨道须间隔至少 5%");
  return result;
}

function validateMapFile(data) {
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  const object = v => v && typeof v === "object" && !Array.isArray(v);
  const text = value => typeof value === "string" && value.trim().length > 0;
  check(data?.format === "astral-atlas", "文件格式错误，请选择 Astral Atlas 星图");
  check([1, 2, 3, 4, 5].includes(data.version), "不支持此存档版本，仅支持 V1 至 V5");
  const { metadata, generator, galaxy } = data;
  check(object(metadata) && text(metadata.name) && typeof metadata.description === "string", "地图属性无效");
  for (const date of [metadata.createdAt, metadata.updatedAt])
    check(text(date) && Number.isFinite(Date.parse(date)), "地图时间无效");
  check(object(generator) && typeof generator.seed === "string", "地图种子无效");
  const { type, seed, baseCount } = generator;
  check(integer(baseCount) && (type === "empty" ? baseCount === 0 :
    type === "seeded" && baseCount >= 1 && baseCount <= 1000), "创建方式或初始数量无效");
  check(object(galaxy) && Array.isArray(galaxy.stars) && Array.isArray(galaxy.edges), "缺少星系或航线数组");
  const { width, height, nextId } = galaxy;
  check([width, height].every(n => Number.isFinite(n) && n > 0), "地图尺寸必须为有限正数");
  check(integer(nextId), "下一编号无效");
  const ids = new Set(), names = new Set(), pairs = new Set();
  const stars = galaxy.stars.map((entry, i) => {
    const prefix = "第 " + (i + 1) + " 个星系";
    check(object(entry?.system) && object(entry.position), prefix + "缺少实体或位置");
    const { id, name, generationSeed, generationVersion = 1, sites } = entry.system;
    const { x, y } = entry.position;
    check(integer(id) && !ids.has(id), prefix + "编号无效或重复");
    check(id < nextId, "下一编号必须大于所有星系编号");
    check(text(name) && !names.has(name.trim()), prefix + "名称为空或重复");
    ids.add(id);
    names.add(name.trim());
    check(Number.isFinite(x) && x >= 0 && x <= width &&
      Number.isFinite(y) && y >= 0 && y <= height, prefix + "坐标越界");
    check(integer(generationSeed?.first) && integer(generationSeed?.second), prefix + "生成种子无效");
    check([1, 2].includes(generationVersion), prefix + "生成版本无效");
    check(Array.isArray(sites), prefix + "的设施列表无效");
    const note = data.version >= 4 && entry.note !== undefined ? entry.note : "";
    check(typeof note === "string" && [...note].length <= 2000, prefix + "备注必须是 2000 字以内的文本");
    // 设施尚无固定模型，仅作为 JSON 数据原样往返。
    return {
      system: {
        id, name: name.trim(), generationVersion, generationSeed: { first: generationSeed.first, second: generationSeed.second },
        ...validateSystemBodies(entry.system, data.version, prefix), sites: structuredClone(sites),
      },
      position: { x, y }, ...(note ? { note } : {}),
    };
  });
  const edges = galaxy.edges.map((edge, i) => {
    const a = edge?.a, b = edge?.b;
    check(ids.has(a) && ids.has(b) && a !== b, "第 " + (i + 1) + " 条航线端点无效");
    const key = Math.min(a, b) + ":" + Math.max(a, b);
    check(!pairs.has(key), "存在重复航线");
    pairs.add(key);
    return { a, b };
  });
  const { name, description, createdAt, updatedAt } = metadata;
  return {
    ...(data.version === 5 ? { drawing: structuredClone(Drawing.validate(data.drawing, { byId: ids, width, height })) } : {}),
    format: "astral-atlas", version: data.version, metadata: { name, description, createdAt, updatedAt },
    generator: { type, seed, baseCount }, galaxy: { width, height, nextId, stars, edges },
  };
}
