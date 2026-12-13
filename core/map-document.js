// 距离和索引始终由实体构建，不依赖文件中的缓存。
function indexGalaxy({ width, height, stars, edges, nextId }) {
  const byId = new Map(stars.map(node => [node.id, node]));
  const neighbors = Object.create(null);
  for (const star of stars) neighbors[star.id] = [];
  const routes = edges.map(({ a, b }) => {
    const from = byId.get(a).position;
    const to = byId.get(b).position;
    neighbors[a].push(b);
    neighbors[b].push(a);
    return { a, b, d: Math.hypot(from.x - to.x, from.y - to.y) };
  });
  for (const list of Object.values(neighbors)) list.sort((a, b) => a - b);
  return { width, height, stars, edges: routes, nextId, byId, neighbors };
}

class MapDocument {
  constructor() {
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(event) {
    for (const listener of this.listeners) listener(event);
  }

  reset(metadata, generator, data, sourceVersion = 3, drawing = Drawing.empty()) {
    this.drawing = drawing;
    this.sourceVersion = sourceVersion;
    this.galaxy = indexGalaxy(data);
    this.metadata = metadata;
    this.generator = generator;
    this.history = new MapHistory();
    this.planetCounters = new Map();
    this.beltCounters = new Map();
    this.localCopies = new Map();
    this.revision = this.exportedRevision = 0;
    this.notify("reset");
    return this;
  }

  createGenerated(seed, baseCount) {
    const data = buildGalaxy(seed, baseCount);
    const now = new Date().toISOString();
    return this.reset(
      { name: seed.trim() || "未命名星图", description: "", createdAt: now, updatedAt: now },
      { type: "seeded", seed, baseCount }, { ...data, nextId: baseCount },
    );
  }

  createEmpty(name, width = 960, height = 610) {
    if (!name.trim() || ![width, height].every(v => Number.isFinite(v) && v > 0))
      throw new Error("请填写地图名称和有效的正数尺寸");
    const seed = "AT-" + crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
    const now = new Date().toISOString();
    return this.reset(
      { name: name.trim(), description: "", createdAt: now, updatedAt: now },
      { type: "empty", seed, baseCount: 0 },
      { width, height, stars: [], edges: [], nextId: 0 },
    );
  }

  importJSON(data) {
    const file = validateMapFile(data);
    const stars = file.galaxy.stars.map(record => SystemNode.fromRecord(record));
    return this.reset(file.metadata, file.generator, { ...file.galaxy, stars }, file.version, file.drawing);
  }

  exportVersion(galaxy = this.galaxy, drawing = this.drawing) {
    if (Drawing.custom(drawing)) return 5;
    return galaxy.stars.some(node => node.note) ? 4 : 3;
  }

  exportJSON(galaxy = this.galaxy, metadata = this.metadata, drawing = this.drawing) {
    const { width, height, nextId, stars, edges } = galaxy;
    return JSON.stringify({
      format: "astral-atlas", version: this.exportVersion(galaxy, drawing),
      ...(Drawing.custom(drawing) ? { drawing } : {}), metadata, generator: this.generator,
      galaxy: { width, height, nextId, stars, edges: edges.map(({ a, b }) => ({ a, b })) },
    }, null, 2);
  }

  get locallySaved() {
    return Array.from(this.localCopies.values()).some(copy => copy.revision === this.revision);
  }

  get dirty() { return this.revision !== this.exportedRevision && !this.locallySaved; }
  isDirty() { return this.dirty; }

  markExported() {
    this.exportedRevision = this.revision;
    this.notify("export");
  }

  // 撤销后另开编辑分支时，旧档案链接不能指向另一颗行星。
  nextPlanetId(system) {
    return Math.max(system.nextPlanetId, this.planetCounters.get(system.id) ?? 0);
  }

  nextBeltId(system) {
    return Math.max(system.nextBeltId, this.beltCounters.get(system.id) ?? 0);
  }

  execute(command, selection = null) {
    let record;
    if (Object.hasOwn(Drawing.labels, command.type)) {
      record = Drawing.command(this, command, selection);
      if (!record) return null;
    } else if (command.type === "metadata") {
      const name = command.name.trim(), description = command.description;
      if (!name) throw new Error("请输入地图名称");
      if (this.metadata.name === name && this.metadata.description === description) return null;
      record = { type: "metadata", label: "修改地图属性", before: { selection }, after: { selection } };
    } else {
      record = AtlasEditor.command(this.galaxy, this.generator.seed, selection, command);
      if (!record) return null;
    }
    if (["removeStars", "removeStar", "removeStarAndReconnect"].includes(command.type))
      Drawing.detach(this, record, command);
    record.before.metadata = this.metadata;
    record.before.revision = this.revision;
    record.after.metadata = { ...this.metadata, updatedAt: new Date().toISOString() };
    if (record.type === "metadata") {
      record.after.metadata.name = command.name.trim();
      record.after.metadata.description = command.description;
    }
    if (record.after.drawing || record.type === "updateNotes" || record.after.node?.note ||
        (record.after.edges?.length && ["editRoutes", "removeStarAndReconnect"].includes(record.type))) {
      const next = record.drawingOnly ? {} : AtlasEditor.applyRecord(this.galaxy, record, false);
      const json = this.exportJSON({ ...this.galaxy, ...next }, record.after.metadata, record.after.drawing);
      if (new Blob([json]).size > MapIO.limit) throw new Error("操作后文件超过 32 MiB，请减少内容");
    }
    record.after.revision = ++this.history.sequence;
    return this.apply(record);
  }

  undo() { return this.apply(this.history.peek("undo"), "undo"); }
  redo() { return this.apply(this.history.peek("redo"), "redo"); }

  apply(record, action) {
    if (!record) return null;
    const undo = action === "undo";
    const target = undo ? record.before : record.after;
    if (target.drawing) this.drawing = { ...target.drawing, nextId: Math.max(this.drawing.nextId, target.drawing.nextId) };
    if (!record.drawingOnly && record.type !== "metadata") {
      const next = AtlasEditor.applyRecord(this.galaxy, record, undo);
      this.galaxy = indexGalaxy({ ...this.galaxy, ...next });
      if (record.type === "updateSystem") {
        const { system } = record.after.node;
        this.planetCounters.set(system.id, this.nextPlanetId(system));
        this.beltCounters.set(system.id, this.nextBeltId(system));
      }
    }
    this.history.commit(record, action);
    this.metadata = target.metadata;
    this.revision = target.revision;
    const change = { drawingOnly: record.drawingOnly, selection: target.selection, label: record.label, type: record.type, action };
    this.notify(change);
    return change;
  }
}
