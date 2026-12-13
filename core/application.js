(async () => {
  const app = Atlas;
  try {
    await app.loadTemplates();
    const query = new URLSearchParams(location.search);
    const seed = query.get("seed");
    const count = Number(query.get("count"));
    const { view, params } = app.parse(location.hash);
    for (const key of ["start", "end", "origin", "star", "planet", "belt", "hops", "mode"]) {
      if (query.has(key) && !params.has(key)) params.set(key, query.get(key));
    }
    let initial, warning;
    if (seed === null) {
      try {
        initial = await MapIO.loadDefault();
      } catch (error) {
        warning = error.message + "，已随机生成新星图。";
      }
    }
    const doc = initial?.doc ?? new MapDocument().createGenerated(
      seed ?? "AT-" + crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase(),
      Number.isInteger(count) && count >= 1 && count <= 1000 ? count : 80,
    );
    app.startRouter();
    installFileMenu(app);
    // 默认入口刷新时仍应检查目录，不能把存档的生成种子写回地址栏。
    const defaultQuery = query.has("count") ? "?" + new URLSearchParams({ count: query.get("count") }) : "";
    app.activate(doc, view, params, seed === null ? defaultQuery : undefined);
    if (initial || warning) app.message(initial?.message ?? warning);
    window.addEventListener("beforeunload", event => {
      if (app.doc.dirty || app.pending || app.saving) {
        event.preventDefault();
        event.returnValue = true;
      }
    });
  } catch (error) {
    document.getElementById("outlet").textContent = "启动失败，请通过本地 HTTP 服务打开星图。" + error.message;
    console.error(error);
  }
})();
