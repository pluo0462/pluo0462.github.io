function validateMapFile(data) {
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  const object = v => v && typeof v === "object" && !Array.isArray(v);
  const text = value => typeof value === "string" && value.trim().length > 0;
  check(data?.format === "astral-atlas", "文件格式错误，请选择 Astral Atlas 星图");
  check(data.version === 1, "不支持此存档版本，仅支持 V1");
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
    const { id, name, generationSeed, generationVersion = 1, primaryStar, planets, sites } = entry.system;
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
    check(typeof primaryStar?.hot === "boolean", prefix + "恒星属性无效");
    check(Array.isArray(planets) && Array.isArray(sites), prefix + "的行星或设施列表无效");
    const planetIds = new Set(), orbits = new Set();
    const bodies = planets.map(planet => {
      check(object(planet), prefix + "的行星记录无效");
      const { id, orbitOrder, phase, sizeClass, type } = planet;
      check(integer(id) && !planetIds.has(id) && integer(orbitOrder) && orbitOrder > 0 &&
        !orbits.has(orbitOrder) && Number.isFinite(phase) && integer(sizeClass) &&
        sizeClass <= 4 && planetTypes.includes(type), prefix + "的行星属性无效");
      planetIds.add(id);
      orbits.add(orbitOrder);
      return { id, orbitOrder, phase, sizeClass, type };
    });
    // 设施尚无固定模型，仅作为 JSON 数据原样往返。
    return {
      system: {
        id, name: name.trim(), generationVersion, generationSeed: { first: generationSeed.first, second: generationSeed.second },
        primaryStar: { hot: primaryStar.hot }, planets: bodies, sites: structuredClone(sites),
      },
      position: { x, y },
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
    format: "astral-atlas", version: 1, metadata: { name, description, createdAt, updatedAt },
    generator: { type, seed, baseCount }, galaxy: { width, height, nextId, stars, edges },
  };
}
