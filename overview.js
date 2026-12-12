const params = new URLSearchParams(location.search);
const seed = params.get("seed") ?? "AT-01";
const count = Number(params.get("count"));
const baseCount = Number.isInteger(count) && count >= 1 && count <= 1000 ? count : 80;
const galaxy = openSectorMap(seed, baseCount);
watchSectorMap(galaxy.key);

params.set("seed", seed);
params.set("count", baseCount);
document.getElementById("sectorLink").href = "planner.html?" + params;
document.getElementById("systemLink").href = "system.html?" + params;
document.getElementById("editorLink").href = "editor/index.html?" + params;
function systemHref(id) {
  const target = new URLSearchParams(params);
  target.set("star", id);
  return "system.html?" + target;
}

document.getElementById("count").textContent =
  galaxy.stars.length + " 个星系 · " + galaxy.edges.length + " 条航线";
const renderMap = createStarMap(document.getElementById("world"), galaxy, systemHref);
const layoutLabels = renderMap();
let showMinorLabels = false;
layoutLabels();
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
