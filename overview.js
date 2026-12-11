const params = new URLSearchParams(location.search);
const seed = params.get("seed") ?? "AT-01";
const count = Number(params.get("count"));
const baseCount = Number.isInteger(count) && count >= 1 && count <= 1000 ? count : 80;
let galaxy = openSectorMap(seed, baseCount);
watchSectorMap(galaxy.key);
const map = document.getElementById("overviewMap");
const editor = document.getElementById("editor");
const toggle = document.getElementById("editToggle");
const tool = document.getElementById("editTool");
const hint = document.getElementById("editHint");
const addDialog = document.getElementById("addStarDialog");
const addForm = document.getElementById("addStarForm");
const nameField = document.getElementById("newStarName");
const addError = document.getElementById("addStarError");
let placement;
const instructions = {
  addStar: "点选地图空白处放置恒星系",
  removeStar: "点选要删除的恒星系",
  addRoute: "依次点选要连接的两个恒星系",
  removeRoute: "依次点选要断开的两个恒星系",
};
let first = null, saving = false, renderMap, layoutLabels;
let showMinorLabels = false;

params.set("seed", seed);
params.set("count", baseCount);
document.getElementById("sectorLink").href = "planner.html?" + params;
document.getElementById("systemLink").href = "system.html?" + params;
function systemHref(id) {
  const target = new URLSearchParams(params);
  target.set("star", id);
  return "system.html?" + target;
}
function draw(path = []) {
  layoutLabels = renderMap({
    active: new Set(first === null ? path : [first, ...path]), path,
  });
  layoutLabels("", showMinorLabels);
}
function rebuild() {
  document.getElementById("count").textContent =
    galaxy.stars.length + " 个星系 · " + galaxy.edges.length + " 条航线";
  renderMap = createStarMap(document.getElementById("world"), galaxy, editor.hidden ? systemHref : null);
  draw();
}
rebuild();
const setBounds = createMapViewport(document.getElementById("overviewMap"), (scale) => {
  const show = scale >= 1.7;
  if (show !== showMinorLabels) layoutLabels("", show);
  showMinorLabels = show;
});
setBounds(galaxy);

const seedInput = document.getElementById("seed");
const countInput = document.getElementById("starCount");
seedInput.value = seed;
countInput.value = baseCount;

function openSector(nextSeed, nextCount) {
  if (nextSeed === seed && nextCount === baseCount) {
    document.getElementById("settings").open = false;
    return;
  }
  const next = new URLSearchParams({ seed: nextSeed, count: nextCount });
  location.assign("index.html?" + next);
}
document.getElementById("generate").onclick = () => {
  if (!countInput.validity.valid) {
    document.getElementById("settings").open = true;
    countInput.reportValidity();
    return;
  }
  const random = crypto.getRandomValues(new Uint32Array(1))[0];
  openSector("AT-" + random.toString(36).toUpperCase(), countInput.valueAsNumber);
};
seedInput.form.onsubmit = (event) => {
  event.preventDefault();
  openSector(seedInput.value, countInput.valueAsNumber);
};

toggle.onclick = () => {
  editor.hidden = !editor.hidden;
  toggle.setAttribute("aria-expanded", String(!editor.hidden));
  toggle.textContent = editor.hidden ? "编辑星图" : "结束编辑";
  first = null;
  hint.textContent = instructions[tool.value];
  rebuild();
};
tool.onchange = () => {
  first = null;
  hint.textContent = instructions[tool.value];
  draw();
};

async function commit(stars, edges, message, nextId = galaxy.nextId) {
  saving = toggle.disabled = tool.disabled = true;
  try {
    await galaxy.save(stars, edges, nextId);
    galaxy = openSectorMap(seed, baseCount);
    first = null;
    rebuild();
    hint.textContent = message + " · 已保存到本机";
    return true;
  } catch (error) {
    hint.textContent = error.name === "Error" ? error.message : "保存失败，请检查浏览器存储权限和剩余空间";
    return false;
  } finally {
    saving = toggle.disabled = tool.disabled = false;
  }
}

document.getElementById("cancelStar").onclick = () => {
  if (!saving) addDialog.close();
};
addDialog.oncancel = event => {
  if (saving) event.preventDefault();
};
nameField.oninput = () => { addError.textContent = ""; };
addForm.onsubmit = async event => {
  event.preventDefault();
  if (saving || !addDialog.open) return;
  const name = nameField.value.trim();
  if (!name || galaxy.stars.some(star => star.system.name === name)) {
    addError.textContent = name ? "该名称已被使用，请换一个名称" : "请输入恒星系名称";
    nameField.select();
    return;
  }
  const id = galaxy.nextId;
  const added = new SystemNode(StarSystem.create(seed, id, name), placement);
  if (await commit([...galaxy.stars, added], galaxy.edges, "已添加「" + name + "」", id + 1)) {
    addDialog.close();
    draw([id]);
  } else {
    addError.textContent = hint.textContent;
  }
};

function editAt(event, node) {
  const { stars, edges, byId, neighbors } = galaxy;
  const star = node && byId.get(Number(node.dataset.id));
  if (tool.value === "addStar") {
    if (star) {
      hint.textContent = "这里已有恒星系，请点选空白处";
      return;
    }
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(map.getScreenCTM().inverse());
    if (x < 0 || y < 0 || x > galaxy.width || y > galaxy.height) {
      hint.textContent = "请在星域范围内放置恒星系";
      return;
    }
    placement = { x, y };
    addForm.reset();
    addError.textContent = "";
    addDialog.showModal();
    return;
  }
  if (!star) return;
  const { id, name } = star.system;
  if (tool.value === "removeStar") {
    if (confirm("删除「" + name + "」及其 " + neighbors[id].length + " 条直连航线？"))
      return commit(stars.filter(item => item.id !== id), edges.filter(e => e.a !== id && e.b !== id), "已删除「" + name + "」");
    return;
  }
  if (first === null || first === id) {
    first = id;
    hint.textContent = "已选「" + name + "」，请点选另一恒星系";
    draw();
    return;
  }
  const a = first, b = id;
  const pair = byId.get(a).system.name + " ↔ " + name;
  const connected = neighbors[a].includes(b);
  first = null;
  if (tool.value === "addRoute" && !connected) {
    return commit(stars, [...edges, { a, b }], "已连接 " + pair);
  }
  if (tool.value === "removeRoute" && connected) {
    if (confirm("删除直连航线 " + pair + "？"))
      return commit(stars, edges.filter(e => !((e.a === a && e.b === b) || (e.a === b && e.b === a))), "已断开 " + pair);
    hint.textContent = instructions[tool.value];
  } else {
    hint.textContent = pair + (connected ? " 已有直连航线" : " 没有直连航线");
  }
  draw(connected ? [a, b] : []);
}
map.addEventListener("click", event => {
  if (!editor.hidden && !saving) editAt(event, event.target.closest(".node"));
});
map.addEventListener("keydown", async event => {
  const node = event.target.closest(".node");
  if (editor.hidden || saving || !node || !["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  await editAt(event, node);
  (map.querySelector('[data-id="' + node.dataset.id + '"]') ?? toggle).focus();
});
