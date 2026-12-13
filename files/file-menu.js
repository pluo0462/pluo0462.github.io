function installFileMenu(app) {
  const menu = document.getElementById("files");
  const picker = document.getElementById("openFile");
  const dialog = (title, options) => fileDialog(app, title, options);
  const dimensions = galaxy => galaxy.width + " × " + galaxy.height;

  function download(markExported = true) {
    try {
      MapIO.download(app.doc);
      if (markExported) app.doc.markExported();
      app.message("已发起 JSON 下载，请检查下载文件。");
      return true;
    } catch (error) {
      app.message("导出失败，请重试。" + error.message);
      return false;
    }
  }

  app.replace = async (candidate, view, verify) => {
    const doc = app.doc, revision = doc.revision;
    if (doc.dirty) {
      const answer = await dialog("当前星图尚未保存", {
        message: "「" + app.doc.metadata.name + "」存在未保存的修改。替换后将无法恢复。",
        choices: [["discard", "放弃修改", "danger"], ["save", "先导出 JSON"]],
      });
      if (!answer || app.doc !== doc || doc.revision !== revision) return;
      if (answer.action === "save") {
        if (!download(false)) return;
        const ready = await dialog("确认已获得文件", {
          message: "请检查下载文件。确认后才会替换当前星图。",
          choices: [["replace", "已获得文件，继续替换"]],
        });
        if (!ready || app.doc !== doc || doc.revision !== revision) return;
        doc.markExported();
      }
    }
    if (verify) await verify();
    if (app.doc !== doc || doc.revision !== revision) return;
    app.activate(candidate, view);
    app.message("已载入地图 · " + candidate.metadata.name);
  };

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
    if (answer) app.doc.execute({
      type: "metadata", name: answer.values.mapName, description: answer.values.description,
    });
  }

  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file || app.busy) return;
    picker.value = "";
    app.busy = true;
    const outlet = document.getElementById("outlet");
    outlet.inert = true;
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
    } finally {
      outlet.inert = false;
      app.busy = false;
    }
  };

  const actions = { picture: () => app.current?.exportMap ? app.current.exportMap() :
    AtlasEditor.exportDialog(app, app.view === "overview" ? document.getElementById("overviewMap") : null),
    library: installLibrary(app, dialog), empty: createEmpty, generate, properties, import: () => picker.click(), export: download };
  // 新增星系和地图属性有自己的模态表单，提示期间保留原表单和输入焦点。
  function exportFromForm(form) {
    if (document.getElementById("exportPrompt")) return;
    const prompt = document.createElement("dialog");
    prompt.id = "exportPrompt";
    prompt.setAttribute("aria-label", "当前属性尚未应用");
    const title = document.createElement("h2");
    title.textContent = "当前属性尚未应用";
    const actions = document.createElement("div");
    actions.className = "file-actions";
    prompt.append(title, actions);
    for (const [key, text] of [["cancel", "取消"], ["discard", "放弃修改后导出"], ["apply", "应用后导出"]]) {
      const button = document.createElement("button");
      button.textContent = text;
      if (key === "apply") button.className = "primary";
      button.onclick = () => prompt.close(key);
      actions.append(button);
    }
    prompt.onclose = () => {
      prompt.remove();
      if (!["discard", "apply"].includes(prompt.returnValue)) return;
      const parent = form.closest("dialog");
      if (prompt.returnValue === "apply") form.requestSubmit();
      else form.querySelector('button[type="button"]').click();
      if (parent.open) return;
      // 属性表单在 close 事件中完成提交。
      if (parent.id === "fileDialog") {
        parent.addEventListener("close", () => queueMicrotask(download), { once: true });
      } else download();
    };
    document.body.append(prompt);
    prompt.showModal();
  }
  function run(action) {
    menu.open = false;
    const draft = document.querySelector("#modal[open] form, #fileDialog[open] form:has(textarea)");
    if (action === "export" && draft) return exportFromForm(draft);
    app.guard(async () => {
      try {
        await actions[action]();
      } catch (error) {
        app.message(error.message);
      }
    }, action === "export");
  }
  menu.onclick = event => {
    const button = event.target.closest("[data-file]");
    if (button) run(button.dataset.file);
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
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key !== "s" && key !== "o") return;
    event.preventDefault();
    if (!event.repeat) run(key === "s" ? "export" : "import");
  });
}
