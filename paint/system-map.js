function orbitProjection({ planets, star, asteroidBelts = [] }) {
  const first = planets.length || asteroidBelts.length
    ? Math.min(planets[0]?.orbit.distance ?? Infinity, asteroidBelts[0]?.orbit.inner ?? Infinity)
    : Math.sqrt(star.luminosity);
  const last = Math.max(planets.at(-1)?.orbit.distance ?? first, ...asteroidBelts.map(b => b.orbit.outer));
  const span = Math.log(Math.max(2, last / first));
  return {
    project: distance => Math.max(0, Math.min(345, 82 + 212 * Math.log(distance / first) / span)),
    inverse: radius => first * Math.exp((radius - 82) * span / 212),
  };
}

const beltPalette = {
  rocky: ["#78695e", "#b39478", "#eed2a8"],
  metallic: ["#87909e", "#d8af65", "#f9f2d9"],
  icy: ["#628fbc", "#91def4", "#e5fbff"],
  mixed: ["#a47e63", "#91b2c2", "#eee4cb"],
};

// 每种颜色和尺寸共用一条路径，移动边界时只改变碎片位置。
function drawFragments(parent, body, inner, outer, size) {
  const random = systemRandom(body.textureSeed, "fragments");
  const paths = Array(6).fill("");
  const colors = beltPalette[body.composition];
  const count = Math.round(120 + body.density * 3.6);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const r = inner + (outer - inner) * (random() + random()) / 2;
    const x = (r * Math.cos(angle)).toFixed(2), y = (r * Math.sin(angle)).toFixed(2);
    const group = Math.floor(random() * 3) + (random() < 0.22 ? 3 : 0);
    const d = size * (group < 3 ? 0.55 : 1.15) * (0.6 + random());
    paths[group] += "M" + x + " " + y + "l" + d.toFixed(2) + " " + (-d * 1.3).toFixed(2) +
      "l" + (d * 0.8).toFixed(2) + " " + (d * 1.6).toFixed(2) + "l-" + d.toFixed(2) + " " + d.toFixed(2) + "z";
  }
  paths.forEach((d, i) => addSvg(parent, "path", { d, fill: colors[i % 3], opacity: i < 3 ? 0.76 : 1,
    "pointer-events": "none" }));
}

function drawBeltMarker(marker, body, inner, outer) {
  marker.replaceChildren();
  const mid = (inner + outer) / 2;
  addSvg(marker, "title").textContent = body.name + " · " + body.label;
  const ring = addSvg(marker, "g", { transform: "scale(1 .64)" });
  addSvg(ring, "circle", { r: mid, fill: "none", stroke: beltPalette[body.composition][1],
    "stroke-width": outer - inner, opacity: 0.075 });
  drawFragments(ring, body, inner, outer, 1.2);
  addSvg(ring, "circle", { r: mid, fill: "none", stroke: "transparent", "stroke-width": Math.max(12, outer - inner) });
  for (const [side, radius, sign] of [["inner", inner, -1], ["outer", outer, 1]]) {
    addSvg(ring, "circle", { r: radius, class: "rim", fill: "none", "pointer-events": "none" });
    const handle = addSvg(marker, "g", { class: "belt-handle", "data-edge": side,
      transform: "translate(" + sign * radius + " 0)" });
    addSvg(handle, "title").textContent = side === "inner" ? "拖动内边界" : "拖动外边界";
    addSvg(handle, "circle", { r: 14, fill: "transparent" });
    addSvg(handle, "circle", { r: 5, fill: "#0b2a31", stroke: "#86ffe0", "stroke-width": 2 });
    addSvg(handle, "text", { x: -sign * 8, y: -12, "text-anchor": sign < 0 ? "start" : "end" })
      .textContent = Number(body.orbit[side].toPrecision(4)) + " AU";
  }
  const angle = Math.PI * (1.25 + (body.letter.charCodeAt(0) - 65) * 0.75);
  addSvg(marker, "text", { class: "belt-name", x: Math.cos(angle) * mid, y: Math.sin(angle) * mid * 0.64 - 5, "text-anchor": "middle" })
    .textContent = body.caption.length > 12 ? body.caption.slice(0, 11) + "…" : body.caption;
}

function drawBeltPortrait(parent, body, detailed) {
  const group = addSvg(parent, "g", { transform: "rotate(-18) scale(1 .48)" });
  drawFragments(group, body, 77, 144, detailed ? 2.3 : 3.4);
}

function drawSystemOrbits(chart, profile, bodies) {
  chart.replaceChildren();
  const { star } = profile;
  const { project } = orbitProjection(profile);
  const zone = addSvg(chart, "g", { class: "zone", transform: "scale(1 .64)" });
  const [inner, outer] = star.zone.map(project);
  addSvg(zone, "circle", { r: (inner + outer) / 2, fill: "none", stroke: "#4ae4ab", opacity: 0.115, "stroke-width": outer - inner });
  for (const r of [inner, outer].filter(r => r < 345)) addSvg(zone, "circle", {
    r, fill: "none", stroke: "#69edb4", opacity: 0.4, "stroke-dasharray": "3 6",
  });
  const tracks = addSvg(chart, "g", { class: "tracks" });
  const bands = addSvg(chart, "g", { class: profile.asteroidBelts.length > 3 ? "bands crowded" : "bands" });
  const points = addSvg(chart, "g");
  return bodies.map((body, i) => {
    if (body.kind === "belt") {
      const marker = addSvg(bands, "g", { class: "body belt", role: "button", tabindex: 0,
        "aria-label": body.name + " " + body.label, "data-index": i });
      drawBeltMarker(marker, body, project(body.orbit.inner), project(body.orbit.outer));
      return { marker, orbit: marker, caption: body.caption };
    }
    const r = i ? project(body.orbit.distance) : 0;
    const x = i ? r * Math.cos(body.phase) : 0;
    const y = i ? r * 0.64 * Math.sin(body.phase) : 0;
    const name = i ? body.name : profile.name;
    const radius = i ? 5 + body.sizeClass + (body.giant ? 3 : 0) : 15 + 5 * star.radius;
    const orbit = i && addSvg(tracks, "ellipse", { rx: r, ry: r * 0.64, "data-index": i });
    const marker = addSvg(points, "g", { transform: "translate(" + x + " " + y + ")", class: "body",
      role: "button", tabindex: 0, "aria-label": name + " " + body.label, "data-index": i });
    addSvg(marker, "title").textContent = name + " · " + body.label;
    addSvg(marker, "circle", { r: bodies.length > 16 ? radius + 3 : Math.max(20, radius + 8), fill: "transparent" });
    renderBody(marker, body, radius, "orbit" + i);
    addSvg(marker, "circle", { class: "selection", r: radius + 6 });
    const label = addSvg(marker, "text", { y: y < 0 ? -radius - 12 : radius + 22, "text-anchor": "middle" });
    const caption = i ? body.caption : "恒星";
    label.textContent = caption.length > 12 ? caption.slice(0, 11) + "…" : caption;
    return { marker, orbit, caption };
  });
}

function drawBodyThumbnail(card, body, index) {
  const icon = addSvg(card, "svg", { viewBox: "-175 -135 350 270", "aria-hidden": "true" });
  if (body.kind === "belt") return drawBeltPortrait(icon, body, false);
  renderBody(icon, body, index ? 95 : 66, "mini" + index, true);
}

function drawBodyPortrait(parent, body, isPlanet) {
  parent.replaceChildren();
  if (body.kind === "belt") return drawBeltPortrait(parent, body, true);
  renderBody(parent, body, isPlanet ? 98 : 73, "hero", true);
}
