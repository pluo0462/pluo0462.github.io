const params = new URLSearchParams(location.search);
const seed = params.get("seed") ?? "AT-01";
const count = Number(params.get("count"));
const galaxy = openSectorMap(
  seed,
  Number.isInteger(count) && count >= 1 && count <= 1000 ? count : 80,
);
const { stars, byId } = galaxy;
watchSectorMap(galaxy.key);
const select = document.getElementById("systemSelect");
const chart = document.getElementById("orbits");
for (const { system } of stars) select.add(new Option(system.name, system.id));

// 返回链接保留原航线参数；在本页浏览其他恒星系不会修改航线端点。
params.set("seed", seed);
params.set("count", galaxy.baseCount);
document.getElementById("sectorLink").href = "planner.html?" + params;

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
  params.set("star", id);
  document.getElementById("overviewLink").href = "index.html?" + params;
  select.value = id;
  document.getElementById("systemName").textContent = name + "恒星系";
  chart.replaceChildren();
  drawStar(primaryStar.hot ? "#ffcc8c" : "#c5edff");
  planets.forEach(planet => drawPlanet(planet, planets.length));
  document.getElementById("planetCount").textContent = planets.length + " 颗行星";
}
if (stars.length) showSystem((byId.get(Number(params.get("star"))) ?? stars[0]).system);
else {
  document.getElementById("overviewLink").href = "index.html?" + params;
  document.getElementById("systemName").textContent = "当前星域没有恒星系";
  select.disabled = true;
}
select.onchange = () => {
  showSystem(byId.get(Number(select.value)).system);
};
