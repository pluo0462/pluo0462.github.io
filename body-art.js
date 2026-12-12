function addSvg(parent, tag, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}

// 在统一的局部坐标中绘制，缩略图与完整档案共用同一颗天体。
function renderBody(parent, body, radius, key, detailed = false) {
  const star = !body.appearance;
  const { light, dark, rings, seed } = body.appearance ?? { light: body.color, dark: body.color };
  const random = systemRandom(seed ?? { first: body.temperature, second: 0 }, "art");
  const root = addSvg(parent, "g", { transform: "scale(" + radius / 100 + ")", "pointer-events": "none" });
  const defs = addSvg(root, "defs");
  function gradient(name, stops, cx, cy, r) {
    const id = key + name;
    const gradient = addSvg(defs, "radialGradient", { id, cx, cy, r });
    stops.forEach(([offset, color, opacity]) => addSvg(gradient, "stop", {
      offset, "stop-color": color, "stop-opacity": opacity,
    }));
    return "url(#" + id + ")";
  }
  const halo = gradient("halo", [[0.35, light, star ? 0.8 : 0.26], [0.6, light, 0.12], [1, light, 0]], 0.5, 0.5, 0.5);
  addSvg(root, "circle", { r: star ? 245 : 155, fill: halo });
  const disc = addSvg(root, "g", { transform: "rotate(" + (-24 + random() * 32) + ")" });
  function ring(front) {
    for (const [r, width, opacity] of [[135, 8, 0.55], [150, 14, 0.8], [164, 3, 0.5]]) {
      addSvg(disc, "path", { d: "M-" + r + " 0A" + r + " " + r * 0.23 + " 0 0 " + (front ? 0 : 1) + " " + r + " 0",
        fill: "none", stroke: light, "stroke-width": width, opacity });
    }
  }
  if (rings) ring(false);
  addSvg(addSvg(defs, "clipPath", { id: key + "clip" }), "circle", { r: 100 });
  const face = addSvg(disc, "g", { "clip-path": "url(#" + key + "clip)" });
  addSvg(face, "circle", { r: 100, fill: dark });
  if (body.giant) {
    for (let y = -100; y < 104;) {
      const h = 2 + random() * 15;
      addSvg(face, "path", { d: "M-105 " + y + "q105 25 210 0v" + h + "q-105 25 -210 0Z",
        fill: random() < 0.25 ? "#fff" : light, opacity: 0.12 + random() * 0.78 });
      y += h;
    }
    addSvg(face, "ellipse", { cx: -37, cy: 32, rx: 19, ry: 7, fill: dark, stroke: light, opacity: 0.75 });
  }
  if (detailed) {
    // 分形噪声形成地表轮廓；固定种子使缩放、重访不改变地貌。
    const filter = addSvg(defs, "filter", { id: key + "land", "color-interpolation-filters": "sRGB" });
    addSvg(filter, "feTurbulence", { type: "fractalNoise", baseFrequency: star ? 0.11 : body.giant ? "0.014 0.15" : 0.026,
      numOctaves: 5, seed: Math.floor(random() * 10000) });
    const threshold = ({ ocean: 0.61, terrestrial: 0.52, lava: 0.56 })[body.type] ?? 0.46;
    const k = star || body.giant ? 2 : 11;
    const rgb = (star ? "#fff7d1" : light).slice(1).match(/../g).map(v => parseInt(v, 16) / 255);
    addSvg(filter, "feColorMatrix", { values: rgb.map(v => "0 0 0 0 " + v).join(" ") + " " + k + " 0 0 0 " + (-threshold * k + 0.3) });
    addSvg(face, "circle", { r: 100, filter: "url(#" + key + "land)", opacity: body.giant ? 0.4 : 1 });
    if (body.type === "rocky" || star) {
      for (let i = 0; i < 48; i++) addSvg(face, "circle", { cx: random() * 190 - 95, cy: random() * 190 - 95,
        r: 1 + random() * (star ? 2 : 8), stroke: light, fill: "#381a0a", opacity: 0.23 });
    }
    if (body.type === "ice" || body.type === "lava") {
      for (let i = 0; i < 9; i++) {
        let d = "M" + (random() * 200 - 100) + " -100";
        for (let j = 0; j < 18; j++) d += "l" + (random() * 34 - 17) + " 12";
        addSvg(face, "path", { d, stroke: light, fill: "none", opacity: 0.7 });
      }
    }
    if (["ocean", "terrestrial", "desert"].includes(body.type)) {
      for (let i = 0; i < 22; i++) addSvg(face, "path", {
        d: "M" + (random() * 180 - 120) + " " + (random() * 180 - 90) + "q28 12 70 2q-42 16 -70 -2",
        fill: "#fff", opacity: random() * 0.35,
      });
    }
  }
  const shade = star
    ? gradient("shade", [[0, "#fff", 0.98], [0.7, "#fff6c8", 0.46], [1, light, 0.1]], 0.43, 0.4, 0.6)
    : gradient("shade", [[0, "#fff", 0.45], [0.32, light, detailed ? 0.12 : 0.8], [0.65, "#09112b", 0.22],
      [0.86, "#020619", 0.91], [1, "#03071a", 0.97]], 0.28, 0.25, 0.78);
  addSvg(face, "circle", { r: 100, fill: shade, stroke: light, "stroke-width": detailed ? 2 : 6 });
  if (rings) ring(true);
}
