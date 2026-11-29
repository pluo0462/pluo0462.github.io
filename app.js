const el = (id) => document.getElementById(id);
const map = el("map"),
  world = el("world");
let galaxy, start, end, scale, cx, cy, gesture;
let sectorSeed;
let rangeMode = false,
  origin = null;
let coreIndex, labelLayer, labelState, showMinorLabels;
const labelMetrics = new Map();

// 下面这段启动代码写在函数外，页面打开并加载此脚本时会自动执行。
// 星系编号只在对应的星域内有效，先按种子和数量重建星域，再恢复端点。
const query = new URLSearchParams(location.search);
const initialCount = Number(query.get("count"));
if (
  query.has("seed") &&
  Number.isInteger(initialCount) &&
  initialCount >= 1 &&
  initialCount <= 1000
) {
  el("starCount").value = initialCount;
  load(query.get("seed"));
  function savedId(key) {
    const id = Number(query.get(key));
    return query.has(key) && galaxy.stars[id] ? id : null;
  }
  start = savedId("start");
  end = savedId("end");
  origin = savedId("origin");
  el("hops").value = query.get("hops") ?? "3";
  setRangeMode(query.get("mode") === "range");
} else fresh();

function svg(tag, attrs, parent = world) {
  const item = document.createElementNS(map.namespaceURI, tag);
  for (const [key, value] of Object.entries(attrs))
    item.setAttribute(key, value);
  parent.append(item);
  return item;
}
function view() {
  const w = 960 / scale,
    h = 610 / scale;
  map.setAttribute("viewBox", [cx - w / 2, cy - h / 2, w, h].join(" "));
  if (labelLayer?.isConnected && showMinorLabels !== scale >= 1.7) {
    layoutLabels();
  }
}
function resetView() {
  scale = 1;
  cx = 480;
  cy = 305;
  view();
}
function updateSearch() {
  const query = el("starSearch").value.trim().toLowerCase();
  let count = 0;
  for (const node of world.querySelectorAll(".node")) {
    const matched = Boolean(
      query && galaxy.stars[node.dataset.id].name.toLowerCase().includes(query),
    );
    node.classList.toggle("search-match", matched);
    if (matched) count++;
  }
  layoutLabels();
  el("searchStatus").textContent = query
    ? count
      ? count + " 个匹配"
      : "未找到星系"
    : "";
}
// 以鼠标所在的地图坐标为缩放中心；按钮缩放默认使用视图中心。
function zoom(factor, anchor = { x: cx, y: cy }) {
  const next = Math.min(8, Math.max(0.65, scale * factor));
  cx = anchor.x + ((cx - anchor.x) * scale) / next;
  cy = anchor.y + ((cy - anchor.y) * scale) / next;
  scale = next;
  view();
}
function drawStarBackground() {
  // 先绘制装饰背景星点，再叠加航线与可点选的星系。
  const noise = (n) => {
    const v = Math.sin(n * 127.1) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < 540; i++) {
    svg("circle", {
      cx: noise(i + 1) * 1040 - 40,
      cy: noise(i + 847) * 690 - 40,
      r: 0.4 + noise(i + 19) * 0.7,
      fill: "#a6c7d1",
      opacity: 0.2 + noise(i + 57) * 0.45,
    });
  }
}

// 在同一组内绘制星系素材和点击区域，让指针与键盘共用一个目标。
function drawStarMarker(star, chosen, isOrigin) {
  const color = chosen ? "#a6ffe0" : star.hot ? "#f2c78c" : "#c6e1ed";
  const g = svg("g", {
    class: "node",
    transform: "translate(" + star.x + " " + star.y + ")",
    role: "button",
    tabindex: 0,
    "aria-label": star.name,
    "data-id": star.id,
  });
  svg("title", {}, g).textContent = star.name;
  svg("circle", { class: "search-ring", r: 16, fill: "none" }, g);
  svg("circle", { r: 15, fill: "transparent" }, g);
  if (isOrigin)
    svg(
      "circle",
      { r: 12, fill: "none", stroke: "#f2c78c", "stroke-width": 2 },
      g,
    );
  svg("circle", { r: chosen ? 10 : 7, fill: color, opacity: 0.12 }, g);
  svg("circle", { class: "core", r: chosen ? 4.5 : 3, fill: color }, g);
  if (star.id % 6 === 0 || chosen)
    svg(
      "path",
      { d: "M-9 0L-2 -1L0 -9L1 -2L9 0L2 1L0 9L-1 2Z", fill: color },
      g,
    );
}

function layoutLabels() {
  const { active, distances } = labelState;
  const query = el("starSearch").value.trim().toLowerCase();
  const occupied = new UniformGrid();
  const entries = [];
  showMinorLabels = scale >= 1.7;
  labelLayer.replaceChildren();

  for (const star of galaxy.stars) {
    const chosen = active.has(star.id);
    const match = Boolean(query && star.name.toLowerCase().includes(query));
    const endpoint = rangeMode
      ? star.id === origin
      : star.id === start || star.id === end;
    if (!showMinorLabels && !endpoint && !match && !chosen && star.id % 6 !== 0)
      continue;
    const size = chosen ? 15 : 12;
    const label = svg(
      "text",
      {
        "data-label-id": star.id,
        class: match ? "search-match" : "",
        fill: chosen ? "#b1ffe6" : "#adc1cb",
        "font-size": size,
        "paint-order": "stroke",
        stroke: "#0e191e",
        "stroke-width": 3,
        "pointer-events": "none",
      },
      labelLayer,
    );
    label.textContent =
      rangeMode && chosen
        ? star.name + "·" + distances.get(star.id)
        : star.name;
    entries.push({
      star,
      label,
      key: [size, match, label.textContent].join("|"),
      priority: endpoint ? 0 : match ? 1 : chosen ? 2 : 3,
    });
  }

  // 集中测量新文本，再统一写入位置，避免逐个标签交替读写布局。
  for (const { key, label } of entries) {
    if (!labelMetrics.has(key)) labelMetrics.set(key, label.getBBox());
  }
  // 先为端点和搜索结果占位，避免普通标签挤掉用户正在查找的星系。
  entries.sort((a, b) => a.priority - b.priority);
  for (const { star, label, key } of entries) {
    const position = placeLabel(
      star,
      labelMetrics.get(key),
      coreIndex,
      occupied,
      active,
    );
    if (position) {
      label.setAttribute("x", position.x);
      label.setAttribute("y", position.y);
    } else {
      label.remove();
    }
  }
}

function draw() {
  world.replaceChildren();
  const path =
    rangeMode || start === null || end === null
      ? []
      : shortestPath(galaxy.neighbors, start, end);
  const limit = el("hops").valueAsNumber;
  const valid = Number.isInteger(limit) && limit >= 0;
  const distances =
    rangeMode && origin !== null && valid
      ? reachableWithin(galaxy.neighbors, origin, limit)
      : new Map();
  const active = rangeMode
    ? new Set(distances.keys())
    : new Set([start, end, ...path]);
  const { stars, edges } = galaxy;
  // 链接同时携带要查看的星系和规划器的选择，供两个页面分别读取。
  const params = new URLSearchParams({
    seed: sectorSeed,
    count: stars.length,
    star: (rangeMode ? origin : (end ?? start)) ?? 0,
  });
  for (const [key, value] of Object.entries({ start, end, origin })) {
    if (value !== null) params.set(key, value);
  }
  if (rangeMode) params.set("mode", "range");
  params.set("hops", el("hops").value);
  el("systemLink").href = "system.html?" + params;
  drawStarBackground();
  function line(a, b, color, width) {
    svg("line", {
      x1: stars[a].x,
      y1: stars[a].y,
      x2: stars[b].x,
      y2: stars[b].y,
      stroke: color,
      "stroke-width": width,
    });
  }
  for (const edge of edges) line(edge.a, edge.b, "#465e68", 1);
  path.slice(1).forEach((id, i) => line(path[i], id, "#99efd4", 3));
  for (const star of stars) {
    drawStarMarker(star, active.has(star.id), rangeMode && star.id === origin);
  }
  labelLayer = svg("g", { class: "labels" });
  labelState = { active, distances };
  showMinorLabels = scale >= 1.7;
  view();
  updateSearch();
  el("from").value = stars[rangeMode ? origin : start]?.name ?? "";
  el("to").value = stars[end]?.name ?? "";
  el("hint").textContent =
    start === null
      ? "请选择起点，也可在星图上点选"
      : end === null
        ? "请选择终点，也可在星图上点选"
        : "航线已规划 · 点选星系重新开始";
  el("swap").disabled = start === null || end === null;
  el("clear").disabled = start === null && end === null;
  const result = el("result");
  result.replaceChildren();
  if (rangeMode) {
    el("clear").disabled = origin === null;
    el("hint").textContent = !valid
      ? "请输入零或正整数"
      : origin === null
        ? "选择起点，查看可达范围"
        : "更换起点可查看其他星系的可达范围";
    if (distances.size) {
      const title = document.createElement("b");
      title.textContent =
        limit + " 跳以内可达 " + (distances.size - 1) + " 个其他星系";
      result.append(title);
      const groups = [];
      for (const [id, hops] of distances)
        (groups[hops] ??= []).push(stars[id].name);
      groups.forEach((names, hops) => {
        const row = document.createElement("p");
        row.textContent = hops + " 跳 · " + names.join("、");
        result.append(row);
      });
    }
  }
  if (path.length) {
    const title = document.createElement("b"),
      list = document.createElement("p");
    title.textContent = path.length - 1 + " 次跳跃";
    list.textContent = path.map((id) => stars[id].name).join(" → ");
    result.append(title, list);
  }
}
function load(seed) {
  const countInput = el("starCount");
  if (!countInput.reportValidity()) return;
  galaxy = buildGalaxy(seed, countInput.valueAsNumber);
  el("starNames").replaceChildren(...galaxy.stars.map(({ name }) => new Option(name, name)));
  sectorSeed = seed;
  coreIndex = new UniformGrid();
  for (const star of galaxy.stars) {
    coreIndex.insert(star, star.x, star.y, star.x, star.y);
  }
  labelMetrics.clear();
  labelLayer = null;
  el("seed").value = seed;
  origin = start = end = null;
  el("count").textContent =
    galaxy.stars.length + " 星系 / " + galaxy.edges.length + " 航线";
  resetView();
  draw();
}
function fresh() {
  load(
    "AT-" +
      crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase(),
  );
}
function select(id) {
  if (rangeMode) origin = id;
  else if (start === null) start = id;
  else if (end !== null) {
    start = id;
    end = null;
  } else end = id;
  draw();
}
function setRangeMode(enabled) {
  rangeMode = enabled;
  // 两种视图独立保存选择；范围视图尚无起点时，沿用航线起点。
  if (enabled && origin === null) origin = start;
  el("routeMode").setAttribute("aria-pressed", String(!enabled));
  el("rangeMode").setAttribute("aria-pressed", String(enabled));
  el("budget").hidden = !enabled;
  el("swap").hidden = el("destination").hidden = enabled;
  el("key").textContent = enabled ? "✦　可达星系" : "━　规划航线";
  draw();
}
el("routeMode").onclick = () => setRangeMode(false);
el("rangeMode").onclick = () => setRangeMode(true);
for (const field of ["from", "to"]) {
  const input = el(field);
  input.onchange = () => {
    const name = input.value.trim();
    const star = galaxy.stars.find((item) => item.name === name);
    if (name && !star) {
      const previous = field === "to" ? end : rangeMode ? origin : start;
      input.value = galaxy.stars[previous]?.name ?? "";
      el("hint").textContent = "当前星域中找不到“" + name + "”，请从候选列表选择";
      return;
    }
    const id = star?.id ?? null;
    if (field === "to") end = id;
    else if (rangeMode) origin = id;
    else start = id;
    draw();
  };
}
el("hops").oninput = draw;
el("starSearch").oninput = updateSearch;
el("generate").onclick = fresh;
document.querySelector("form").onsubmit = (e) => {
  e.preventDefault();
  load(el("seed").value);
};
el("clear").onclick = () => {
  if (rangeMode) origin = null;
  else start = end = null;
  draw();
};
el("swap").onclick = () => {
  [start, end] = [end, start];
  draw();
};
el("plus").onclick = () => zoom(1.4);
el("minus").onclick = () => zoom(1 / 1.4);
el("fit").onclick = resetView;

// 指针事件给出屏幕像素坐标，拖动和定点缩放需要转换到 SVG 坐标系。
function point(e) {
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(
    map.getScreenCTM().inverse(),
  );
}
map.onwheel = (e) => {
  e.preventDefault();
  zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, point(e));
};
map.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  gesture = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    anchor: point(e),
    node: e.target.closest(".node"),
    drag: false,
  };
  map.setPointerCapture(e.pointerId);
};
map.onpointermove = (e) => {
  if (gesture?.id !== e.pointerId) return;
  // 容许点击时有轻微抖动，移动超过 4 像素才开始平移。
  if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 4)
    gesture.drag = true;
  if (gesture.drag) {
    const p = point(e);
    cx += gesture.anchor.x - p.x;
    cy += gesture.anchor.y - p.y;
    view();
  }
};
map.onpointerup = (e) => {
  if (gesture?.id !== e.pointerId) return;
  if (!gesture.drag && gesture.node) select(Number(gesture.node.dataset.id));
  gesture = null;
};
map.onlostpointercapture = () => {
  gesture = null;
};
map.onkeydown = (e) => {
  const node = e.target.closest(".node");
  if (node && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    select(Number(node.dataset.id));
    world.querySelector('[data-id="' + node.dataset.id + '"]').focus();
  }
};
