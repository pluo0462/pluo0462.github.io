AtlasEditor.drawingOverlay = function ({ editor, ui, map, active, object, locked }) {
  const group = AtlasEditor.el("drawingHandles");
  function outline(v, color, closed) {
    addSvg(group, closed ? "polygon" : "polyline", {
      points: v.map(p => p.x + "," + p.y).join(" "), fill: closed ? color + "22" : "none",
      stroke: color, "stroke-dasharray": "5 3", "vector-effect": "non-scaling-stroke",
    });
  }
  return function controls(cursor, invalid, preview) {
    group.replaceChildren();
    if (!active()) return;
    const scale = map.getScreenCTM()?.a || 1;
    const mint = "#99efd4", color = invalid ? "#ef8c8c" : mint;
    function dot(p, r, fill, attrs = {}) {
      addSvg(group, "circle", { cx: p.x, cy: p.y, r: r / scale, stroke: color, fill,
        "stroke-width": 1.5 / scale, ...attrs });
    }
    if (ui.mode === "polygon") {
      const v = ui.points;
      if (v.length) outline(cursor ? v.concat(cursor) : v, color, false);
      v.forEach((p, i) => dot(p, i ? 3 : 6, i ? color : "#10242a"));
      return;
    }
    const o = preview ?? ui.draft ?? object();
    if (!o) return;
    if (o.anchor) {
      const p = Drawing.point(o.anchor, editor.galaxy);
      dot(p, 5, "none");
      if (o.id == null) {
        const a = addSvg(group, "text", { transform: "translate(" + p.x + " " + p.y + ") rotate(" + o.style.rotation + ")",
          fill: o.style.color, "text-anchor": o.style.align, "font-size": o.style.fontSize, stroke: o.style.stroke,
          "stroke-width": o.style.strokeWidth, opacity: o.style.opacity, "paint-order": "stroke",
          "font-weight": o.style.bold ? 700 : 400 });
        o.text.split("\n").forEach((s, i) => { addSvg(a, "tspan", { x: 0, y: i * 1.3 * o.style.fontSize }).textContent = s; });
      }
      return;
    }
    const v = o.vertices;
    outline(v, color, true);
    if (o.id == null) {
      const polygon = group.lastChild;
      polygon.setAttribute("fill", o.style.fill);
      polygon.setAttribute("fill-opacity", o.style.fillOpacity);
      polygon.setAttribute("stroke", o.style.stroke);
      if (o.label.visible) {
        const p = DrawingGeometry.center(v);
        addSvg(group, "text", { x: p.x, y: p.y, fill: o.style.stroke, "text-anchor": "middle" }).textContent = o.name;
      }
    }
    if (ui.edit && !locked(o)) {
      v.forEach((p, i) => {
        const b = v[(i + 1) % v.length];
        dot({ x: (p.x + b.x) / 2, y: (p.y + b.y) / 2 }, 4, "#10242a", { "data-mid": i });
      });
      v.forEach((p, i) => dot(p, 5, ui.vertex === i ? "#ffb655" : mint, { "data-vertex": i }));
    }
  };
};
