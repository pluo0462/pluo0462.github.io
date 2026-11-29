const params = new URLSearchParams(location.search);
const seed = params.get("seed") ?? "AT-01";
const count = Number(params.get("count"));
const { stars } = buildGalaxy(
  seed,
  Number.isInteger(count) && count >= 1 && count <= 1000 ? count : 80,
);
const select = document.getElementById("systemSelect");
const chart = document.getElementById("orbits");
for (const star of stars) select.add(new Option(star.name, star.id));

// 返回链接保留原航线参数；在本页浏览其他恒星系不会修改航线端点。
params.set("seed", seed);
params.set("count", stars.length);
document.getElementById("sectorLink").href = "planner.html?" + params;

function shape(tag, attributes) {
  const node = document.createElementNS(chart.namespaceURI, tag);
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, value);
  chart.append(node);
  return node;
}

const planetColors = ["#a9d8cd", "#dba27f", "#9daedc", "#d7bf93"];

// 用星域坐标推导行星属性，同一颗恒星每次打开都有相同的轨道图。
function generateSystem({ seedX, seedY, hot }) {
  const count = 3 + ((seedX + seedY) % 5);
  const planets = [];
  for (let i = 0; i < count; i++) {
    const rx = 55 + (i * 235) / (count - 1);
    const ry = rx * 0.64;
    const angle = seedX + i * 2.4 + seedY * 0.01;
    planets.push({
      number: i + 1,
      rx,
      ry,
      x: rx * Math.cos(angle),
      y: ry * Math.sin(angle),
      radius: 4 + ((seedY + i) % 5),
      color: planetColors[(seedX + i) % planetColors.length],
    });
  }
  return { starColor: hot ? "#ffcc8c" : "#c5edff", planets };
}

function drawStar(color) {
  for (const [r, opacity] of [
    [32, 0.06],
    [23, 0.16],
    [13, 1],
  ]) {
    shape("circle", { r, fill: color, opacity });
  }
}

function drawPlanet({ number, rx, ry, x, y, radius, color }) {
  shape("ellipse", { rx, ry, fill: "none", stroke: "#385259" });
  shape("circle", { cx: x, cy: y, r: radius, fill: color });
  shape("text", {
    x: x + 10,
    y: y - 7,
    fill: "#b9cecf",
    "font-size": 12,
  }).textContent = number;
}

function showSystem(star) {
  params.set("star", star.id);
  document.getElementById("overviewLink").href = "index.html?" + params;
  const { starColor, planets } = generateSystem(star);
  select.value = star.id;
  document.getElementById("systemName").textContent = star.name + "恒星系";
  chart.replaceChildren();
  drawStar(starColor);
  planets.forEach(drawPlanet);
  document.getElementById("planetCount").textContent = planets.length + " 颗行星";
}
showSystem(stars[Number(params.get("star"))] ?? stars[0]);
select.onchange = () => {
  showSystem(stars[select.value]);
};
