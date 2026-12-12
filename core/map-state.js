const Atlas = {
  views: Object.create(null),
  templates: new Map(),
  params: new URLSearchParams(),
  current: null,
  view: null,
  fileDraft: false,
  busy: false,

  get pending() {
    return this.fileDraft || Boolean(this.current?.pending);
  },

  status() {
    const name = document.getElementById("mapName");
    name.textContent = name.title = this.doc.metadata.name;
    document.getElementById("docStatus").textContent =
      this.pending ? "● 待应用" : this.doc.dirty ? "● 未保存" : this.doc.locallySaved ? "✓ 本机已保存" : "";
  },

  message(text) {
    const box = document.getElementById("message");
    box.textContent = text;
    box.hidden = false;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { box.hidden = true; }, 4800);
  },

  guard(action, exporting = false) {
    const dialog = document.getElementById("fileDialog");
    // close 事件异步触发，等上一份表单清理完毕再打开下一份。
    if (this.busy || dialog.open || dialog.onclose) return;
    if (this.current?.guard) this.current.guard(action, exporting);
    else action();
  },

  activate(doc, view, params = new URLSearchParams(), initialQuery) {
    this.unsubscribe?.();
    this.doc = doc;
    const { type, seed, baseCount } = doc.generator;
    this.initialQuery = initialQuery ?? (type === "seeded" ? "?" + new URLSearchParams({ seed, count: baseCount }) : "");
    this.epoch = (this.epoch ?? 0) + 1;
    let reminded = false;
    this.unsubscribe = doc.subscribe(event => {
      this.status();
      if (!reminded && doc.dirty) {
        this.message("当前地图仅保存在内存中，可在文件菜单保存本机副本或用 Ctrl+S 导出。");
        reminded = true;
      }
      this.current?.changed?.(event);
    });
    this.show(view, params);
  },
};
