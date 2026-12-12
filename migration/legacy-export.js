function convertLegacy(key, raw) {
  const prefix = "astral-atlas:sector:v1:";
  const [seed, baseCount] = JSON.parse(key.slice(prefix.length));
  const { stars, edges, width, height, nextId = baseCount } = JSON.parse(raw);
  const now = new Date().toISOString();
  return new MapDocument().importJSON({
    format: "astral-atlas", version: 1,
    metadata: { name: seed.trim() || "未命名星图", description: "", createdAt: now, updatedAt: now },
    generator: { type: "seeded", seed, baseCount },
    galaxy: {
      width, height, nextId, edges,
      stars: stars.map(item => item.system ? item : SystemNode.fromRecord(item)),
    },
  });
}

function listLegacy(storage) {
  const list = document.getElementById("list");
  const prefix = "astral-atlas:sector:v1:";
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const row = document.createElement("div");
    row.className = "bar";
    list.append(row);
    try {
      const doc = convertLegacy(key, storage.getItem(key));
      const { stars, edges } = doc.galaxy;
      row.textContent = doc.metadata.name + "（初始 " + doc.generator.baseCount + "） · " +
        stars.length + " 个星系 · " + edges.length + " 条航线";
      const download = document.createElement("button");
      download.textContent = "导出 JSON";
      download.onclick = () => {
        try {
          MapIO.download(doc);
          download.textContent = "已发起下载";
        } catch (error) {
          document.getElementById("summary").textContent = error.message;
        }
      };
      row.append(download);
    } catch (error) {
      row.textContent = key.slice(prefix.length) + " · 存档损坏，无法导出。" + error.message;
    }
  }
  document.getElementById("summary").textContent = "检测到 " + list.childElementCount + " 份旧版存档";
}

try {
  listLegacy(localStorage);
} catch {
  document.getElementById("summary").textContent = "无法读取旧存档，请检查浏览器权限。";
}
