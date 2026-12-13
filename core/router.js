Object.assign(Atlas, {
  async loadTemplates() {
    this.templates.set("overview", document.getElementById("overviewTemplate").content);
    const paths = { planner: "planner.html", system: "system.html?v=3", planet: "planet.html?v=3", editor: "editor/index.html?v=6" };
    await Promise.all(Object.entries(paths).map(async ([name, path]) => {
      const response = await fetch(path);
      if (!response.ok) throw new Error("无法加载 " + path);
      const html = new DOMParser().parseFromString(await response.text(), "text/html");
      this.templates.set(name, html.getElementById("view").content);
    }));
    this.templates.set("belt", this.templates.get("planet"));
  },

  href(view, values = {}) {
    const params = new URLSearchParams(this.params);
    if (values.star != null && String(values.star) !== params.get("star")) {
      params.delete("planet");
      params.delete("belt");
    }
    for (const [key, value] of Object.entries(values)) {
      if (value == null) params.delete(key);
      else params.set(key, value);
    }
    return "#" + view + (params.size ? "?" + params : "");
  },

  parse(hash) {
    const [name, search] = hash.slice(1).split("?");
    return { view: this.templates.has(name) ? name : "overview", params: new URLSearchParams(search) };
  },

  update(values) {
    this.params = this.parse(this.href(this.view, values)).params;
    this.url = location.pathname + this.initialQuery + this.href(this.view);
    history.replaceState({ index: this.index, epoch: this.epoch }, "", this.url);
    for (const link of document.querySelectorAll(".view-tabs a")) {
      link.href = this.href(link.dataset.view);
      if (link.dataset.view === (["planet", "belt"].includes(this.view) ? "system" : this.view)) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  },

  show(view, params) {
    this.current?.unmount?.();
    this.controller?.abort();
    this.controller = new AbortController();
    this.view = view;
    this.params = params;
    this.current = null;
    for (const key of ["star", "start", "end", "origin"]) {
      if (params.has(key) && !this.doc.galaxy.byId.has(Number(params.get(key)))) params.delete(key);
    }
    document.getElementById("systemStyles").media = ["system", "planet", "belt"].includes(view) ? "all" : "not all";
    document.getElementById("editorStyles").media = view === "editor" ? "all" : "not all";
    document.getElementById("outlet").replaceChildren(this.templates.get(view).cloneNode(true));
    this.update();
    document.title = document.querySelector(".view-tabs [aria-current]").textContent + " · 星域航图";
    const signal = this.controller.signal;
    const mounted = this.views[view](this, signal);
    if (!signal.aborted) this.current = mounted;
    this.status();
  },

  go(hash) {
    const { view, params } = this.parse(hash);
    if (this.href(this.view) === hash) return;
    this.index++;
    history.pushState({ index: this.index, epoch: this.epoch }, "", hash);
    this.show(view, params);
  },

  startRouter() {
    this.index = 0;
    document.addEventListener("click", event => {
      const link = event.target.closest("a");
      const hash = link?.getAttribute("href");
      if (!hash?.startsWith("#") || event.defaultPrevented || event.button ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      this.guard(() => this.go(hash));
    });

    // 有草稿时先退回当前历史项，用户确认后再执行原来的前进或后退。
    let restoring = false, approved = false;
    window.addEventListener("popstate", event => {
      if (restoring) {
        const delta = restoring;
        restoring = false;
        this.guard(() => {
          approved = true;
          history.go(delta);
        });
        return;
      }
      const index = event.state?.index ?? this.index + 1;
      if (!approved && (this.pending || this.busy || document.querySelector("dialog[open]") ||
          this.current?.dragging)) {
        restoring = index - this.index;
        if (restoring) history.go(-restoring);
        else history.replaceState({ index: this.index, epoch: this.epoch }, "", this.url);
        return;
      }
      approved = false;
      this.index = index;
      const { view, params } = this.parse(location.hash);
      this.show(view, event.state?.epoch && event.state.epoch !== this.epoch ? new URLSearchParams() : params);
    });
  },
});
