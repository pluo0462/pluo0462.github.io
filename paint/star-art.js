const AtlasStarArt = (() => {
  const profiles = new WeakMap();
  const maxRadius = 4.8;
  const activeScale = 1.15;

  function getProfile(system) {
    if (!profiles.has(system)) {
      profiles.set(system, AtlasProfile.generateStarProfile(system.generationSeed, system.primaryStar));
    }
    return profiles.get(system);
  }

  function getMapRadius(star, active = false) {
    const radius = Math.max(2.5, Math.min(maxRadius, 1.7 + 2 * Math.sqrt(star.radius)));
    return active ? radius * activeScale : radius;
  }

  // 升降级使用不同阈值，避免临界尺寸附近反复重建纹理。
  function getDetailLevel(diameter, current = 0) {
    if (diameter >= (current === 2 ? 28 : 32)) return 2;
    return diameter >= (current ? 10 : 12) ? 1 : 0;
  }

  function artRandom(star) {
    return systemRandom({ first: star.temperature, second: 0 }, "art");
  }

  function rotation(random) {
    return "rotate(" + (-24 + random() * 32) + ")";
  }

  // 远景把高光、球体和光晕合并到一次径向填充，避免千星图上逐层混合。
  function drawDistant(defs, color, id) {
    const edge = 100 / 245;
    const haloOpacity = 0.8 + (edge - 0.35) / (0.6 - 0.35) * (0.12 - 0.8);
    const fill = addRadialGradient(defs, id + "glow", [
      [0, "#fff", 1], [edge * 0.86, color, 1], [edge, color, 1],
      [edge, color, haloOpacity], [0.6, color, 0.12], [1, color, 0],
    ], 0.5, 0.5, 0.5);
    addSvg(defs, "circle", { id, r: 245, fill });
  }

  // 所有视图均以半径 100 绘制。先取旋转角，再取噪声种子和暗斑，保留原有随机序列。
  function draw(root, star, key, level) {
    const light = star.color;
    const random = artRandom(star);
    const defs = addSvg(root, "defs");
    const halo = addRadialGradient(defs, key + "halo",
      [[0.35, light, 0.8], [0.6, light, 0.12], [1, light, 0]], 0.5, 0.5, 0.5);
    addSvg(root, "circle", { r: 245, fill: halo });
    // 共享图形没有越界的纹理，省去每个实例的裁剪与嵌套分组。
    let face = root;
    if (level) {
      const disc = addSvg(root, "g", { transform: rotation(random) });
      addSvg(addSvg(defs, "clipPath", { id: key + "clip" }), "circle", { r: 100 });
      face = addSvg(disc, "g", { "clip-path": "url(#" + key + "clip)" });
    }
    addSvg(face, "circle", { r: 100, fill: light });
    if (level === 2) {
      const filter = addSvg(defs, "filter", { id: key + "land", "color-interpolation-filters": "sRGB" });
      addSvg(filter, "feTurbulence", { type: "fractalNoise", baseFrequency: 0.11,
        numOctaves: 5, seed: Math.floor(random() * 10000) });
      const rgb = [1, 247 / 255, 209 / 255];
      addSvg(filter, "feColorMatrix", {
        values: rgb.map(v => "0 0 0 0 " + v).join(" ") + " 2 0 0 0 " + (-0.46 * 2 + 0.3),
      });
      addSvg(face, "circle", { r: 100, filter: "url(#" + key + "land)", opacity: 1 });
      for (let i = 0; i < 48; i++) addSvg(face, "circle", {
        cx: random() * 190 - 95, cy: random() * 190 - 95,
        r: 1 + random() * 2, stroke: light, fill: "#381a0a", opacity: 0.23,
      });
    }
    // 共享图形直接绘制描边内侧的高光，保持渐变在局部坐标中的中心和半径。
    const ratio = level ? 1 : 0.97;
    const shade = addRadialGradient(defs, key + "shade",
      [[0, "#fff", 0.98], [0.7, "#fff6c8", 0.46], [1, light, 0.1]],
      0.5 - 0.07 / ratio, 0.5 - 0.1 / ratio, 0.6 / ratio);
    if (level) {
      addSvg(face, "circle", { r: 100, fill: shade, stroke: light, "stroke-width": level === 2 ? 2 : 6 });
    } else {
      addSvg(face, "circle", { r: 97, fill: shade });
    }
  }

  function render(parent, star, { radius, key, level, shared }) {
    const root = addSvg(parent, "g", {
      class: "star-art", transform: "scale(" + radius / 100 + ")", "pointer-events": "none",
    });
    const handle = { root, star, key, shared, radius };
    updateDetail(handle, level);
    return handle;
  }

  function updateDetail(handle, level) {
    if (level === handle.level) return;
    const { root, star, key, shared } = handle;
    if (shared && level < 2) {
      // 光晕为径向对称，旋转共享图形与单独旋转球体等效。
      const id = shared.prefix + star.spectralType + "-" + level;
      if (!shared.types.has(id)) {
        if (level) draw(addSvg(shared.defs, "g", { id }), star, id, 0);
        else drawDistant(shared.defs, star.color, id);
        shared.types.add(id);
      }
      if (!handle.use) {
        if (handle.level === 2) root.replaceChildren();
        handle.use = addSvg(root, "use", { href: "#" + id });
      } else {
        handle.use.setAttribute("href", "#" + id);
      }
      if (level || handle.level === 1)
        handle.use.setAttribute("transform", level ? rotation(artRandom(star)) : "rotate(0)");
    } else {
      handle.use = null;
      root.replaceChildren();
      draw(root, star, key, level);
    }
    handle.level = level;
  }

  return { getProfile, getMapRadius, getDetailLevel, render, updateDetail,
    maxMapRadius: maxRadius * activeScale };
})();
