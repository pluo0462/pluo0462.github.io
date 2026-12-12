Atlas.views.system = function mount(app) {
  const { stars, byId } = app.doc.galaxy;
  const params = app.params;
  const select = document.getElementById("systemSelect");
  const chart = document.getElementById("orbits");
  for (const { system } of stars) select.add(new Option(system.name, system.id));

  function shape(tag, attributes) {
    const node = document.createElementNS(chart.namespaceURI, tag);
    for (const [name, value] of Object.entries(attributes))
      node.setAttribute(name, value);
    chart.append(node);
    return node;
  }

  const planetColors = { ocean: "#a9d8cd", rocky: "#dba27f", ice: "#9daedc", gas: "#d7bf93" };

  function drawStar(color) {
    for (const [r, opacity] of [
      [32, 0.06],
      [23, 0.16],
      [13, 1],
    ]) {
      shape("circle", { r, fill: color, opacity });
    }
  }

  function drawPlanet(planet, count) {
    const { orbitOrder, sizeClass, type } = planet;
    const rx = 55 + ((orbitOrder - 1) * 235) / Math.max(1, count - 1);
    const ry = rx * 0.64;
    const { x, y } = planet.positionOnOrbit(rx, ry);
    const radius = 4 + sizeClass;
    const color = planetColors[type];
    shape("ellipse", { rx, ry, fill: "none", stroke: "#385259" });
    shape("circle", { cx: x, cy: y, r: radius, fill: color });
    shape("text", {
      x: x + 10,
      y: y - 7,
      fill: "#b9cecf",
      "font-size": 12,
    }).textContent = orbitOrder;
  }

  function showSystem({ id, name, primaryStar, planets }) {
    app.update({ star: id });
    select.value = id;
    document.getElementById("systemName").textContent = name + "恒星系";
    chart.replaceChildren();
    drawStar(primaryStar.hot ? "#ffcc8c" : "#c5edff");
    planets.forEach(planet => drawPlanet(planet, planets.length));
    document.getElementById("planetCount").textContent = planets.length + " 颗行星";
  }
  if (stars.length) showSystem((byId.get(Number(params.get("star"))) ?? stars[0]).system);
  else {
    app.update({ star: null });
    document.getElementById("systemName").textContent = "当前星域没有恒星系";
    select.disabled = true;
  }
  select.onchange = () => {
    showSystem(byId.get(Number(select.value)).system);
  };
};
