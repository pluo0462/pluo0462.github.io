const MapExport = {
  dimensions(view, factor) {
    const width = Math.round(view.w * factor), height = Math.round(view.h * factor);
    return { width, height, valid: width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 40960000 };
  },
  scene(doc, view, options, grid) {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-20000px;top:0;visibility:hidden;pointer-events:none";
    document.body.append(host);
    try {
      const { x, y, width, height, w, h } = view;
      const svg = addSvg(host, "svg", { width: w, height: h, viewBox: [x, y, width, height].join(" "),
        "font-family": "Inter, Microsoft YaHei, Noto Sans CJK SC, sans-serif" });
      if (!options.transparent) {
        addSvg(svg, "rect", { x, y, width, height, fill: "#080f16" });
        if (options.background !== false) {
          const defs = addSvg(svg, "defs");
          for (const [id, cx, cy, color] of [["mist1", "37%", "36%", "#173338"], ["mist2", "70%", "61%", "#272c45"]]) {
            const fill = addRadialGradient(defs, id, [["0%", color, 0.5], ["100%", color, 0]], cx, cy, "44%");
            addSvg(svg, "rect", { x, y, width, height, fill });
          }
        }
      }
      const world = addSvg(svg, "g");
      const layout = createStarMap(world, doc.galaxy)({ drawing: doc.drawing, options: { ...options, static: true } });
      if (options.grid) MapGrid.render(layout.grid, doc.galaxy, { ...grid, visible: true }, view);
      if (options.names !== "none") layout("", options.names === "all" || view.scale >= 1.7);
      if (options.stars === false) world.querySelectorAll(".node").forEach(n => n.remove());
      world.querySelectorAll(".star-hit,.search-ring,.core,title").forEach(n => n.remove());
      for (const node of world.querySelectorAll(".node")) {
        for (const attr of ["class", "role", "tabindex", "aria-label", "data-id"]) node.removeAttribute(attr);
      }
      layout.dispose();
      return new XMLSerializer().serializeToString(svg);
    } finally {
      host.remove();
    }
  },
  async png(source, size) {
    if (!size.valid) throw new Error("分辨率超限，请降低倍率");
    const image = new Image();
    const canvas = document.createElement("canvas");
    try {
      image.src = source;
      await image.decode();
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("画布不可用");
      ctx.drawImage(image, 0, 0, size.width, size.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("PNG 编码失败");
      return blob;
    } finally {
      canvas.width = canvas.height = 0;
    }
  },
};
