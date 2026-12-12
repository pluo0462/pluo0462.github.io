const el = (id) => document.getElementById(id);
const map = el("map"),
  world = el("world");
let galaxy, start, end, scale;
let sectorSeed;
let viewedStar = null;
let rangeMode = false,
  origin = null;
let renderMap, layoutMapLabels, showMinorLabels;

const setMapBounds = createMapViewport(map, (nextScale) => {
  scale = nextScale;
  if (layoutMapLabels && showMinorLabels !== (scale >= 1.7)) refreshLabels();
});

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
  load(query.get("seed"), initialCount);
  function savedId(key) {
    const id = Number(query.get(key));
    return query.has(key) && galaxy.byId.has(id) ? id : null;
  }
  start = savedId("start");
  end = savedId("end");
  origin = savedId("origin");
  viewedStar = savedId("star");
  el("hops").value = query.get("hops") ?? "3";
  setRangeMode(query.get("mode") === "range", true);
} else load("AT-01", 80);

function updateSearch() {
  const query = el("starSearch").value.trim().toLowerCase();
  let count = 0;
  for (const node of world.querySelectorAll(".node")) {
    const matched = Boolean(
      query && galaxy.byId.get(Number(node.dataset.id)).system.name.toLowerCase().includes(query),
    );
    node.classList.toggle("search-match", matched);
    if (matched) count++;
  }
  refreshLabels();
  el("searchStatus").textContent = query
    ? count
      ? count + " 个匹配"
      : "未找到星系"
    : "";
}
function refreshLabels() {
  showMinorLabels = scale >= 1.7;
  layoutMapLabels(el("starSearch").value.trim().toLowerCase(), showMinorLabels);
}

function draw() {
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
  const { byId } = galaxy;
  // 链接同时携带要查看的星系和规划器的选择，供两个页面分别读取。
  const params = new URLSearchParams({
    seed: sectorSeed,
    count: galaxy.baseCount,
    star: viewedStar ?? (rangeMode ? origin : (end ?? start)) ?? 0,
  });
  for (const [key, value] of Object.entries({ start, end, origin })) {
    if (value !== null) params.set(key, value);
  }
  if (rangeMode) params.set("mode", "range");
  params.set("hops", el("hops").value);
  for (const link of document.querySelectorAll(".view-tabs a")) link.search = params.toString();
  layoutMapLabels = renderMap({
    active, distances, path,
    endpoints: rangeMode ? [origin] : [start, end],
    origin: rangeMode ? origin : null,
  });
  updateSearch();
  el("from").value = byId.get(rangeMode ? origin : start)?.system.name ?? "";
  el("to").value = byId.get(end)?.system.name ?? "";
  el("hint").textContent =
    start === null
      ? "请选择起点，也可在星图上点选"
      : end === null
        ? "请选择终点，也可在星图上点选"
        : path.length ? "航线已规划 · 点选星系重新开始" : "两星系之间没有可达航线";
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
        (groups[hops] ??= []).push(byId.get(id).system.name);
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
    list.textContent = path.map((id) => byId.get(id).system.name).join(" → ");
    result.append(title, list);
  }
}
function load(seed, count) {
  galaxy = openSectorMap(seed, count);
  watchSectorMap(galaxy.key);
  el("starNames").replaceChildren(...galaxy.stars.map(({ system: { name } }) => new Option(name, name)));
  sectorSeed = seed;
  renderMap = createStarMap(world, galaxy);
  layoutMapLabels = null;
  origin = start = end = null;
  el("count").textContent =
    galaxy.stars.length + " 星系 / " + galaxy.edges.length + " 航线";
  setMapBounds(galaxy);
  draw();
}
function select(id) {
  viewedStar = null;
  if (rangeMode) origin = id;
  else if (start === null) start = id;
  else if (end !== null) {
    start = id;
    end = null;
  } else end = id;
  draw();
}
function setRangeMode(enabled, restoring = false) {
  if (!restoring && enabled !== rangeMode) viewedStar = null;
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
    const star = galaxy.stars.find((item) => item.system.name === name);
    if (name && !star) {
      const previous = field === "to" ? end : rangeMode ? origin : start;
      input.value = galaxy.byId.get(previous)?.system.name ?? "";
      el("hint").textContent = "当前星域中找不到“" + name + "”，请从候选列表选择";
      return;
    }
    const id = star?.id ?? null;
    viewedStar = null;
    if (field === "to") end = id;
    else if (rangeMode) origin = id;
    else start = id;
    draw();
  };
}
el("hops").oninput = draw;
el("starSearch").oninput = updateSearch;
el("clear").onclick = () => {
  viewedStar = null;
  if (rangeMode) origin = null;
  else start = end = null;
  draw();
};
el("swap").onclick = () => {
  viewedStar = null;
  [start, end] = [end, start];
  draw();
};
map.onclick = (e) => {
  const node = e.target.closest(".node");
  if (node) select(Number(node.dataset.id));
};
map.onkeydown = (e) => {
  const node = e.target.closest(".node");
  if (node && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    select(Number(node.dataset.id));
    world.querySelector('[data-id="' + node.dataset.id + '"]').focus();
  }
};
