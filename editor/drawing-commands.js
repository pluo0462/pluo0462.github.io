const Drawing = (() => {
  const empty = () => ({
    layers: ["区域标记", "地名标注"].map((name, i) => ({ id: i + 1, name, locked: false, visible: true })),
    nextId: 3, annotations: [], regions: [],
  });
  const textStyle = { fontSize: 18, bold: false, align: "middle", color: "#99efd4", stroke: "#080f16",
    strokeWidth: 3, opacity: 1, rotation: 0 };
  const regionStyle = { fill: "#438acc", fillOpacity: 0.2, stroke: "#79baff", strokeWidth: 1.5, strokeStyle: "solid" };
  const keys = ["annotations", "regions"];
  const layer = (d, id) => d.layers.find(l => l.id === id);
  const objects = d => [...d.annotations, ...d.regions];
  const find = (d, id) => d.annotations.find(o => o.id === id) ?? d.regions.find(o => o.id === id);
  const selection = o => o ? { type: o.anchor ? "annotation" : "region", id: o.id } : null;
  const custom = d => d.annotations.length || d.regions.length ||
    d.layers.length !== 2 || empty().layers.some((l, i) => Object.keys(l).some(k => d.layers[i][k] !== l[k]));
  function point(a, g, position) {
    if (a.type === "point") return { x: a.x, y: a.y };
    const p = position ?? g.byId.get(a.starId).position;
    return { x: p.x + a.dx, y: p.y + a.dy };
  }
  function requireValid(ok, message = "制图数据无效") {
    if (!ok) throw new Error(message);
  }
  function validate(d, g, previous) {
    const id = n => Number.isSafeInteger(n) && n >= 0;
    const name = s => typeof s === "string" && s.trim() && [...s].length <= 500;
    const color = s => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
    const range = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
    const offset = a => a && Number.isFinite(a.dx) && Number.isFinite(a.dy);
    requireValid(d && id(d.nextId) && ["layers", ...keys].every(k => Array.isArray(d[k])) && d.layers.length);
    const used = new Set(), layers = new Set();
    for (const o of [...d.layers, ...objects(d)]) {
      requireValid(o && id(o.id) && o.id < d.nextId && !used.has(o.id), "制图编号无效或重复");
      used.add(o.id);
    }
    for (const l of d.layers) {
      requireValid(name(l.name) && typeof l.visible === "boolean" && typeof l.locked === "boolean", "图层属性无效");
      layers.add(l.id);
    }
    const old = new Set(previous?.regions ?? []);
    for (const k of keys) for (const o of d[k]) {
      requireValid(layers.has(o.layerId), "制图对象引用了不存在的图层");
      const s = o.style;
      requireValid(s && color(s.stroke) && range(s.strokeWidth, 0, 10), "描边无效");
      if (k === "annotations") {
        const a = o.anchor;
        requireValid(name(o.text), "标注需要 1 至 500 个字符");
        requireValid(!o.vertices && a && (a.type === "point" ? Number.isFinite(a.x) && Number.isFinite(a.y) :
          a.type === "star" && g.byId.has(a.starId) && offset(a)), "标注坐标或绑定星系无效");
        requireValid(color(s.color) && range(s.fontSize, 6, 120) && typeof s.bold === "boolean" &&
          ["start", "middle", "end"].includes(s.align) && range(s.opacity, 0, 1) &&
          range(s.rotation, -180, 180), "文字样式无效");
      } else {
        requireValid(!o.anchor && name(o.name) && offset(o.label) && typeof o.label.visible === "boolean" &&
          color(s.fill) && range(s.fillOpacity, 0, 1) && ["solid", "dashed", "dotted", "none"].includes(s.strokeStyle) &&
          Array.isArray(o.vertices), "区域属性无效");
        if (!old.has(o)) {
          const error = DrawingGeometry.problem(o.vertices, g);
          requireValid(!error, error);
        }
      }
    }
    return d;
  }
  const labels = {
    addAnnotation: "新增文字", updateAnnotation: "修改文字", removeAnnotation: "删除文字",
    addRegion: "新增区域", updateRegion: "修改区域", moveRegion: "移动区域", removeRegion: "删除区域",
    addLayer: "新增图层", updateLayer: "修改图层", removeLayer: "移除图层", duplicateLayer: "复制图层",
    reorderLayer: "调整图层顺序", moveDrawingObject: "调整对象图层",
  };
  function command(doc, c, selected) {
    const src = doc.drawing, { type, id } = c;
    const d = { ...src };
    const writable = key => requireValid(layer(d, key)?.locked === false, "图层不存在或已锁定");
    const allocate = () => d.nextId++;
    let next = null;
    if (type.endsWith("Layer")) {
      d.layers = src.layers.slice();
      const index = d.layers.findIndex(l => l.id === id);
      const l = d.layers[index];
      if (type !== "addLayer") requireValid(l);
      if (type === "addLayer") d.layers.push({ id: allocate(), name: c.name, visible: true, locked: false });
      if (type === "updateLayer") d.layers[index] = { ...l, ...c.patch, id };
      if (type === "reorderLayer") {
        requireValid(c.direction === 1 || c.direction === -1);
        const target = index + c.direction;
        if (!d.layers[target]) return null;
        d.layers.splice(target, 0, ...d.layers.splice(index, 1));
      }
      if (type === "duplicateLayer") {
        const copy = { ...l, id: allocate(), name: c.name, locked: false };
        d.layers.splice(index + 1, 0, copy);
        for (const k of keys) d[k] = src[k].concat(src[k].filter(o => o.layerId === id)
          .map(o => ({ ...o, layerId: copy.id, id: allocate() })));
      }
      if (type === "removeLayer") {
        writable(id);
        if (c.destination != null) {
          writable(c.destination);
          requireValid(c.destination !== id);
        }
        if (d.layers.length > 1) d.layers.splice(index, 1);
        for (const k of keys) d[k] = src[k].flatMap(o => o.layerId !== id ? [o] :
          c.destination == null ? [] : [{ ...o, layerId: c.destination }]);
      }
    } else {
      const original = find(src, id);
      const k = (type === "moveDrawingObject" ? original?.anchor : type.endsWith("Annotation")) ? "annotations" : "regions";
      const list = d[k] = src[k].slice();
      const index = list.indexOf(original);
      if (type.startsWith("add")) {
        const o = { ...structuredClone(c.object), id: allocate() };
        writable(o.layerId);
        list.push(o);
        next = selection(o);
      } else {
        requireValid(index >= 0, "对象不存在");
        writable(original.layerId);
        if (type.startsWith("remove")) list.splice(index, 1);
        else if (c.direction) {
          requireValid(c.direction === 1 || c.direction === -1);
          const step = Math.sign(c.direction);
          let j = index + step;
          while (list[j] && list[j].layerId !== original.layerId) j += step;
          if (!list[j]) return null;
          [list[index], list[j]] = [list[j], original];
          next = selection(original);
        } else {
          const o = { ...original, ...structuredClone(c.patch), id };
          writable(o.layerId);
          list[index] = o;
          next = selection(o);
        }
      }
    }
    validate(d, doc.galaxy, src);
    if (JSON.stringify(d) === JSON.stringify(src)) return null;
    return { type, label: labels[type], drawingOnly: true, before: { drawing: src, selection: selected },
      after: { drawing: d, selection: next } };
  }
  function bound(d, ids) {
    const removed = new Set(ids);
    return d.annotations.filter(o => o.anchor.type === "star" && removed.has(o.anchor.starId));
  }
  function detach(doc, record, c) {
    const d = doc.drawing, affected = new Set(bound(d, c.ids ?? [c.id]));
    if (!affected.size) return;
    const annotations = d.annotations.flatMap(o => {
      if (!affected.has(o)) return [o];
      if (c.deleteNotes && !layer(d, o.layerId).locked) return [];
      return [{ ...o, anchor: { type: "point", ...point(o.anchor, doc.galaxy) } }];
    });
    record.before.drawing = d;
    record.after.drawing = { ...d, annotations };
  }
  return { empty, custom, point, layer, find, objects, selection, validate, labels, command, detach, bound, textStyle, regionStyle };
})();
