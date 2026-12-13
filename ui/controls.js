Object.assign(AtlasUI, {
  button(parent, text, action, className) {
    const node = AtlasUI.element(parent, "button", text, className);
    node.type = "button";
    node.onclick = action;
    return node;
  },

  submit(parent, text, className) {
    const node = AtlasUI.element(parent, "button", text, className);
    node.type = "submit";
    return node;
  },

  stats(parent, rows) {
    const list = AtlasUI.element(parent, "dl");
    for (const [key, value] of rows) {
      AtlasUI.element(list, "dt", key);
      AtlasUI.element(list, "dd", value);
    }
    return list;
  },
});
