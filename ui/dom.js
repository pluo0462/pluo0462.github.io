const AtlasUI = {
  el(id) {
    return document.getElementById(id);
  },

  element(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  },
};
