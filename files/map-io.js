const MapIO = {
  // 索引中的名称是原始文件名，只有目录列表中的链接需要 URL 解码。
  saveNames(files) {
    const names = new Set(files.filter(name => typeof name === "string" &&
      /^[^/\\\x00-\x1f]+\.json$/i.test(name) && name.toLowerCase() !== "manifest.json"));
    const order = new Intl.Collator("zh-CN", { numeric: true });
    return [...names].sort((a, b) => order.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0));
  },

  async listSaves(directory, options) {
    try {
      const index = await fetch(new URL("manifest.json", directory), options);
      if (index.ok) {
        const data = await index.json();
        if (Array.isArray(data?.files)) return this.saveNames(data.files);
      }
    } catch {
      // 未部署索引或索引损坏时，尝试读取静态服务器的目录列表。
    }
    const response = await fetch(directory, options);
    if (!response.ok) throw new Error("无法读取 save/ 目录列表");
    const html = new DOMParser().parseFromString(await response.text(), "text/html");
    const links = Array.from(html.querySelectorAll("a[href]"), link => link.getAttribute("href"));
    const names = [];
    for (const href of links) {
      try {
        const url = new URL(href, directory);
        if (url.search || url.hash || !url.href.startsWith(directory.href)) continue;
        names.push(decodeURIComponent(url.pathname.slice(directory.pathname.length)));
      } catch {
        // 跳过无法解析的目录链接。
      }
    }
    return this.saveNames(names);
  },

  async readBuiltin(directory, name) {
    const response = await fetch(new URL(encodeURIComponent(name), directory), { cache: "no-store", redirect: "error" });
    if (!response.ok || Number(response.headers.get("Content-Length")) > MapFormat.limit)
      throw new Error("内置地图无法读取或超过 32 MiB");
    return this.read(await response.blob());
  },

  async loadDefault() {
    const directory = new URL("save/", document.baseURI);
    const options = { cache: "no-store", redirect: "error" };
    const names = await this.listSaves(directory, options);
    for (const [index, name] of names.entries()) {
      try {
        const doc = await this.readBuiltin(directory, name);
        const skipped = index ? "已跳过 " + index + " 份无效存档，" : "";
        return { doc, message: skipped + "已载入 save/" + name };
      } catch {
        // 单个文件损坏或已移走时，继续检查下一份存档。
      }
    }
    if (names.length) throw new Error("save/ 中没有可用的 JSON 存档");
    return null;
  },

  async read(file) {
    if (file.size > MapFormat.limit) throw new Error("文件超过 32 MiB，无法导入");
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error("文件格式错误，请检查 JSON 内容和编码");
    }
    return new MapDocument().importJSON(data);
  },

  filename(name) {
    let base = name.trim().replace(/[<>:"\/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "");
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base)) base = "_" + base;
    return (base || "未命名星图") + ".json";
  },

  snapshot(doc) {
    return new Blob([doc.exportJSON()], { type: "application/json;charset=utf-8" });
  },

  download(doc) {
    const blob = this.snapshot(doc);
    const link = document.createElement("a");
    link.download = this.filename(doc.metadata.name);
    link.href = URL.createObjectURL(blob);
    try {
      document.body.append(link);
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }
  },
};

if (typeof module !== "undefined") module.exports = MapIO;
