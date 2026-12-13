const MapGrid = {
  defaults: () => ({ visible: false, snap: false, numbers: false, step: 20, color: "#507989", opacity: 0.2 }),
  sequence: 0,
  viewport(map) {
    const rect = map.getBoundingClientRect(), t = map.getScreenCTM().inverse();
    const a = new DOMPoint(rect.left, rect.top).matrixTransform(t);
    const b = new DOMPoint(rect.right, rect.bottom).matrixTransform(t);
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y, w: rect.width, h: rect.height };
  },
  render(group, g, config, view) {
    group.replaceChildren();
    if (!config.visible) return;
    const { x, y, width, height, w } = view;
    const scale = w / width, { color, opacity, step } = config;
    if (!(scale > 0 && Number.isFinite(scale))) return;
    const major = step * 5 * Math.max(1, Math.ceil(2 / (step * scale)));
    for (const size of step * scale < 6 ? [major] : [step, major]) {
      const id = "atlas-grid-" + ++this.sequence;
      const pattern = addSvg(group, "pattern", { id, patternUnits: "userSpaceOnUse", width: size, height: size });
      addSvg(pattern, "path", { d: "M0 " + size + "V0H" + size, fill: "none", stroke: color,
        "stroke-width": (size === major ? 3 : 1.5) / scale });
      addSvg(group, "rect", { width: g.width, height: g.height, fill: "url(#" + id + ")", opacity });
    }
    if (!config.numbers) return;
    const interval = major * Math.max(1, Math.ceil(80 / scale / major));
    for (const horizontal of [true, false]) {
      const start = horizontal ? x : y;
      const end = Math.min(horizontal ? g.width : g.height, start + (horizontal ? width : height));
      const first = Math.max(0, Math.ceil((start + 28 / scale) / interval)) * interval;
      for (let i = 0; i < 500 && first + i * interval <= end; i++) {
        const n = first + i * interval;
        addSvg(group, "text", { x: horizontal ? n : x + 6 / scale, y: horizontal ? y + 15 / scale : n,
          fill: color, "font-size": 11 / scale }).textContent = +n.toFixed(2);
      }
    }
  },
};
