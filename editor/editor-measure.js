AtlasEditor.createMeasure = function (editor) {
  const { state } = editor;
  const { element, button, stats } = editor.inspector;
  function point(id, coords) {
    return id === null ? coords : { id, ...editor.galaxy.byId.get(id).position };
  }
  function click(id, coords) {
    const target = point(id, coords);
    const m = state.measurement;
    if (!m || m.to) state.measurement = { from: target };
    else m.to = target;
    editor.network.render();
    editor.hint(state.measurement.to ? "点击开始下一次测量" : "选择终点 · Esc 取消");
  }
  function hover(id, coords) {
    const m = state.measurement;
    if (!m || m.to) return;
    const end = point(id, coords);
    editor.network.line(m.from, end);
    editor.hint("直线距离 " + SpatialGeometry.distance(m.from, end).toFixed(2) + " · 点击固定终点");
  }
  function render(panel) {
    const { from, to } = state.measurement ?? {};
    const name = p => p.id === undefined ? p.x.toFixed(2) + ", " + p.y.toFixed(2) : editor.galaxy.byId.get(p.id).system.name;
    if (!to) {
      element(panel, "p", from ? "起点 · " + name(from) + "，请选择终点" : "点击任意位置开始测量，点击星系可吸附到中心。");
    } else {
      const { dx, dy, d, path, length } = NetworkAnalysis.measure(editor.galaxy, from, to);
      const signed = n => (n > 0 ? "+" : "") + n.toFixed(2);
      stats([["起点", name(from)], ["终点", name(to)], ["直线距离", d.toFixed(2)],
        ["X 轴差值", signed(dx)], ["Y 轴差值", signed(dy)]], panel);
      if (path?.length) stats([["最少跳数", path.length - 1], ["对应航程", length.toFixed(2)]], panel);
      else if (path) element(panel, "p", "当前没有可达航线");
      if (path && from.id !== to.id && !editor.galaxy.neighbors[from.id].includes(to.id))
        button(panel, "创建直连航线", () => editor.network.direct(from.id, to.id, d), "primary");
    }
    if (from) button(panel, "重新测量", () => editor.tool("measure"));
    button(panel, "结束测量", () => editor.tool("select"));
  }
  return { click, hover, render };
};
