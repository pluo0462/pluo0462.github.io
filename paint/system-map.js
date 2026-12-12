function orbitProjection({ planets, star }) {
  const first = planets[0]?.orbit.distance ?? Math.sqrt(star.luminosity);
  const span = Math.log(Math.max(2, (planets.at(-1)?.orbit.distance ?? first) / first));
  return {
    project: distance => Math.max(0, Math.min(345, 82 + 212 * Math.log(distance / first) / span)),
    inverse: radius => first * Math.exp((radius - 82) * span / 212),
  };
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
  const points = addSvg(chart, "g");
  return bodies.map((body, i) => {
    const r = i ? project(body.orbit.distance) : 0;
    const x = i ? r * Math.cos(body.phase) : 0;
    const y = i ? r * 0.64 * Math.sin(body.phase) : 0;
    const name = i ? body.name : profile.name;
    const radius = i ? 5 + body.sizeClass + (body.giant ? 3 : 0) : 15 + 5 * star.radius;
    const orbit = i && addSvg(tracks, "ellipse", { rx: r, ry: r * 0.64, "data-index": i });
    const marker = addSvg(points, "g", { transform: "translate(" + x + " " + y + ")", class: "body",
      role: "button", tabindex: 0, "aria-label": name + " " + body.label, "data-index": i });
    addSvg(marker, "title").textContent = name + " · " + body.label;
    addSvg(marker, "circle", { r: Math.max(20, radius + 8), fill: "transparent" });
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
  renderBody(icon, body, index ? 95 : 66, "mini" + index, true);
}

function drawBodyPortrait(parent, body, isPlanet) {
  parent.replaceChildren();
  renderBody(parent, body, isPlanet ? 98 : 73, "hero", true);
}
