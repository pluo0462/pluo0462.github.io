const AtlasProfile = (({ systemRandom, orbitNumber, beltTypes, orbitGaps, fitsGap }) => {
  // 光谱、名称、颜色、温度、质量和半径区间，按生成概率累加。
  const spectra = [
    [0.35, "M", "红矮星", "#ff8059", 2400, 3700, 0.1, 0.6, 0.14, 0.62],
    [0.60, "K", "橙矮星", "#ffae55", 3700, 5200, 0.6, 0.9, 0.62, 0.9],
    [0.82, "G", "黄矮星", "#ffdf85", 5200, 6000, 0.9, 1.1, 0.9, 1.15],
    [0.95, "F", "黄白主序星", "#fff5d6", 6000, 7500, 1.1, 1.5, 1.15, 1.6],
    [1, "A", "白色主序星", "#b4d9ff", 7500, 10000, 1.5, 2.4, 1.6, 2.3],
  ];
  const resourceNames = ["金属矿物", "水资源", "稀有元素", "挥发物", "生物资源"];
  const featureNotes = {
    熔岩海: "熔融的岩石汇入低地，冷却的薄壳随热流不断破裂。",
    巨型火山群: "多座火山沿地壳裂隙排列，熔岩流覆盖了早期的撞击坑。",
    巨型撞击盆地: "同心环状的山脊勾勒出一次古老撞击的边界。",
    深层峡谷: "陡峭的谷壁露出了颜色各异的岩层。",
    玻璃沙海: "表层砂粒曾被高温熔结，在斜射光下成片闪烁。",
    环形沙丘: "盛行风绕过盆地边缘，留下多层弧形沙脊。",
    深海裂谷: "狭长的裂谷贯穿海床，谷底可能存在热液活动。",
    环形岛链: "一圈火山岛围绕着古老的塌陷盆地。",
    超级大陆: "大部分陆地连成一片，山脉沿板块交界处延伸。",
    绵延山脉: "地壳受挤压隆起，平行的山脊横跨多个纬度。",
    冰下海洋: "冰壳的形变提示深处可能存在连续的液态水层。",
    极地喷泉: "冰粒与水汽从极区裂隙中喷出，在低空形成弧形羽流。",
    永久风暴: "大型涡旋横跨多条云带，边缘不断卷入周围的气流。",
    彩色云带: "不同高度的云层沿纬线流动，形成明暗相间的条纹。",
    极地极光: "带电粒子沿磁场进入高层大气，在两极形成发光弧带。",
    甲烷云层: "高空的甲烷凝结成薄云，随强风拉成长条。",
  };
  // 名称、亮色、暗色、地球半径区间、密度、反照率、资源上限、地貌。
  const types = {
    lava: ["熔岩行星", "#ff9846", "#501719", 0.45, 1.4, 5.6, 0.13, [100, 0, 90, 10, 0], ["熔岩海", "巨型火山群"]],
    rocky: ["岩石行星", "#e1b594", "#674438", 0.3, 1.5, 5.1, 0.22, [95, 25, 80, 20, 0], ["巨型撞击盆地", "深层峡谷"]],
    desert: ["沙漠行星", "#ffda82", "#994729", 0.6, 1.6, 4.8, 0.35, [75, 12, 95, 30, 0], ["玻璃沙海", "环形沙丘"]],
    ocean: ["海洋行星", "#55d8ed", "#123877", 0.75, 1.7, 4.4, 0.25, [55, 100, 40, 60, 100], ["深海裂谷", "环形岛链"]],
    terrestrial: ["类地行星", "#91d49a", "#16558a", 0.65, 1.45, 5.4, 0.3, [75, 90, 55, 45, 90], ["超级大陆", "绵延山脉"]],
    ice: ["冰冻行星", "#d7f8ff", "#5372ba", 0.4, 1.6, 2.7, 0.65, [35, 100, 45, 85, 0], ["冰下海洋", "极地喷泉"]],
    gas: ["气态巨行星", "#ffe6ac", "#ad634b", 5, 12, 1.2, 0.45, [0, 10, 20, 100, 0], ["永久风暴", "彩色云带"]],
    iceGiant: ["冰巨行星", "#8cf1eb", "#2754a3", 2.6, 5, 1.6, 0.5, [0, 45, 20, 100, 0], ["极地极光", "甲烷云层"]],
  };
  const clamp = x => Math.round(Math.max(0, Math.min(100, x)));

  function generateStarProfile(seed, primaryStar) {
    const random = systemRandom(seed, "star");
    const roll = random();
    const [, spectralType, label, color, t0, t1, m0, m1, r0, r1] =
      spectra.find(row => row[1] === primaryStar.spectralType) ?? spectra.find(row => roll < row[0]);
    const fraction = random();
    const temperature = Math.round(t0 + (t1 - t0) * fraction);
    const mass = m0 + (m1 - m0) * fraction;
    const radius = r0 + (r1 - r0) * fraction;
    const luminosity = radius ** 2 * (temperature / 5772) ** 4;
    const age = 0.5 + random() * Math.min(120, 90 * mass / luminosity);
    const activity = age < 5 || random() < 0.19 ? "高" : random() < 0.5 ? "中" : "低";
    return { ...primaryStar, kind: "star", spectralType, label, color, temperature, mass, radius, luminosity, age, activity,
      zone: [0.95, 1.67].map(x => x * Math.sqrt(luminosity)) };
  }

  function calculateHabitability({ giant, physical, environment }) {
    if (giant) return null;
    const { temperature, atmosphere, pressure, water, radiation } = environment;
    const scores = [
      clamp(100 - Math.abs(temperature - 18) * 1.9),
      atmosphere === "氮氧" ? clamp(100 - Math.abs(pressure - 1) * 45) : pressure ? 15 : 0,
      water ? clamp(100 - Math.abs(water - 65)) : 0,
      clamp(100 - Math.abs(physical.gravity - 1) * 70),
      100 - radiation,
    ];
    const total = scores.reduce((sum, score, i) => sum + score * [0.3, 0.25, 0.2, 0.15, 0.1][i], 0);
    const value = Math.min(!water || !pressure ? 39 : 100, Math.round(total));
    const level = value >= 90 ? 4 : value >= 75 ? 3 : value >= 60 ? 2 : value >= 40 ? 1 : 0;
    return { value, level, label: ["极端", "严苛", "有限", "良好", "卓越"][level],
      scores: Object.fromEntries(["温度", "大气", "液态水", "重力", "辐射环境"].map((key, i) => [key, scores[i]])) };
  }

  function generatePlanetProfile(planet, star, seed, relative) {
    const { id, type } = planet;
    const stream = key => systemRandom(seed, "planet:" + id + ":" + key);
    const [label, light, dark, min, max, baseDensity, albedo, limits, terrain] = types[type];
    const giant = type === "gas" || type === "iceGiant";
    const wet = type === "terrestrial" || type === "ocean";
    const distance = relative * Math.sqrt(star.luminosity);
    const orbit = { distance, period: 365.25 * Math.sqrt(distance ** 3 / star.mass) };
    const size = stream("physical");
    const radius = min + (max - min) * (planet.sizeClass + size()) / 5;
    const density = baseDensity * (0.85 + size() * 0.3);
    const mass = density / 5.51 * radius ** 3;
    const physical = { radius, density, mass, gravity: mass / radius ** 2 };
    const env = stream("environment");
    const atmosphere = giant ? "氢氦" : wet ? "氮氧" : type === "rocky" && env() < 0.6 ? "无"
      : type === "ice" ? "稀薄氮气" : "二氧化碳";
    const pressure = giant ? null : atmosphere === "无" ? 0 : wet ? 0.65 + env() * 0.9
      : type === "ice" ? 0.02 : 0.1 + env() * 3;
    const equilibrium = 278.5 * (star.luminosity * (1 - albedo)) ** 0.25 / Math.sqrt(distance);
    const greenhouse = wet ? 22 + pressure * 16 : (pressure ?? 0) * 15;
    const temperature = Math.round(equilibrium + greenhouse - 273.15);
    const liquid = wet && temperature >= 0 && temperature <= 100;
    const water = giant ? null : liquid ? Math.round(type === "ocean" ? 80 + env() * 19 : 30 + env() * 46) : 0;
    const radiation = clamp(({ 高: 42, 中: 22, 低: 8 })[star.activity] / relative + env() * 15);
    const environment = { temperature, atmosphere, pressure, water, radiation,
      geology: giant ? null : type === "lava" ? "高" : ["低", "中", "高"][Math.floor(env() * 3)] };
    const habitability = calculateHabitability({ giant, physical, environment });
    const minerals = stream("resources");
    const resources = Object.fromEntries(resourceNames.map((name, i) => {
      const base = i === 1 && (wet || type === "ice") ? 0.8 : 0.25;
      const amount = Math.round(limits[i] * (base + (1 - base) * minerals()));
      return [name, i === 4 && (habitability?.value ?? 0) < 75 ? 0 : amount];
    }));
    const featuresRoll = stream("features");
    const roll = featuresRoll();
    const features = (featuresRoll() < 0.5 ? terrain : [...terrain].reverse()).slice(0, roll < 0.45 ? 0 : roll < 0.9 ? 1 : 2);
    const appearance = { light, dark, rings: giant && stream("rings")() < 0.45, seed: { first: stream("appearance")(), second: id } };
    const zone = relative < 0.95 ? "宜居带内侧" : relative <= 1.67 ? "宜居带中" : "宜居带外侧";
    const detail = giant ? "浓厚的氢氦大气遮住了深层结构" : water ? "液态水覆盖约 " + water + "% 的地表"
      : wet ? "水主要以冰或水汽形式存在" : "地质活动程度为" + environment.geology;
    const description = "这颗" + label + "位于" + zone + "，" + detail + "。" +
      (features.length ? "观测记录中可见" + features.join("与") + "。" : "");
    return { ...planet, label, giant, physical, orbit, environment, habitability, resources, features, appearance, description };
  }

  const materials = {
    rocky: [[70, 45, 15, 10], "硅酸盐岩块和撞击碎屑占主导。"],
    metallic: [[95, 80, 5, 5], "高反照率碎片中富含铁镍及稀有金属。"],
    icy: [[20, 15, 95, 85], "水冰与冻结的挥发物覆盖着岩石核心。"],
    mixed: [[60, 45, 55, 40], "岩块、金属碎片和冰质天体混杂分布。"],
  };

  function generateBeltProfile(belt, system, star, index) {
    const { innerOrbit, outerOrbit, composition, density, id } = belt;
    const scale = Math.sqrt(star.luminosity);
    const center = (innerOrbit + outerOrbit) / 2;
    const width = outerOrbit - innerOrbit;
    const factor = (0.5 + density / 100) * Math.max(0.75, Math.min(1.25, Math.sqrt(width / center / 0.3)));
    const [base, description] = materials[composition];
    const resources = {};
    ["金属矿物", "稀有元素", "水资源", "挥发物"].forEach((key, i) => {
      const roll = systemRandom(system.generationSeed, "belt:" + id + ":resource:" + i)();
      resources[key] = clamp(base[i] * factor * (0.85 + roll * 0.3));
    });
    const letter = String.fromCharCode(65 + index);
    const caption = "小行星带 " + letter;
    const gap = orbitGaps(system, "belt", id).find(g => fitsGap(g, innerOrbit, outerOrbit));
    const zone = outerOrbit < 0.95 ? "宜居带内侧" : innerOrbit > 1.67 ? "宜居带外侧"
      : innerOrbit >= 0.95 && outerOrbit <= 1.67 ? "宜居带中" : "与宜居带相交";
    const periods = [innerOrbit, outerOrbit].map(r => 365.25 * Math.sqrt((r * scale) ** 3 / star.mass));
    return { ...belt, kind: "belt", letter, caption: belt.name || caption, name: belt.name || system.name + " " + caption,
      label: beltTypes[composition] + "小行星带", resources, description, zone, gap: gap?.label ?? "轨道冲突",
      orbit: { inner: innerOrbit * scale, outer: outerOrbit * scale, distance: center * scale, periods },
      textureSeed: { first: systemRandom(system.generationSeed, "belt:art:" + id)(), second: id } };
  }

  function generateSystemProfile(system) {
    const { generationSeed, primaryStar, planets, name } = system;
    const star = generateStarProfile(generationSeed, primaryStar);
    const asteroidBelts = system.asteroidBelts.map((belt, i) => generateBeltProfile(belt, system, star, i));
    const profiles = planets.map((planet, i) => ({
      ...generatePlanetProfile(planet, star, generationSeed, planet.relativeOrbit),
      kind: "planet",
      name: planet.name || name + " " + orbitNumber(i + 1),
      caption: planet.name || orbitNumber(i + 1),
    }));
    const bodies = [...profiles, ...asteroidBelts].sort((a, b) => a.orbit.distance - b.orbit.distance);
    return { name, star, planets: profiles, asteroidBelts, bodies: [star, ...bodies] };
  }
  return { generateSystemProfile, generateStarProfile, generatePlanetProfile, calculateHabitability, featureNotes,
    typeLabel: type => types[type][0], spectra, generateBeltProfile };
})(typeof module !== "undefined" ? require("./star-system") : { systemRandom, orbitNumber, beltTypes, orbitGaps, fitsGap });

if (typeof module !== "undefined") module.exports = AtlasProfile;
