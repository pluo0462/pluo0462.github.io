// 所有用户输入都以纯文本显示。关闭或按 Esc 等同取消。
function fileDialog(app, title, { cancelLabel = "取消", fields = [], rows = [], content, message, choices, validate } = {}) {
  const { el, element: make, button, submit, stats } = AtlasUI;
  const dialog = el("fileDialog");
  if (dialog.open || dialog.onclose) return Promise.resolve(null);
  dialog.replaceChildren();
  make(dialog, "h2", title).id = "fileTitle";
  const form = make(dialog, "form");
  for (const [key, label, value, type = "text"] of fields) {
    const group = make(form, "label", label);
    const input = make(group, type === "textarea" ? "textarea" : "input");
    input.name = key;
    if (type !== "textarea") {
      input.type = type;
      input.required = true;
    }
    if (type === "number") {
      input.min = "0";
      input.step = "any";
    }
    input.value = value;
  }
  if (rows.length) stats(form, rows);
  content?.(form, make);
  if (message) make(form, "p", message);
  const error = make(form, "div");
  error.setAttribute("role", "alert");
  const actions = make(form, "div", undefined, "file-actions");
  button(actions, cancelLabel, () => dialog.close());
  for (const [value, label, style] of choices) {
    submit(actions, label, style ?? "primary").value = value;
  }
  form.oninput = () => {
    app.fileDraft = fields.some(([key, , value]) => form.elements.namedItem(key).value !== String(value));
    app.status();
  };
  return new Promise(resolve => {
    let result = null;
    form.onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const problem = validate?.(values);
      if (problem) {
        error.textContent = problem;
        return;
      }
      result = { action: event.submitter?.value, values };
      dialog.close();
    };
    dialog.onclose = () => {
      dialog.onclose = null;
      app.fileDraft = false;
      app.status();
      dialog.replaceChildren();
      resolve(result);
    };
    dialog.showModal();
  });
}
