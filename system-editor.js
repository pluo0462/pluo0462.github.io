function createSystemEditor(app, signal, view) {
  const $ = id => document.getElementById(id);
  const hint = $("orbitHint");
  const browseHint = hint.textContent;
  const editHint = "拖动行星调整轨道 · Shift 锁定距离 · Alt 锁定角度";
  const original = () => app.doc.galaxy.byId.get(view.id).system;
  const selectedId = () => view.profile?.planets[view.selected - 1]?.id;
  const selectedPlanet = () => draft.planets[view.selected - 1];
  const scale = () => Math.sqrt(view.profile.star.luminosity);
  const number = value => Number(value.toPrecision(9));
  const degrees = phase => ((phase * 180 / Math.PI) % 360 + 360) % 360;
  let draft, initialId, editingField;
  const inputErrors = new Map();

  for (const [, code, label] of AtlasProfile.spectra)
    $("spectrum").add(new Option(code + " 型 · " + label, code));
  for (const type of planetTypes) $("planetType").add(new Option(AtlasProfile.typeLabel(type), type));
  ["极小", "小型", "中型", "大型", "巨型"].forEach((name, i) => $("planetSize").add(new Option(name, i)));

  function updateHistory() {
    for (const action of ["undo", "redo"]) {
      const button = $(action === "undo" ? "systemUndo" : "systemRedo");
      const record = app.doc.history.peek(action);
      button.disabled = !record;
      button.title = record ? button.textContent + " · " + record.label : button.textContent;
    }
  }

  function mode(active) {
    $("explorer").classList.toggle("editing", active);
    $("browseActions").hidden = active;
    for (const id of ["editActions", "bodyEditor", "addPlanet"]) $(id).hidden = !active;
    hint.textContent = active ? editHint : browseHint;
    inputErrors.clear();
    $("systemError").textContent = "";
    app.status();
  }

  function pending() {
    return Boolean(draft && (inputErrors.size || JSON.stringify(original()) !== JSON.stringify(draft)));
  }

  function check() {
    let error = inputErrors.values().next().value;
    if (!error && app.doc.galaxy.stars.some(s => s.id !== draft.id && s.system.name === draft.name))
      error = "恒星系名称已被使用";
    if (!error) {
      try {
        validateSystemBodies(draft);
      } catch (problem) {
        error = problem.message;
      }
    }
    $("systemError").textContent = error;
    $("applySystem").disabled = Boolean(error);
    app.status();
    return !error;
  }

  function field(id, value) {
    if ($(id) !== editingField && !inputErrors.has(id)) $(id).value = value;
  }

  function orbitFields(planet) {
    field("distanceAU", number(planet.relativeOrbit * scale()));
    field("angle", number(degrees(planet.phase)));
    const close = draft.planets.some(p => p.id !== selectedId() &&
      Math.abs(Math.log(p.relativeOrbit / planet.relativeOrbit)) < Math.log(1.1));
    $("orbitWarning").textContent = close ? "相邻轨道间距不足 10%，示意图可能重叠。" : "";
  }

  function forecast(body) {
    const period = Number(body.orbit.period.toPrecision(5));
    const rating = body.habitability ? body.habitability.value + "%" : "不适用";
    $("planetForecast").textContent = body.environment.temperature + " ℃ · 公转 " + period + " 天 · 宜居度 " + rating;
  }

  function sync() {
    if (!draft) return;
    const planet = selectedPlanet();
    $("starFields").hidden = Boolean(planet);
    $("planetFields").hidden = !planet;
    $("addPlanet").disabled = draft.planets.length >= orbitLimits.count;
    $("orbitWarning").textContent = "";
    if (planet) {
      field("planetName", planet.name ?? "");
      $("planetName").placeholder = draft.name + " " + orbitNumber(planet.orbitOrder) + "（自动）";
      field("planetType", planet.type);
      field("planetSize", planet.sizeClass);
      orbitFields(planet);
      forecast(view.profile.planets[view.selected - 1]);
    } else {
      field("starName", draft.name);
      field("spectrum", draft.primaryStar.spectralType ?? "");
    }
    check();
  }

  function refresh(id) {
    orderPlanets(draft.planets);
    view.render(draft, id);
  }

  function choose(index) {
    if (draft && (inputErrors.size || drag.active)) return false;
    view.selectBody(index);
    return true;
  }

  $("bodyEditor").oninput = event => {
    const input = event.target;
    const planet = selectedPlanet();
    const id = planet?.id;
    const value = input.value.trim();
    const n = input.valueAsNumber;
    let inputError = "";
    switch (input.id) {
      case "starName":
        if (value) draft.name = value;
        else inputError = "请输入恒星系名称";
        break;
      case "spectrum":
        if (value) draft.primaryStar.spectralType = value;
        else delete draft.primaryStar.spectralType;
        break;
      case "planetName":
        if (value) planet.name = value;
        else delete planet.name;
        break;
      case "planetType": planet.type = value; break;
      case "planetSize": planet.sizeClass = Number(value); break;
      case "distanceAU": {
        const r = n / scale();
        if (!Number.isFinite(r) || r < orbitLimits.min || r > orbitLimits.max)
          inputError = "距离范围为 " + Math.ceil(orbitLimits.min * scale() * 1e8) / 1e8 +
            " 至 " + Math.floor(orbitLimits.max * scale() * 1e8) / 1e8 + " AU";
        else planet.relativeOrbit = r;
        break;
      }
      case "angle":
        if (!input.validity.valid) inputError = "请输入 0 至 360 度的角度";
        else planet.phase = n % 360 * Math.PI / 180;
        break;
    }
    if (inputError) {
      inputErrors.set(input.id, inputError);
      return check();
    }
    inputErrors.delete(input.id);
    editingField = input;
    refresh(id);
    editingField = null;
  };

  $("editSystem").onclick = () => {
    initialId = selectedId();
    draft = new StarSystem(structuredClone(original()));
    mode(true);
    view.selectBody(view.selected);
  };

  function discard() {
    drag.cancel();
    draft = null;
    mode(false);
    view.reload(view.id, initialId);
  }

  function apply() {
    if (drag.active || !check()) return false;
    const id = selectedId();
    try {
      app.doc.execute({ type: "updateSystem", id: view.id, system: draft }, AtlasEditor.star(view.id));
    } catch (error) {
      $("systemError").textContent = error.message;
      return false;
    }
    draft = null;
    mode(false);
    view.reload(view.id, id);
    return true;
  }

  $("cancelSystem").onclick = discard;
  $("applySystem").onclick = apply;
  $("addPlanet").onclick = () => {
    if (inputErrors.size || drag.active) return;
    try {
      refresh(draft.addPlanet(app.doc.nextPlanetId(draft)).id);
    } catch (error) {
      $("systemError").textContent = error.message;
    }
  };
  $("removePlanet").onclick = async () => {
    if (drag.active) return;
    const planet = view.profile.planets[view.selected - 1];
    const answer = await fileDialog(app, "删除行星", {
      message: "从草稿中移除「" + planet.name + "」？其他行星的轨道距离保持不变。",
      choices: [["remove", "删除行星", "danger"]],
    });
    if (!answer || signal.aborted) return;
    draft.planets.splice(view.selected - 1, 1);
    if (draft.planets.every(p => p.id < original().nextPlanetId)) draft.nextPlanetId = original().nextPlanetId;
    inputErrors.clear();
    refresh(draft.planets[view.selected - 1]?.id ?? draft.planets.at(-1)?.id);
  };

  async function guard(action, exporting) {
    if (drag.active) return;
    if (!pending()) {
      if (draft && !exporting) discard();
      return action();
    }
    const answer = await fileDialog(app, "恒星系修改尚未应用", {
      message: "取消可继续编辑当前草稿。",
      choices: [
        ["discard", exporting ? "放弃修改后导出" : "放弃修改", "danger"],
        ["apply", exporting ? "应用后导出" : "应用修改"],
      ],
    });
    if (!answer || signal.aborted) return;
    if (answer.action === "discard") discard();
    else if (!apply()) return;
    action();
  }

  function previewDrag(value) {
    orbitFields(value);
    forecast(AtlasProfile.generatePlanetProfile(selectedPlanet(), view.profile.star, draft.generationSeed, value.relativeOrbit));
    const zone = value.relativeOrbit < 0.95 ? "宜居带内侧" : value.relativeOrbit <= 1.67 ? "宜居带中" : "宜居带外侧";
    hint.textContent = number(value.relativeOrbit * scale()) + " AU · " + degrees(value.phase).toFixed(1) + "° · " + zone + " · Esc 取消";
  }

  function endDrag(value) {
    const planet = selectedPlanet();
    if (value) Object.assign(planet, value);
    hint.textContent = editHint;
    refresh(planet.id);
  }

  function key(event) {
    if (drag.active) {
      if (event.key === "Escape") drag.cancel();
      return true;
    }
    if (draft || event.target.matches("input,select,textarea") || !(event.ctrlKey || event.metaKey)) return false;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return false;
    event.preventDefault();
    app.doc[key === "y" || event.shiftKey ? "redo" : "undo"]();
    return true;
  }

  function changed(event) {
    updateHistory();
    if (!draft && event?.action && event.type !== "metadata") view.reload(view.id, selectedId());
  }

  $("systemUndo").onclick = () => app.doc.undo();
  $("systemRedo").onclick = () => app.doc.redo();
  updateHistory();
  const editor = {
    get draft() { return draft; },
    get profile() { return view.profile; },
    get pending() { return pending(); },
    get dragging() { return drag.active; },
    choose, sync, guard, changed, key, previewDrag, endDrag, reload: view.reload,
  };
  const drag = installOrbitDrag($("orbits"), editor, signal);
  return editor;
}
