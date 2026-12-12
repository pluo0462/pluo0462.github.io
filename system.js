Atlas.views.system = Atlas.views.planet = Atlas.views.belt = function mount(app, signal) {
  const $ = id => document.getElementById(id);
  const chart = $("orbits");
  const archive = !chart;
  const { params } = app;
  const galaxy = app.doc.galaxy;
  let profile, bodies, selected, editor, currentId;
  const labels = ["概况", "环境", "资源", "宜居度", "特殊地貌"];

  function element(tag, text, parent) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function bodyParams(body) {
    return { planet: body?.kind === "planet" ? body.id : null, belt: body?.kind === "belt" ? body.id : null };
  }

  function link(page, body) {
    return app.href(page === "planet" && body?.kind === "belt" ? "belt" : page, bodyParams(body));
  }

  function showSystem(node, requested) {
    currentId = node.id;
    app.update({ star: node.id });
    render(node.system, requested);
  }

  function render(system, requested) {
    profile = AtlasProfile.generateSystemProfile(system);
    bodies = profile.bodies;
    const index = Math.max(0, bodies.findIndex(body => body.kind === requested?.kind && body.id === requested?.id));
    if (archive && !index) {
      app.show("system", app.parse(link("system")).params);
      return;
    }
    if (chart) {
      $("systemSelect").value = system.id;
      $("systemName").textContent = profile.name + "恒星系";
      const counts = profile.planets.length + " 颗行星 · " + profile.asteroidBelts.length + " 条小行星带";
      $("summary").textContent = profile.star.spectralType + " 型" + profile.star.label + " · " +
        counts + " · " + candidates() + " 颗宜居候选";
      $("planetCount").textContent = counts;
      drawSystem();
    }
    selectBody(index);
  }

  function candidates() {
    return profile.planets.filter(p => p.habitability?.value >= 75).length;
  }

  function drawSystem() {
    $("cards").replaceChildren();
    const points = drawSystemOrbits(chart, profile, bodies);
    bodies.forEach((body, i) => {
      const { marker, orbit, caption } = points[i];
      const card = element("button", "", $("cards"));
      card.dataset.index = i;
      drawBodyThumbnail(card, body, i);
      element("b", caption, card);
      element("span", body.label, card);
      for (const control of [card, marker]) {
        control.onclick = () => editor.choose(i);
        if (orbit) {
          control.onmouseenter = () => orbit.classList.add("hover");
          control.onmouseleave = () => orbit.classList.remove("hover");
        }
      }
      marker.onkeydown = event => {
        if (["Enter", " "].includes(event.key)) {
          event.preventDefault();
          editor.choose(i);
        }
      };
    });
  }

  function selectBody(index) {
    selected = index;
    const body = bodies[index];
    const planet = index ? body : null;
    const belt = body.kind === "belt";
    document.title = (planet ? planet.name : profile.name + "恒星系") + " · 星域航图";
    if (archive) {
      $("systemName").textContent = planet.name;
      $("archiveTitle").textContent = belt ? "ASTEROID BELT ARCHIVE" : "PLANETARY ARCHIVE";
      $("summary").textContent = profile.name + "恒星系 · " + (belt ? body.gap : "第 " + planet.orbitOrder + " 轨道");
      $("returnLink").href = link("system", planet);
      $("returnLink").textContent = "← 返回" + profile.name + "恒星系";
      for (const [id, next] of [["prev", bodies[index - 1]], ["next", bodies[index + 1]]]) {
        if (next?.id != null) $(id).href = link("planet", next);
        else $(id).setAttribute("aria-disabled", "true");
      }
    } else {
      if (!editor.draft) app.update(bodyParams(body));
      document.querySelectorAll("[data-index]").forEach(node => {
        const current = Number(node.dataset.index) === index;
        node.classList.toggle("selected", current);
        if (node.tagName !== "ellipse") node.setAttribute("aria-pressed", current);
      });
      const card = $("cards").children[index];
      const marker = chart.querySelector(".body.selected");
      if (marker && marker !== document.activeElement && marker.nextSibling) marker.parentNode.append(marker);
      $("cards").scrollLeft = card.offsetLeft - ($("cards").clientWidth - card.offsetWidth) / 2;
      $("details").hidden = !planet || Boolean(editor.draft);
      $("details").href = link("planet", planet);
    }
    drawBodyPortrait($("portrait"), body, Boolean(planet));
    $("category").textContent = belt ? "ASTEROID BELT  /  " + body.letter
      : planet ? "PLANET  /  " + String(body.orbitOrder).padStart(2, "0") : "PRIMARY STAR";
    $("bodyName").textContent = planet ? body.name : profile.name;
    $("kind").textContent = planet ? body.label : body.spectralType + " 型" + body.label;
    $("description").textContent = archive ? body.description : "";
    $("rating").replaceChildren();
    $("tabs").replaceChildren();
    if (planet) {
      const h = body.habitability;
      if (h) {
        $("rating").dataset.level = h.level;
        meter($("rating"), "宜居度 · " + h.label, h.value, "%");
      } else if (!belt) $("rating").textContent = "宜居度 · 不适用";
      const tabs = belt ? ["概况", "分布", "资源"] : labels.slice(0, archive ? 5 : 3);
      tabs.forEach((name, i) => {
        element("button", name, $("tabs")).onclick = () => showFacts(body, i);
      });
    }
    showFacts(body, belt && editor?.draft ? 2 : 0);
    editor?.sync();
  }

  function meter(parent, title, value, suffix = "") {
    const row = element("div", "", parent);
    row.className = "meter";
    element("span", title, row);
    const bar = element("progress", "", row);
    bar.max = 100;
    bar.value = value;
    bar.setAttribute("aria-label", title);
    element("b", value + suffix, row);
  }

  function showFacts(body, tab) {
    Array.from($("tabs").children).forEach((button, i) => button.setAttribute("aria-pressed", i === tab));
    const facts = $("facts");
    facts.replaceChildren();
    function rows(values) {
      const list = element("dl", "", facts);
      for (const [key, value] of Object.entries(values)) {
        element("dt", key, list);
        element("dd", value, list);
      }
    }
    if (!selected) {
      const giants = profile.planets.filter(p => p.giant).length;
      rows({
        "质量": body.mass.toFixed(2) + " M☉", "半径": body.radius.toFixed(2) + " R☉",
        "表面温度": body.temperature + " K", "光度": Number(body.luminosity.toPrecision(3)) + " L☉",
        "年龄": body.age.toFixed(1) + " 亿年", "恒星活动": body.activity,
        "宜居带": body.zone.map(n => n.toFixed(3)).join(" – ") + " AU",
        "固态行星 / 巨行星": (profile.planets.length - giants) + " / " + giants,
        "小行星带": profile.asteroidBelts.length + " 条",
        "宜居候选": candidates() + " 颗",
      });
      return;
    }
    if (body.kind === "belt") {
      const { inner, outer, distance, periods } = body.orbit;
      const au = value => Number(value.toPrecision(6)) + " AU";
      if (tab === 0) rows({
        "组成": beltTypes[body.composition], "内边界": au(inner), "外边界": au(outer),
        "带宽": au(outer - inner), "中心距离": au(distance),
        "公转周期": periods.map(n => Number(n.toPrecision(5))).join(" – ") + " 天",
      });
      if (tab === 1) rows({
        "分布密度": body.density + "%", "所在间隙": body.gap, "位置": body.zone, "组成说明": body.description,
      });
      if (tab === 2) {
        const entries = Object.entries(body.resources);
        element("p", "主要资源 · " + entries.reduce((a, b) => a[1] >= b[1] ? a : b)[0], facts);
        for (const [key, amount] of entries) meter(facts, key, amount);
      }
      return;
    }
    const { physical: p, orbit, environment: env, habitability } = body;
    if (tab === 0) rows({
      "半径": Math.round(p.radius * 6371).toLocaleString("zh-CN") + " km",
      "质量": Number(p.mass.toPrecision(3)) + " M⊕", "密度": p.density.toFixed(2) + " g/cm³",
      [body.giant ? "参考重力" : "表面重力"]: p.gravity.toFixed(2) + " G",
      [body.giant ? "大气层温度" : "平均温度"]: env.temperature + " ℃",
      "轨道距离": orbit.distance.toFixed(3) + " AU", "公转周期": orbit.period.toFixed(2) + " 天",
    });
    if (tab === 1) rows({
      "大气": env.atmosphere, [body.giant ? "大气层温度" : "平均温度"]: env.temperature + " ℃",
      "辐射指数": env.radiation + " / 100",
      ...(!body.giant && { "气压": env.pressure.toFixed(2) + " atm", "液态水覆盖率": env.water + "%", "地质活动": env.geology }),
    });
    if (tab === 2 || (tab === 3 && habitability)) {
      const data = tab === 2 ? body.resources : habitability.scores;
      for (const [name, value] of Object.entries(data)) meter(facts, name, value);
      if (tab === 3 && !env.water) element("p", "缺少地表液态水，综合评分最高为 39 分。", facts);
    } else if (tab === 3) element("p", "巨行星没有可供评估的固体表面。", facts);
    if (tab === 4) {
      if (!body.features.length) element("p", "尚未发现特殊地貌。", facts);
      for (const feature of body.features) {
        element("h3", feature, facts);
        element("p", AtlasProfile.featureNotes[feature], facts);
      }
    }
  }

  if (chart) {
    const select = $("systemSelect");
    editor = createSystemEditor(app, signal, {
      get id() { return currentId; },
      get profile() { return profile; },
      get selected() { return selected; },
      selectBody, render, showFacts,
      updateBelt(body) {
        const { project } = orbitProjection(profile);
        const marker = chart.querySelector(".belt.selected");
        drawBeltMarker(marker, body, project(body.orbit.inner), project(body.orbit.outer));
        const icon = $("cards").children[selected].querySelector("svg");
        icon.replaceChildren();
        drawBeltPortrait(icon, body, false);
        drawBodyPortrait($("portrait"), body, true);
        showFacts(body, 2);
      },
      reload(id, planet) {
        const next = app.doc.galaxy;
        const node = next.byId.get(id) ?? next.stars[0];
        select.replaceChildren(...next.stars.map(s => new Option(s.system.name, s.id)));
        $("explorer").hidden = !node;
        select.disabled = $("editSystem").disabled = !node;
        if (node) showSystem(node, node.id === id ? planet : null);
        else {
          currentId = profile = null;
          app.update({ star: null, planet: null, belt: null });
          $("systemName").textContent = "当前星域没有恒星系";
          $("summary").textContent = "";
        }
      },
    });
    select.onchange = () => {
      const id = Number(select.value);
      select.value = currentId;
      app.guard(() => showSystem(app.doc.galaxy.byId.get(id)));
    };
    for (const id of ["tracks", "zone", "names", "belts"])
      $(id).onchange = () => chart.classList.toggle("hide-" + id, !$(id).checked);
    chart.onclick = e => { if (!editor.draft && !e.target.closest(".body")) selectBody(0); };
  }

  document.addEventListener("keydown", event => {
    if (document.querySelector("dialog[open]") || editor?.key(event)) return;
    if (!profile || event.altKey || event.ctrlKey || event.metaKey || event.target.matches("select,input")) return;
    if (event.key === "Escape") {
      if (archive) app.go(link("system"));
      else {
        if (!editor.choose(0)) return;
        chart.querySelector(".body.selected").focus();
      }
    }
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const next = selected + (event.key === "ArrowRight" ? 1 : -1);
    if (!bodies[next]) return;
    if (archive) {
      if (next) app.go(link("planet", bodies[next]));
    } else {
      if (!editor.choose(next)) return;
      if (event.target.closest("#cards")) $("cards").children[next].focus();
      else if (event.target.closest(".body")) chart.querySelector(".body.selected").focus();
    }
  }, { signal });

  const requested = params.has("star") && galaxy.byId.get(Number(params.get("star")));
  const kind = archive ? app.view : params.has("belt") ? "belt" : "planet";
  const planet = requested && params.has(kind) ? { kind, id: Number(params.get(kind)) } : null;
  if (chart) {
    editor.reload(requested?.id, planet);
    return editor;
  }
  if (galaxy.stars.length) showSystem(requested ?? galaxy.stars[0], planet);
  else {
    $("systemName").textContent = "当前星域没有恒星系";
    $("explorer").hidden = true;
    if (archive) $("returnLink").href = link("system");
  }
};
