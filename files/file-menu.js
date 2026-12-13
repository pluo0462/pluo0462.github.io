function installFileMenu(app) {
  const { el, element, button } = AtlasUI;
  const menu = el("files");
  const picker = el("openFile");
  const dialog = (title, options) => fileDialog(app, title, options);
  const dimensions = galaxy => galaxy.width + " × " + galaxy.height;

  const library = installLibrary(app, dialog);
  const labels = { save: "保存", saveAs: "另存为", export: "导出" };

  function currentRevision() {
    const doc = app.doc, revision = doc.revision, epoch = app.epoch;
    return () => app.doc === doc && doc.revision === revision && app.epoch === epoch;
  }

  async function download(replacing = false) {
    const doc = app.doc, current = currentRevision();
    try {
      MapIO.download(doc);
    } catch (error) {
      app.message("导出失败，请重试。" + error.message);
      return false;
    }
    if (!doc.dirty) {
      app.message("已发起 JSON 下载，请检查下载文件。");
      return true;
    }
    const ready = await dialog("确认已保存 JSON 文件", {
      rows: [["文件名", MapIO.filename(doc.metadata.name)], ["地图名称", doc.metadata.name],
        ["星系", doc.galaxy.stars.length], ["航线", doc.galaxy.edges.length]],
      message: "已发起下载，请检查文件是否已保存。若下载被取消，请选择「尚未保存」。",
      cancelLabel: "尚未保存",
      choices: [["confirm", replacing ? "已获得文件，继续替换" : "已获得文件"]],
    });
    if (ready?.action !== "confirm" || !current()) return false;
    doc.markExported();
    return true;
  }

  // 存档库、文件菜单和替换前保存共用同一个操作锁，嵌套调用时保留外层锁。
  async function locked(action) {
    const outlet = el("outlet");
    const busy = app.busy, inert = outlet.inert;
    app.busy = outlet.inert = true;
    try {
      return await action();
    } finally {
      app.busy = busy;
      outlet.inert = inert;
    }
  }

  async function saveOrBrowse(operation) {
    const result = await operation();
    if (!result) return false;
    if (result.status === "conflict") {
      const choice = await dialog("本机副本已发生变化", {
        message: "其他页面已更新或删除「" + result.entry.name + "」。当前编辑内容仍保留在内存中。",
        cancelLabel: "继续编辑",
        choices: [["copy", "另存为新副本"], ["browse", "打开存档库", "secondary"]],
      });
      if (choice?.action === "copy") return saveOrBrowse(library.saveAs);
      if (choice?.action === "browse") await saveOrBrowse(library.browse);
      return false;
    }
    if (result.status === "failed") {
      const choice = await dialog("保存失败", {
        message: result.error.name === "QuotaExceededError" ? "本机存储空间不足，请清理空间或导出 JSON。" :
          "无法保存本机副本，请尝试导出 JSON。" + result.error.message,
        choices: [["export", "导出 JSON"]],
      });
      if (choice?.action === "export") await download();
      return false;
    }
    return result.status === "saved" || result.status === "unchanged";
  }

  app.replace = (candidate, view, verify) => locked(async () => {
    const current = currentRevision();
    let discard = false;
    if (app.doc.dirty) {
      const answer = await dialog("当前星图尚未保存", {
        message: "「" + app.doc.metadata.name + "」存在未保存的修改。替换后将无法恢复。",
        choices: [["local", "保存到本机"], ["export", "导出 JSON", "secondary"], ["discard", "放弃修改", "danger"]],
      });
      if (!answer || !current()) return;
      discard = answer.action === "discard";
      if (answer.action === "export" && !await download(true)) return;
      if (answer.action === "local" && !await saveOrBrowse(library.saveCurrent)) return;
    }
    if (!current()) return;
    if (verify) await verify();
    if (!current() || (!discard && app.doc.dirty)) return;
    app.activate(candidate, view);
    app.message("已载入地图 · " + candidate.metadata.name);
  });

  async function createEmpty() {
    const answer = await dialog("新建空白星图", {
      fields: [["name", "地图名称", "未命名星图"], ["width", "地图宽度", 960, "number"],
        ["height", "地图高度", 610, "number"]],
      rows: [["初始星系数量", 0]],
      choices: [["create", "创建地图"]],
      validate: ({ name, width, height }) =>
        !name.trim() || !(+width > 0 && +height > 0) ? "请输入名称和正数尺寸" : "",
    });
    if (!answer) return;
    const { name, width, height } = answer.values;
    await app.replace(new MapDocument().createEmpty(name, +width, +height), "editor");
  }

  async function generate() {
    const seed = "AT-" + crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
    const answer = await dialog("生成新星域", {
      fields: [["seed", "星域种子", seed], ["count", "星系数量（1–1000）", app.doc.generator.baseCount || 80, "number"]],
      choices: [["generate", "生成星域"]],
      validate: ({ count }) => Number.isInteger(+count) && +count >= 1 && +count <= 1000
        ? "" : "星系数量必须为 1 到 1000 的整数",
    });
    if (!answer) return;
    const { seed: nextSeed, count } = answer.values;
    await app.replace(new MapDocument().createGenerated(nextSeed, +count), "overview");
  }

  let afterProperties;
  async function properties() {
    const { metadata, galaxy, generator } = app.doc;
    const answer = await dialog("地图属性", {
      fields: [["mapName", "地图名称", metadata.name], ["description", "地图描述", metadata.description, "textarea"]],
      rows: [
        ["创建方式", generator.type === "empty" ? "空白地图" : "种子生成"],
        ["生成种子", generator.seed], ["初始星系数量", generator.baseCount],
        ["当前星系数量", galaxy.stars.length], ["航线数量", galaxy.edges.length],
        ["地图尺寸", dimensions(galaxy)], ["导出格式", "V" + app.doc.exportVersion()],
      ],
      choices: [["apply", "应用修改"]],
      validate: ({ mapName }) => mapName.trim() ? "" : "请输入地图名称",
    });
    const next = afterProperties;
    afterProperties = null;
    if (answer) app.doc.execute({
      type: "metadata", name: answer.values.mapName, description: answer.values.description,
    });
    if (next) run(next);
  }

  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file || app.busy) return;
    picker.value = "";
    await locked(async () => {
      try {
        const candidate = await MapIO.read(file);
        const { galaxy, metadata } = candidate;
        const answer = await dialog("导入星图", {
          rows: [
            ["文件名", file.name], ["地图名称", metadata.name], ["存档版本", "V" + candidate.sourceVersion],
            ["恒星系", galaxy.stars.length], ["航线", galaxy.edges.length],
            ["行星", galaxy.stars.reduce((sum, node) => sum + node.system.planets.length, 0)],
            ["小行星带", galaxy.stars.reduce((sum, node) => sum + node.system.asteroidBelts.length, 0)],
            ["地图尺寸", dimensions(galaxy)],
          ],
          message: "✓ 文件校验通过",
          choices: [["load", "载入星图"]],
        });
        if (answer) await app.replace(candidate, "overview");
      } catch (error) {
        app.message("导入失败 · " + error.message);
      }
    });
  };

  const actions = { picture: () => app.current?.exportMap ? app.current.exportMap() :
    AtlasEditor.exportDialog(app, app.view === "overview" ? el("overviewMap") : null),
    library: () => locked(() => saveOrBrowse(library.browse)),
    save: () => locked(() => saveOrBrowse(library.saveCurrent)),
    saveAs: () => locked(() => saveOrBrowse(library.saveAs)),
    empty: createEmpty, generate, properties, import: () => picker.click(), export: () => download() };
  // 新增星系和地图属性有自己的模态表单，提示期间保留原表单和输入焦点。
  function handleForm(form, action) {
    const label = labels[action];
    if (el("exportPrompt")) return;
    const prompt = document.createElement("dialog");
    prompt.id = "exportPrompt";
    prompt.setAttribute("aria-label", "当前属性尚未应用");
    element(prompt, "h2", "当前属性尚未应用");
    const actions = element(prompt, "div", undefined, "file-actions");
    for (const [key, text] of [["cancel", "取消"], ["discard", "放弃修改后" + label], ["apply", "应用后" + label]]) {
      button(actions, text, () => prompt.close(key), key === "apply" ? "primary" : "");
    }
    prompt.onclose = () => {
      prompt.remove();
      if (!["discard", "apply"].includes(prompt.returnValue)) return;
      const parent = form.closest("dialog");
      if (prompt.returnValue === "apply") form.requestSubmit();
      else form.querySelector('button[type="button"]').click();
      if (parent.open) return;
      // 地图属性在异步 close 事件中提交，命令成功后才能继续。
      if (parent.id === "fileDialog") afterProperties = action;
      else run(action);
    };
    document.body.append(prompt);
    prompt.showModal();
  }
  function run(action) {
    menu.open = false;
    const draft = document.querySelector("#modal[open] form, #fileDialog[open] form:has(textarea)");
    if (app.busy) return;
    if (labels[action] && draft) return handleForm(draft, action);
    if (document.querySelector("dialog[open]")) return;
    app.guard(async () => {
      try {
        await actions[action]();
      } catch (error) {
        app.message(error.message);
      }
    }, labels[action]);
  }
  menu.onclick = event => {
    const target = event.target.closest("[data-file]");
    if (target) run(target.dataset.file);
  };
  document.addEventListener("click", event => {
    if (!menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      event.stopImmediatePropagation();
      menu.open = false;
      menu.querySelector("summary").focus();
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    const shortcuts = event.shiftKey ? { s: "saveAs", e: "export" } : { s: "save", o: "import" };
    if (!Object.hasOwn(shortcuts, key)) return;
    event.preventDefault();
    if (!event.repeat) run(shortcuts[key]);
  });
}
