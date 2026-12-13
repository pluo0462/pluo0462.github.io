Atlas.views.overview = function mount(app, signal) {
  const { galaxy, generator } = app.doc;
  const { seed, baseCount } = generator;
  function systemHref(id) {
    return app.href("system", { star: id });
  }

  document.getElementById("count").textContent =
    galaxy.stars.length + " 个星系 · " + galaxy.edges.length + " 条航线";
  const renderMap = createStarMap(document.getElementById("world"), galaxy, systemHref);
  const layoutLabels = renderMap({ drawing: app.doc.drawing });
  let showMinorLabels = false;
  layoutLabels();
  const setBounds = createMapViewport(document.getElementById("overviewMap"), (scale) => {
    const show = scale >= 1.7;
    if (show !== showMinorLabels) layoutLabels("", show);
    showMinorLabels = show;
  }, { signal, onViewChange: layoutLabels.viewChanged });
  signal.addEventListener("abort", layoutLabels.dispose, { once: true });
  setBounds(galaxy);

  const seedInput = document.getElementById("seed");
  const countInput = document.getElementById("starCount");
  seedInput.value = seed;
  countInput.value = baseCount || 80;

  function openSector(nextSeed, nextCount) {
    app.replace(new MapDocument().createGenerated(nextSeed, nextCount), "overview");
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
};
