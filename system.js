Atlas.views.system = Atlas.views.planet = function mount(app, signal) {
  const $ = id => document.getElementById(id);
  const chart = $("orbits");
  const archive = !chart;
  const { params } = app;
  const galaxy = app.doc.galaxy;
  let profile, bodies, selected;
  const labels = ["概况", "环境", "资源", "宜居度", "特殊地貌"];

  function element(tag, text, parent) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }

  function link(page, planet) {
    return app.href(page, { planet: planet?.id });
  }

  function showSystem(node, requested) {
    app.update({ star: node.id });
    profile = AtlasProfile.generateSystemProfile(node.system);
    bodies = [profile.star, ...profile.planets];
    const index = Math.max(0, bodies.findIndex(body => body.id === requested));
    if (archive && !index) {
      app.show("system", app.parse(link("system")).params);
      return;
    }
    if (chart) {
      $("systemSelect").value = node.id;
      $("systemName").textContent = profile.name + "恒星系";
      $("summary").textContent = profile.star.spectralType + " 型" + profile.star.label + " · " +
        profile.planets.length + " 颗行星 · " + candidates() + " 颗宜居候选";
      $("planetCount").textContent = profile.planets.length + " 颗行星";
      drawSystem();
    }
    selectBody(index);
  }

  function candidates() {
    return profile.planets.filter(p => p.habitability?.value >= 75).length;
  }

  function drawSystem() {
    chart.replaceChildren();
    $("cards").replaceChildren();
    const { planets, star } = profile;
    const first = planets[0]?.orbit.distance ?? 1;
    const last = planets.length > 1 ? planets.at(-1).orbit.distance : first * 2;
    const project = distance => Math.max(0, Math.min(345, 82 + 212 * Math.log(distance / first) / Math.log(last / first)));
    const zone = addSvg(chart, "g", { class: "zone", transform: "scale(1 .64)" });
    const [inner, outer] = star.zone.map(project);
    addSvg(zone, "circle", { r: (inner + outer) / 2, fill: "none", stroke: "#4ae4ab", opacity: 0.115, "stroke-width": outer - inner });
    for (const r of [inner, outer].filter(r => r < 345)) addSvg(zone, "circle", {
      r, fill: "none", stroke: "#69edb4", opacity: 0.4, "stroke-dasharray": "3 6",
    });
    const tracks = addSvg(chart, "g", { class: "tracks" });
    const points = addSvg(chart, "g");
    bodies.forEach((body, i) => {
      const r = i ? project(body.orbit.distance) : 0;
      const x = i ? r * Math.cos(body.phase) : 0;
      const y = i ? r * 0.64 * Math.sin(body.phase) : 0;
      const name = i ? body.name : profile.name;
      const radius = i ? 5 + body.sizeClass + (body.giant ? 3 : 0) : 15 + 5 * star.radius;
      const orbit = i && addSvg(tracks, "ellipse", { rx: r, ry: r * 0.64, "data-index": i });
      const marker = addSvg(points, "g", { transform: "translate(" + x + " " + y + ")", class: "body",
        role: "button", tabindex: 0, "aria-label": name + " " + body.label, "data-index": i });
      addSvg(marker, "title").textContent = name + " · " + body.label;
      addSvg(marker, "circle", { r: Math.max(20, radius + 8), fill: "transparent" });
      renderBody(marker, body, radius, "orbit" + i);
      addSvg(marker, "circle", { class: "selection", r: radius + 6 });
      const label = addSvg(marker, "text", { y: y < 0 ? -radius - 12 : radius + 22, "text-anchor": "middle" });
      label.textContent = i ? body.name.slice(profile.name.length + 1) : "恒星";
      const card = element("button", "", $("cards"));
      card.dataset.index = i;
      const icon = addSvg(card, "svg", { viewBox: "-175 -135 350 270", "aria-hidden": "true" });
      renderBody(icon, body, i ? 95 : 66, "mini" + i, true);
      element("b", label.textContent, card);
      element("span", body.label, card);
      for (const control of [card, marker]) {
        control.onclick = () => selectBody(i);
        if (orbit) {
          control.onmouseenter = () => orbit.classList.add("hover");
          control.onmouseleave = () => orbit.classList.remove("hover");
        }
      }
      marker.onkeydown = event => {
        if (["Enter", " "].includes(event.key)) {
          event.preventDefault();
          selectBody(i);
        }
      };
    });
  }

  function selectBody(index) {
    selected = index;
    const body = bodies[index];
    const planet = index ? body : null;
    document.title = (planet ? planet.name : profile.name + "恒星系") + " · 星域航图";
    if (archive) {
      $("systemName").textContent = planet.name;
      $("summary").textContent = profile.name + "恒星系 · 第 " + planet.orbitOrder + " 轨道";
      $("returnLink").href = link("system", planet);
      $("returnLink").textContent = "← 返回" + profile.name + "恒星系";
      for (const [id, next] of [["prev", bodies[index - 1]], ["next", bodies[index + 1]]]) {
        if (next?.id != null) $(id).href = link("planet", next);
        else $(id).setAttribute("aria-disabled", "true");
      }
    } else {
      app.update({ planet: planet?.id });
      document.querySelectorAll("[data-index]").forEach(node => {
        const current = Number(node.dataset.index) === index;
        node.classList.toggle("selected", current);
        if (node.tagName !== "ellipse") node.setAttribute("aria-pressed", current);
      });
      const card = $("cards").children[index];
      $("cards").scrollLeft = card.offsetLeft - ($("cards").clientWidth - card.offsetWidth) / 2;
      $("details").hidden = !planet;
      $("details").href = link("planet", planet);
    }
    $("portrait").replaceChildren();
    renderBody($("portrait"), body, planet ? 98 : 73, "hero", true);
    $("category").textContent = planet ? "PLANET  /  " + String(index).padStart(2, "0") : "PRIMARY STAR";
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
      } else $("rating").textContent = "宜居度 · 不适用";
      labels.slice(0, archive ? 5 : 3).forEach((name, i) => {
        element("button", name, $("tabs")).onclick = () => showFacts(body, i);
      });
    }
    showFacts(body, 0);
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
        "宜居候选": candidates() + " 颗",
      });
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
    for (const { system } of galaxy.stars) select.add(new Option(system.name, system.id));
    select.onchange = () => showSystem(galaxy.byId.get(Number(select.value)));
    for (const id of ["tracks", "zone", "names"])
      $(id).onchange = () => chart.classList.toggle("hide-" + id, !$(id).checked);
    chart.onclick = e => { if (!e.target.closest(".body")) selectBody(0); };
  }

  document.addEventListener("keydown", event => {
    if (!profile || document.querySelector("dialog[open]") || event.altKey || event.ctrlKey || event.metaKey || event.target.matches("select,input")) return;
    if (event.key === "Escape") {
      if (archive) app.go(link("system"));
      else {
        selectBody(0);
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
      selectBody(next);
      if (event.target.closest("#cards")) $("cards").children[next].focus();
      else if (event.target.closest(".body")) chart.querySelector(".body.selected").focus();
    }
  }, { signal });

  const requested = galaxy.byId.get(Number(params.get("star")));
  if (galaxy.stars.length) showSystem(requested ?? galaxy.stars[0], requested && params.has("planet") ? Number(params.get("planet")) : null);
  else {
    $("systemName").textContent = "当前星域没有恒星系";
    $("explorer").hidden = true;
    if (chart) $("systemSelect").disabled = true;
    if (archive) $("returnLink").href = link("system");
  }
};
