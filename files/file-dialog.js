// 所有用户输入都以纯文本显示。关闭或按 Esc 等同取消。
function fileDialog(app, title, { fields = [], rows = [], content, message, choices, validate } = {}) {
  const dialog = document.getElementById("fileDialog");
  if (dialog.open || dialog.onclose) return Promise.resolve(null);
  const make = (parent, tag, value) => {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    parent.append(node);
    return node;
  };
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
  if (rows.length) {
    const list = make(form, "dl");
    for (const [label, text] of rows) {
      make(list, "dt", label);
      make(list, "dd", text);
    }
  }
  content?.(form, make);
  if (message) make(form, "p", message);
  const error = make(form, "div");
  error.setAttribute("role", "alert");
  const actions = make(form, "div");
  actions.className = "file-actions";
  const cancel = make(actions, "button", "取消");
  cancel.type = "button";
  cancel.onclick = () => dialog.close();
  for (const [value, label, style] of choices) {
    const button = make(actions, "button", label);
    button.value = value;
    button.className = style ?? "primary";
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
