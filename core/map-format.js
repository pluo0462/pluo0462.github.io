// 文档和文件入口共用同一份 JSON 结构与 UTF-8 字节预算。
const MapFormat = {
  limit: 32 * 1024 * 1024,

  version(galaxy, drawing) {
    if (Drawing.custom(drawing)) return 5;
    return galaxy.stars.some(node => node.note) ? 4 : 3;
  },

  fits(json) {
    // UTF-16 每个码元至多占三个 UTF-8 字节，只有接近上限时才需要编码。
    return json.length * 3 <= this.limit ||
      (json.length <= this.limit && new TextEncoder().encode(json).byteLength <= this.limit);
  },

  serialize({ galaxy, drawing, metadata, generator }, pretty = true) {
    const { width, height, nextId, stars, edges } = galaxy;
    const version = this.version(galaxy, drawing);
    const data = {
      format: "astral-atlas", version,
      ...(version === 5 ? { drawing } : {}), metadata, generator,
      galaxy: { width, height, nextId, stars, edges: edges.map(({ a, b }) => ({ a, b })) },
    };
    if (pretty) {
      const json = JSON.stringify(data, null, 2);
      if (this.fits(json)) return json;
    }
    const compact = JSON.stringify(data);
    if (!this.fits(compact)) throw new Error("星图超过 32 MiB，请减少内容");
    return compact;
  },
};
