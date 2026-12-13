const Atlas = {
  views: Object.create(null),
  templates: new Map(),
  params: new URLSearchParams(),
  current: null,
  view: null,
  fileDraft: false,
  busy: false,
  saving: false,

  get pending() {
    return this.fileDraft || Boolean(this.current?.pending);
  },

  status() {
    const name = document.getElementById("mapName");
    name.textContent = name.title = this.doc.metadata.name;
    const status = document.getElementById("docStatus");
    const target = document.getElementById("saveTarget");
    const copy = this.doc.activeLocal;
    target.textContent = copy ? "保存到 " + copy.name : "保存本机副本";
    target.title = status.title = copy ? "保存目标：" + copy.name : "尚未关联本机副本";
    const [state, label] = this.pending ? ["pending", "● 待应用"] :
      this.saving ? ["saving", "◌ 保存中…"] : this.doc.dirty ? ["dirty", "● 未保存"] :
      this.doc.locallySaved ? ["saved", "✓ 本机已保存"] :
      this.doc.exportConfirmed ? ["saved", "✓ 已导出"] : ["", ""];
    status.dataset.state = state;
    status.textContent = label;
  },

  message(text) {
    const box = document.getElementById("message");
    box.textContent = text;
    box.hidden = false;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { box.hidden = true; }, 4800);
  },

  guard(action, operation = "") {
    const dialog = document.getElementById("fileDialog");
    // close 事件异步触发，等上一份表单清理完毕再打开下一份。
    if (this.busy || dialog.open || dialog.onclose) return;
    if (this.current?.guard) this.current.guard(action, operation);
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
        this.message("修改仅保存在内存中。按 Ctrl+S 保存本机副本，或按 Ctrl+Shift+E 导出 JSON。");
        reminded = true;
      }
      this.current?.changed?.(event);
    });
    this.show(view, params);
  },
};
