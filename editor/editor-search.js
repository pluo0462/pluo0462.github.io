AtlasEditor.installSearch = function (editor) {
  const { el } = AtlasEditor;
  const { star } = MapSelection;
  const input = el("lookup"), list = el("matches");
  let timer, index = -1, results = [];
  function clear() {
    clearTimeout(timer);
    input.value = "";
    list.hidden = true;
    list.replaceChildren();
    results = [];
    index = -1;
    if (editor.state.matches.size) editor.overlay.search(new Set());
  }
  function choose(id) {
    clear();
    input.blur();
    editor.inspector.guard(() => {
      if (editor.state.tool === "auto") editor.network.origin(id);
      else editor.select(star(id));
      editor.viewport.focus([editor.galaxy.byId.get(id).position]);
    });
  }
  function update() {
    const query = input.value.trim().toLowerCase();
    if (!query) return clear();
    const id = /^#\d+$/.test(query) ? Number(query.slice(1)) : null;
    const hits = [];
    for (const node of editor.galaxy.stars) {
      const name = node.system.name.toLowerCase();
      if (id === null ? name.includes(query) : node.id === id)
        hits.push({ node, rank: name === query ? 0 : name.startsWith(query) ? 1 : 2 });
    }
    hits.sort((a, b) => a.rank - b.rank || a.node.id - b.node.id);
    editor.overlay.search(new Set(hits.map(item => item.node.id)));
    results = hits.slice(0, 50).map(item => item.node);
    list.replaceChildren();
    list.hidden = false;
    index = -1;
    for (const item of results) {
      const button = document.createElement("button");
      button.textContent = item.system.name + "  #" + item.id + " · " + editor.galaxy.neighbors[item.id].length + " 条航线";
      button.onclick = () => choose(item.id);
      list.append(button);
    }
    const note = document.createElement("small");
    note.textContent = hits.length + " 个匹配" + (hits.length > 50 ? " · 显示前 50 个" : "");
    list.append(note);
  }
  input.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(update, 100);
  };
  input.onkeydown = event => {
    if (event.isComposing || !["ArrowUp", "ArrowDown", "Escape", "Enter"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      clear();
      input.blur();
      return;
    }
    if (timer) {
      clearTimeout(timer);
      timer = null;
      update();
    }
    if (!results.length) return;
    if (event.key === "Enter") return choose(results[Math.max(0, index)].id);
    list.children[index]?.classList.remove("current");
    index = event.key === "ArrowDown" ? (index + 1) % results.length :
      index <= 0 ? results.length - 1 : index - 1;
    list.children[index].classList.add("current");
    list.children[index].scrollIntoView({ block: "nearest" });
  };
  document.addEventListener("pointerdown", e => {
    if (!e.target.closest(".lookup") && (input.value || !list.hidden)) clear();
  }, { signal: editor.signal });
  editor.signal.addEventListener("abort", () => clearTimeout(timer));
  return { clear };
};
