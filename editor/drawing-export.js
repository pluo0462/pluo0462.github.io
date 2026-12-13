AtlasEditor.exportDialog = function (app, map, grid = MapGrid.defaults(), scale) {
  const doc = app.doc, { width, height } = doc.galaxy;
  const full = { x: 0, y: 0, width, height, w: width, h: height, scale: 1 };
  const current = map && MapGrid.viewport(map);
  if (current) current.scale = scale ?? width / map.viewBox.baseVal.width;
  const dialog = document.createElement("dialog");
  dialog.id = "pictureDialog";
  dialog.setAttribute("aria-label", "导出星图图片");
  dialog.innerHTML = `<h2>导出星图图片</h2><form>
    <div class="picture-preview"><img alt="星图预览"><output></output></div>
    <div class="picture-settings">
      <label>文件格式<select name="format"><option>PNG</option><option>SVG</option></select></label>
      <label>导出范围<select name="scope"><option value="full">完整星图</option><option value="current">当前视野</option></select></label>
      <label>输出倍率<select name="factor"><option value="1">1×</option><option value="2">2×</option><option selected value="4">4×</option><option value="8">8×</option></select></label>
      <label>星系名称<select name="names"><option value="auto">自动</option><option value="all">尽量显示全部</option><option value="none">隐藏</option></select></label>
      <div class="picture-options"></div>
      <label>文件名<input name="filename" required></label>
    </div>
    <div class="file-actions"><span role="alert"></span><button type="button">取消</button>
    <button class="primary" disabled>导出图片</button></div></form>`;
  document.body.append(dialog);
  const form = dialog.querySelector("form"), f = form.elements, submit = dialog.querySelector(".primary");
  const error = dialog.querySelector("[role=alert]"), image = dialog.querySelector("img");
  f.scope.options[1].disabled = !current;
  f.filename.value = doc.metadata.name;
  const settings = { background: "星空背景", stars: "恒星系", routes: "航线", annotations: "文字标注",
    regions: "区域及名称", grid: "坐标网格", transparent: "透明背景" };
  for (const [key, name] of Object.entries(settings)) {
    const label = document.createElement("label"), input = document.createElement("input");
    input.type = "checkbox";
    input.name = key;
    input.checked = !["grid", "transparent"].includes(key);
    label.append(input, name);
    dialog.querySelector(".picture-options").append(label);
  }
  let url, blob, size, frame, busy = false;
  function refresh() {
    if (!dialog.open || busy) return;
    const view = f.scope.value === "full" ? full : current;
    const png = f.format.value === "PNG";
    f.factor.disabled = !png;
    for (const option of f.factor.options) option.disabled = !MapExport.dimensions(view, +option.value).valid;
    size = MapExport.dimensions(view, +f.factor.value);
    dialog.querySelector("output").textContent = png ? size.width + " × " + size.height + " px" : "SVG · 矢量图";
    error.textContent = png && !size.valid ? "尺寸超限，请降低倍率或缩小范围" : "";
    const options = Object.fromEntries(Object.keys(settings).map(key => [key, f[key].checked]));
    options.names = f.names.value;
    try {
      const svg = MapExport.scene(doc, view, options, grid);
      blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      if (url) URL.revokeObjectURL(url);
      image.src = url = URL.createObjectURL(blob);
      submit.disabled = png && !size.valid;
    } catch (e) {
      error.textContent = "预览失败 · " + e.message;
      submit.disabled = true;
    }
  }
  form.onchange = e => {
    if (e.target === f.filename) return;
    submit.disabled = true;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(refresh);
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (!url || submit.disabled) return;
    busy = true;
    error.textContent = "正在生成图片…";
    form.inert = true;
    try {
      const png = f.format.value === "PNG";
      const result = png ? await MapExport.png(url, size) : blob;
      if (!dialog.open) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(result);
      link.download = MapIO.filename(f.filename.value).slice(0, -5) + (png ? ".png" : ".svg");
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      dialog.close();
      app.message("已发起图片下载 · " + link.download);
    } catch (e) {
      error.textContent = "导出失败，请降低倍率重试 · " + e.message;
    } finally {
      busy = false;
      form.inert = false;
    }
  };
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = () => {
    cancelAnimationFrame(frame);
    if (url) URL.revokeObjectURL(url);
    dialog.remove();
  };
  dialog.showModal();
  document.fonts.ready.then(refresh);
};
