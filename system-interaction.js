// 指针位置先还原为圆轨道坐标，再反解对数距离。
function orbitFromPoint(x, y, projection, scale, original, { shiftKey, altKey }) {
  const radius = Math.max(36, Math.min(332, Math.hypot(x, y / 0.64)));
  const distance = projection.inverse(radius) / scale;
  return {
    relativeOrbit: shiftKey ? original.relativeOrbit : Math.max(orbitLimits.min, Math.min(orbitLimits.max, distance)),
    phase: altKey ? original.phase : Math.atan2(y / 0.64, x),
  };
}

function moveBelt(body, edge, delta) {
  const { innerOrbit, outerOrbit } = body;
  if (edge === "inner") return {
    innerOrbit: clampOrbit(innerOrbit + delta, orbitLimits.min, outerOrbit / clearance), outerOrbit,
  };
  if (edge === "outer") return {
    innerOrbit, outerOrbit: clampOrbit(outerOrbit + delta, innerOrbit * clearance, orbitLimits.max),
  };
  const width = outerOrbit - innerOrbit;
  const range = bandRange(orbitLimits, width);
  const start = clampOrbit(innerOrbit + delta, range.min, range.max);
  return { innerOrbit: start, outerOrbit: start + width };
}

function installOrbitDrag(chart, editor, signal) {
  let drag;
  function point(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(chart.getScreenCTM().inverse());
  }

  chart.addEventListener("pointerdown", event => {
    const marker = event.target.closest(".body");
    const index = Number(marker?.dataset.index);
    if (!editor.draft || !index || event.button !== 0 || drag || !editor.choose(index)) return;
    const profile = editor.profile;
    const body = profile.bodies[index];
    const projection = orbitProjection(profile);
    const r = projection.project(body.orbit.distance);
    const start = point(event);
    drag = {
      id: event.pointerId, marker, projection, body, scale: Math.sqrt(profile.star.luminosity),
      edge: event.target.closest("[data-edge]")?.dataset.edge,
      startRadius: Math.hypot(start.x, start.y / 0.64),
      orbit: chart.querySelector('ellipse[data-index="' + index + '"]'),
      dx: start.x - r * Math.cos(body.phase ?? 0), dy: start.y - r * 0.64 * Math.sin(body.phase ?? 0),
      x: event.clientX, y: event.clientY,
    };
    chart.setPointerCapture(event.pointerId);
    event.preventDefault();
  }, { signal });

  function move(event) {
    if (event.pointerId !== drag?.id) return;
    if (!drag.value && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 3) return;
    chart.classList.add("dragging");
    const { projection, scale, body, marker, orbit, dx, dy } = drag;
    const p = point(event);
    if (body.kind === "belt") {
      const radius = clampOrbit(Math.hypot(p.x, p.y / 0.64), 36, 332);
      const delta = (projection.inverse(radius) - projection.inverse(drag.startRadius)) / scale;
      const value = moveBelt(body, drag.edge, delta);
      drag.value = value;
      const inner = value.innerOrbit * scale, outer = value.outerOrbit * scale;
      drawBeltMarker(marker, { ...body, orbit: { inner, outer } }, projection.project(inner), projection.project(outer));
      editor.previewDrag(value);
      return;
    }
    const value = orbitFromPoint(p.x - dx, p.y - dy, projection, scale, body, event);
    drag.value = value;
    const r = projection.project(value.relativeOrbit * scale);
    const x = r * Math.cos(value.phase), y = r * 0.64 * Math.sin(value.phase);
    marker.setAttribute("transform", "translate(" + x + " " + y + ")");
    marker.querySelector("text").setAttribute("y", y < 0 ? -23 : 33);
    orbit.setAttribute("rx", r);
    orbit.setAttribute("ry", r * 0.64);
    editor.previewDrag(value);
  }

  function finish(cancel) {
    const { id, value } = drag;
    drag = null;
    chart.classList.remove("dragging");
    if (chart.hasPointerCapture(id)) chart.releasePointerCapture(id);
    if (value) editor.endDrag(cancel ? null : value);
  }

  chart.addEventListener("pointermove", move, { signal });
  chart.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    move(event);
    finish(false);
  }, { signal });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    chart.addEventListener(type, event => {
      if (drag?.id === event.pointerId) finish(true);
    }, { signal });
  }
  return {
    get active() { return Boolean(drag); },
    cancel() { if (drag) finish(true); },
  };
}
