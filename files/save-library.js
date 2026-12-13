// 摘要和正文同事务提交，列表只读取摘要。版本号在写事务内核对。
const SaveLibrary = (() => {
  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("astral-atlas-library", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("entries", { keyPath: "id" });
        request.result.createObjectStore("maps");
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }

  async function transaction(mode, work) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(["entries", "maps"], mode);
        let result, failure;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure ?? tx.error);
        work(tx.objectStore("entries"), tx.objectStore("maps"), value => { result = value; }, message => {
          failure = new Error(message, { cause: "version-conflict" });
          tx.abort();
        });
      });
    } finally {
      db.close();
    }
  }

  function list() {
    return transaction("readonly", (entries, maps, done) => {
      const request = entries.getAll();
      request.onsuccess = () => done(request.result.sort((a, b) => b.updated - a.updated));
    });
  }

  function read(entry, verifyOnly = false) {
    return transaction("readonly", (entries, maps, done, fail) => {
      const check = entries.get(entry.id);
      check.onsuccess = () => {
        if (check.result?.version !== entry.version) return fail("副本已变更，请重新打开存档库");
        if (verifyOnly) return done(true);
        const request = maps.get(entry.id);
        request.onsuccess = () => done(request.result);
      };
    });
  }

  function write(previous, snapshot) {
    const id = previous?.id ?? crypto.randomUUID();
    return transaction("readwrite", (entries, maps, done, fail) => {
      const request = entries.get(id);
      request.onsuccess = () => {
        if (request.result?.version !== previous?.version)
          return fail("副本已被其他页面更新或删除。请刷新存档库或另存副本。");
        if (snapshot) {
          const { blob, name, stars, routes } = snapshot;
          const entry = { id, name, stars, routes, size: blob.size, updated: Date.now(),
            version: (previous?.version ?? 0) + 1 };
          entries.put(entry);
          maps.put(blob, id);
          done(entry);
        } else {
          entries.delete(id);
          maps.delete(id);
        }
      };
    });
  }

  function snapshot(doc, name) {
    const blob = MapIO.snapshot(doc);
    return { name, blob, stars: doc.galaxy.stars.length, routes: doc.galaxy.edges.length };
  }

  return { list, read, verify: entry => read(entry, true), snapshot, create: data => write(null, data),
    replace: (entry, data) => write(entry, data), remove: entry => write(entry, null) };
})();

function installLibrary(app, dialog) {
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("astral-atlas-library") : null;
  const directory = new URL("save/", document.baseURI);
  const size = bytes => (bytes / 1024).toFixed(1) + " KiB";
  function invalidate({ id, version }) {
    const copy = app.doc?.localCopies.get(id);
    if (copy && copy.version < version) {
      app.doc.unlinkLocal(id);
      app.status();
      app.message("本机副本已在其他页面更改，当前星图仍保留在内存中。");
    }
  }
  if (channel) channel.onmessage = event => invalidate(event.data);

  async function suggestName(base) {
    const names = new Set((await SaveLibrary.list()).map(entry => entry.name));
    let name = base;
    for (let i = 2; names.has(name); i++) name = base + " (" + i + ")";
    return name;
  }

  async function save(entry, direct = false) {
    const doc = app.doc, revision = doc.revision;
    const name = entry?.name;
    let data;
    try {
      if (!direct) {
        data = SaveLibrary.snapshot(doc, name);
        const base = doc.activeLocal ? doc.activeLocal.name + " 副本" : doc.metadata.name;
        const answer = await dialog(entry ? "覆盖本机副本？" : "保存本机副本", {
          fields: [["copyName", "副本名称", name ?? await suggestName(base)]],
          rows: [["星系", data.stars], ["航线", data.routes], ["存档大小", size(data.blob.size)]],
          message: entry ? "将以当前星图替换「" + entry.name + "」，此操作不可撤销。" :
            "副本仅保存在当前浏览器。清理站点数据会删除副本，建议另行导出 JSON。",
          choices: [["save", entry ? "确认覆盖" : "保存副本", entry ? "danger" : "primary"]],
          validate: values => values.copyName.trim() ? "" : "请输入副本名称",
        });
        if (!answer || app.doc !== doc || doc.revision !== revision) return { status: "cancelled" };
        data.name = answer.values.copyName.trim();
      }
      app.saving = true;
      app.status();
      if (direct && entry.revision === revision) {
        await SaveLibrary.verify(entry);
        app.message("本机副本已是最新 · " + name);
        return { status: "unchanged", entry };
      }
      data ??= SaveLibrary.snapshot(doc, name);
      const saved = await (entry ? SaveLibrary.replace(entry, data) : SaveLibrary.create(data));
      doc.linkLocal(saved, revision);
      channel?.postMessage({ id: saved.id, version: saved.version });
      app.message("已保存本机副本 · " + saved.name);
      return { status: "saved", entry: saved };
    } catch (error) {
      if (error.cause === "version-conflict") {
        if (doc.localCopies.get(entry.id)?.version === entry.version) doc.unlinkLocal(entry.id);
        return { status: "conflict", entry };
      }
      return { status: "failed", error };
    } finally {
      app.saving = false;
      app.status();
    }
  }

  function saveCurrent() {
    const entry = app.doc.activeLocal;
    return entry ? save(entry, true) : save();
  }

  const saveAs = () => save();
  const overwrite = entry => save(entry);

  async function remove(entry) {
    const answer = await dialog("删除本机副本？", {
      message: "「" + entry.name + "」将永久删除。已打开的星图仍保留在内存中。",
      choices: [["delete", "确认删除", "danger"]],
    });
    if (!answer) return;
    await SaveLibrary.remove(entry);
    app.doc.unlinkLocal(entry.id);
    channel?.postMessage({ id: entry.id, version: entry.version + 1 });
    app.status();
    app.message("已删除本机副本");
  }

  async function load(entry, builtin) {
    if (!builtin) return MapIO.read(await SaveLibrary.read(entry));
    return MapIO.readBuiltin(directory, entry.name);
  }

  async function browse(builtin = false) {
    let entries = [], warning = "";
    try {
      entries = builtin ? (await MapIO.listSaves(directory, { cache: "no-store", redirect: "error" }))
        .map(name => ({ name })) : await SaveLibrary.list();
    } catch {
      warning = builtin ? "内置目录不可用" : "本机存储不可用，请使用 JSON 导出";
    }
    const answer = await dialog("存档库 · " + (builtin ? "内置地图" : "本机副本"), {
      message: warning || (!entries.length ? "暂无存档" : builtin ? "内置地图只读，打开前可预览详情。" :
        "副本仅保存在此浏览器，请定期导出 JSON 备份。"),
      content(form, make) {
        const list = make(form, "div", undefined, "save-list");
        entries.forEach((entry, index) => {
          const row = make(list, "section");
          make(row, "strong", entry.name);
          if (!builtin) make(row, "small", new Date(entry.updated).toLocaleString("zh-CN") +
            " · " + entry.stars + " 星系 · " + entry.routes + " 航线 · " + size(entry.size));
          const actions = make(row, "div", undefined, "file-actions");
          for (const [key, label] of [["open", "打开"], ["copy", "复制"], ["download", "下载 JSON"],
            ...builtin ? [] : [["overwrite", "覆盖"], ["delete", "删除"]]]) {
            AtlasUI.submit(actions, label, key === "delete" ? "danger" : "").value = key + ":" + index;
          }
        });
      },
      choices: [["switch", builtin ? "本机副本" : "内置地图", "secondary"], ["save", "另存当前星图"]],
    });
    if (!answer) return;
    const [key, index] = answer.action.split(":");
    if (key === "switch") return browse(!builtin);
    if (key === "save") return saveAs();
    const entry = entries[index];
    if (key === "overwrite") return overwrite(entry);
    if (key === "delete") return remove(entry);
    const candidate = await load(entry, builtin);
    if (key === "download") return MapIO.download(candidate);
    if (key === "copy") {
      const copy = await SaveLibrary.create(SaveLibrary.snapshot(candidate, entry.name + " 副本"));
      app.message("已复制到本机 · " + copy.name);
      return;
    }
    const { galaxy } = candidate;
    const preview = await dialog("打开星图", {
      rows: [["存档", entry.name], ["地图", candidate.metadata.name], ["版本", "V" + candidate.sourceVersion],
        ["恒星系", galaxy.stars.length], ["航线", galaxy.edges.length], ["尺寸", galaxy.width + " × " + galaxy.height]],
      message: "校验通过，载入后将重置当前编辑历史。",
      choices: [["load", "确认载入"]],
    });
    if (!preview) return;
    if (!builtin) {
      candidate.exportedRevision = null;
      candidate.linkLocal(entry, candidate.revision);
    }
    // 用户可能在预览或放弃现有修改的确认框停留较久。
    await app.replace(candidate, "editor", builtin ? null : () => SaveLibrary.verify(entry));
  }

  return { browse, saveCurrent, saveAs, overwrite };
}
