function createSystemEditor(app, signal, view) {
  const { el: $ } = AtlasUI;
  const hint = $("orbitHint");
  const browseHint = hint.textContent;
  const editHint = "拖动行星调整轨道 · Shift 锁定距离 · Alt 锁定角度";
  const original = () => app.doc.galaxy.byId.get(view.id).system;
  const selectedBody = () => view.profile?.bodies[view.selected];
  const selectedPlanet = () => selectedBody()?.kind === "planet" && draft.planets.find(p => p.id === selectedBody().id);
  const selectedBelt = () => selectedBody()?.kind === "belt" && draft.asteroidBelts.find(b => b.id === selectedBody().id);
  const scale = () => Math.sqrt(view.profile.star.luminosity);
  const number = value => Number(value.toPrecision(9));
  const degrees = phase => ((phase * 180 / Math.PI) % 360 + 360) % 360;
  let draft, initialBody, editingField, gaps, currentGap;
  const inputErrors = new Map();

  for (const [, code, label] of AtlasProfile.spectra)
    $("spectrum").add(new Option(code + " 型 · " + label, code));
  for (const type of planetTypes) $("planetType").add(new Option(AtlasProfile.typeLabel(type), type));
  for (const [key, name] of Object.entries(beltTypes)) $("composition").add(new Option(name, key));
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
    for (const id of ["editActions", "bodyEditor", "addPlanet", "addBelt"]) $(id).hidden = !active;
    hint.textContent = active ? editHint : browseHint;
    inputErrors.clear();
    $("systemError").textContent = "";
    $("conflictHint").hidden = true;
    app.status();
  }

  function pending() {
    return Boolean(draft && (inputErrors.size || JSON.stringify(original()) !== JSON.stringify(draft)));
  }

  function showConflicts(value) {
    const { planets, asteroidBelts, bodies } = view.profile;
    const selected = selectedBody();
    const preview = value && { ...selected, ...value };
    const replace = body => preview && body === selected ? preview : body;
    const conflicts = orbitConflicts({ planets: planets.map(replace), asteroidBelts: asteroidBelts.map(replace) });
    const affected = new Set(conflicts.flatMap(c => [c.belt, c.other]));
    $("explorer").querySelectorAll("[data-index]").forEach(node => {
      node.classList.toggle("orbit-conflict", affected.has(replace(bodies[node.dataset.index])));
    });
    const conflict = conflicts.find(c => c.overlap) ?? conflicts[0];
    let warning = "";
    if (conflict) {
      const { belt, other, overlap } = conflict;
      const target = other.kind === "planet" ? "「" + other.name + "」的轨道" : "「" + other.name + "」";
      warning = "「" + belt.name + "」与" + target + (overlap ? "重叠" : "间距不足 5%") + "，请移开后再应用。";
    }
    $("conflictHint").hidden = !warning;
    if ($("conflictHint").textContent !== warning) $("conflictHint").textContent = warning;
    return warning;
  }

  function check(value) {
    const conflict = showConflicts(value);
    let error = inputErrors.values().next().value || conflict;
    if (!error && app.doc.galaxy.stars.some(s => s.id !== draft.id && s.system.name === draft.name))
      error = "恒星系名称已被使用";
    if (!error && !value) {
      try {
        validateSystemBodies(draft);
      } catch (problem) {
        error = problem.message;
      }
    }
    if ($("systemError").textContent !== error) $("systemError").textContent = error;
    $("applySystem").disabled = Boolean(error || value);
    app.status();
    return !error;
  }

  function field(id, value) {
    if ($(id) !== editingField && !inputErrors.has(id)) $(id).value = value;
  }

  function orbitFields(planet) {
    field("distanceAU", number(planet.relativeOrbit * scale()));
    field("angle", number(degrees(planet.phase)));
    const close = draft.planets.some(p => p.id !== selectedBody().id &&
      Math.abs(Math.log(p.relativeOrbit / planet.relativeOrbit)) < Math.log(1.1));
    $("orbitWarning").textContent = close ? "相邻轨道间距不足 10%，示意图可能重叠。" : "";
  }

  function forecast(body) {
    const period = Number(body.orbit.period.toPrecision(5));
    const rating = body.habitability ? body.habitability.value + "%" : "不适用";
    $("planetForecast").textContent = body.environment.temperature + " ℃ · 公转 " + period + " 天 · 宜居度 " + rating;
  }

  function beltFields(belt) {
    field("innerOrbit", number(belt.innerOrbit * scale()));
    field("outerOrbit", number(belt.outerOrbit * scale()));
    $("beltWidth").textContent = "带宽 " + number((belt.outerOrbit - belt.innerOrbit) * scale()) + " AU";
  }

  function showGaps(belt, planet) {
    $("gapField").hidden = !belt && (!planet || !draft.asteroidBelts.length);
    if (!belt && !planet) return;
    const body = selectedBody();
    gaps = orbitGaps(draft, body.kind, body.id);
    const select = $("orbitGap");
    select.replaceChildren();
    currentGap = gaps.find(g => belt ? fitsGap(g, belt.innerOrbit, belt.outerOrbit) : fitsGap(g, planet.relativeOrbit));
    if (!currentGap) {
      const option = new Option("轨道冲突，请调整位置", "-1");
      option.disabled = true;
      select.add(option);
    }
    gaps.forEach((gap, i) => {
      const range = belt && bandRange(gap, belt.outerOrbit - belt.innerOrbit);
      const blocked = belt ? range.max < range.min : !freePlanetOrbit(draft, gap, planet.id);
      const option = new Option(gap.label + (blocked && gap !== currentGap ? "（空间不足）" : ""), i);
      option.disabled = blocked && gap !== currentGap;
      select.add(option);
    });
    select.value = gaps.indexOf(currentGap);
  }

  function sync() {
    if (!draft) return;
    const planet = selectedPlanet();
    const belt = selectedBelt();
    $("starFields").hidden = Boolean(planet || belt);
    $("planetFields").hidden = !planet;
    $("beltFields").hidden = !belt;
    hint.textContent = belt ? "可跨间隙拖动 · 左右控制点调整边界 · 间距至少 5%" : editHint;
    showGaps(belt, planet);
    const limit = draft.asteroidBelts.length >= 8;
    $("addBelt").disabled = limit || !newBeltBounds(draft);
    $("addBelt").title = limit ? "小行星带已达 8 条" : $("addBelt").disabled ? "没有足够的轨道间隙" : "";
    $("addPlanet").disabled = draft.planets.length >= orbitLimits.count || !newPlanetOrbit(draft);
    $("addPlanet").title = draft.planets.length >= orbitLimits.count ? "行星已达 32 颗"
      : $("addPlanet").disabled ? "没有足够的轨道间隙" : "";
    $("orbitWarning").textContent = "";
    if (belt) {
      field("beltName", belt.name ?? "");
      $("beltName").placeholder = "小行星带 " + selectedBody().letter + "（自动）";
      field("composition", belt.composition);
      field("beltDensity", belt.density);
      $("densityValue").textContent = belt.density + "%";
      beltFields(belt);
    } else if (planet) {
      field("planetName", planet.name ?? "");
      $("planetName").placeholder = draft.name + " " + orbitNumber(planet.orbitOrder) + "（自动）";
      field("planetType", planet.type);
      field("planetSize", planet.sizeClass);
      orbitFields(planet);
      forecast(selectedBody());
    } else {
      field("starName", draft.name);
      field("spectrum", draft.primaryStar.spectralType ?? "");
    }
    check();
  }

  function refresh(body) {
    orderPlanets(draft.planets);
    draft.asteroidBelts.sort((a, b) => a.innerOrbit - b.innerOrbit);
    view.render(draft, body);
  }

  function choose(index) {
    if (draft && (inputErrors.size || drag.active)) return false;
    view.selectBody(index);
    return true;
  }

  $("bodyEditor").oninput = event => {
    const input = event.target;
    const planet = selectedPlanet();
    const belt = selectedBelt();
    const body = selectedBody();
    const value = input.value.trim();
    const n = input.valueAsNumber;
    let inputError = "";
    switch (input.id) {
      case "orbitGap": {
        const gap = gaps[Number(value)];
        if (gap === currentGap) return;
        if (inputErrors.size) {
          input.value = gaps.indexOf(currentGap);
          return;
        }
        if (belt) {
          const width = belt.outerOrbit - belt.innerOrbit;
          const range = bandRange(gap, width);
          belt.innerOrbit = clampOrbit(Math.sqrt(gap.min * gap.max) - width / 2, range.min, range.max);
          belt.outerOrbit = belt.innerOrbit + width;
        } else planet.relativeOrbit = freePlanetOrbit(draft, gap, planet.id);
        break;
      }
      case "beltName":
        if (value) belt.name = value;
        else delete belt.name;
        break;
      case "composition": belt.composition = value; break;
      case "beltDensity": {
        // 连续滑动时只更新选中的环带，避免重绘其他天体的纹理。
        belt.density = n;
        $("densityValue").textContent = n + "%";
        Object.assign(body, AtlasProfile.generateBeltProfile(belt, draft, view.profile.star, draft.asteroidBelts.indexOf(belt)));
        view.updateBelt(body);
        check();
        return;
      }
      case "innerOrbit":
      case "outerOrbit": {
        const inner = input.id === "innerOrbit" ? n / scale() : belt.innerOrbit;
        const outer = input.id === "outerOrbit" ? n / scale() : belt.outerOrbit;
        if (!Number.isFinite(n) || inner < orbitLimits.min || outer > orbitLimits.max || outer < inner * clearance)
          inputError = "边界应在 " + number(orbitLimits.min * scale()) + " 至 " + number(orbitLimits.max * scale()) +
            " AU 内，带宽至少为内半径的 5%";
        else belt[input.id] = n / scale();
        break;
      }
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
    refresh(body);
    editingField = null;
  };

  $("editSystem").onclick = () => {
    initialBody = selectedBody();
    draft = new StarSystem(structuredClone(original()));
    mode(true);
    view.selectBody(view.selected);
  };

  function discard() {
    drag.cancel();
    draft = null;
    mode(false);
    view.reload(view.id, initialBody);
  }

  function apply() {
    if (drag.active || !check()) return false;
    const body = selectedBody();
    try {
      app.doc.execute({ type: "updateSystem", id: view.id, system: draft }, MapSelection.star(view.id));
    } catch (error) {
      $("systemError").textContent = error.message;
      return false;
    }
    draft = null;
    mode(false);
    view.reload(view.id, body);
    return true;
  }

  $("cancelSystem").onclick = discard;
  $("applySystem").onclick = apply;
  $("addPlanet").onclick = () => {
    if (inputErrors.size || drag.active) return;
    try {
      refresh({ kind: "planet", id: draft.addPlanet(app.doc.nextPlanetId(draft)).id });
    } catch (error) {
      $("systemError").textContent = error.message;
    }
  };
  $("addBelt").onclick = () => {
    if (inputErrors.size || drag.active) return;
    try {
      const belt = draft.addBelt(app.doc.nextBeltId(draft));
      $("belts").checked = true;
      $("belts").onchange();
      refresh({ kind: "belt", id: belt.id });
    } catch (error) {
      $("systemError").textContent = error.message;
    }
  };
  $("removePlanet").onclick = $("removeBelt").onclick = async () => {
    if (drag.active) return;
    const body = selectedBody();
    const belt = body.kind === "belt";
    const title = belt ? "删除小行星带" : "删除行星";
    const answer = await fileDialog(app, title, {
      message: "从草稿中移除「" + body.name + "」？其他天体的轨道距离保持不变。",
      choices: [["remove", title, "danger"]],
    });
    if (!answer || signal.aborted) return;
    const list = belt ? draft.asteroidBelts : draft.planets;
    list.splice(list.findIndex(item => item.id === body.id), 1);
    const counter = belt ? "nextBeltId" : "nextPlanetId";
    if (list.every(p => p.id < original()[counter])) draft[counter] = original()[counter];
    inputErrors.clear();
    refresh(view.profile.bodies[view.selected + 1] ?? view.profile.bodies[view.selected - 1]);
  };

  async function guard(action, operation = "") {
    if (drag.active) return;
    if (!pending()) {
      if (draft && !operation) discard();
      return action();
    }
    const choices = [["discard", "放弃修改" + (operation && "后" + operation), "danger"]];
    if (check()) choices.push(["apply", operation ? "应用后" + operation : "应用修改"]);
    const answer = await fileDialog(app, "恒星系修改尚未应用", {
      message: $("systemError").textContent + "取消可继续编辑当前草稿。",
      choices,
    });
    if (!answer || signal.aborted) return;
    if (answer.action === "discard") discard();
    else if (!apply()) return;
    action();
  }

  function previewDrag(value) {
    check(value);
    if (selectedBelt()) {
      const belt = { ...selectedBelt(), ...value };
      beltFields(belt);
      const preview = AtlasProfile.generateBeltProfile(belt, draft, view.profile.star, draft.asteroidBelts.indexOf(selectedBelt()));
      view.showFacts(preview, 2);
      hint.textContent = number(preview.orbit.inner) + " – " + number(preview.orbit.outer) + " AU · Esc 取消";
      return;
    }
    orbitFields(value);
    forecast(AtlasProfile.generatePlanetProfile(selectedPlanet(), view.profile.star, draft.generationSeed, value.relativeOrbit));
    const zone = value.relativeOrbit < 0.95 ? "宜居带内侧" : value.relativeOrbit <= 1.67 ? "宜居带中" : "宜居带外侧";
    hint.textContent = number(value.relativeOrbit * scale()) + " AU · " + degrees(value.phase).toFixed(1) + "° · " + zone + " · Esc 取消";
  }

  function endDrag(value) {
    const body = selectedBody();
    if (value) Object.assign(selectedBelt() || selectedPlanet(), value);
    hint.textContent = editHint;
    refresh(body);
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
    if (!draft && event?.action && event.type !== "metadata") view.reload(view.id, selectedBody());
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
