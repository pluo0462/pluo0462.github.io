function addSvg(parent, tag, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}

function addRadialGradient(defs, id, stops, cx, cy, r) {
  const gradient = addSvg(defs, "radialGradient", { id, cx, cy, r });
  stops.forEach(([offset, color, opacity]) => addSvg(gradient, "stop", {
    offset, "stop-color": color, "stop-opacity": opacity,
  }));
  return "url(#" + id + ")";
}
