const MapSelection = {
  star(id) {
    return { type: "star", id };
  },

  route(a, b) {
    return { type: "route", a: Math.min(a, b), b: Math.max(a, b) };
  },

  ids(selection) {
    if (selection?.type === "stars") return selection.ids;
    if (selection?.type === "star") return [selection.id];
    return [];
  },

  normalize(galaxy, values) {
    const ids = [...new Set(values)]
      .filter(id => galaxy.byId.has(id))
      .sort((a, b) => a - b);
    if (!ids.length) return null;
    if (ids.length === 1) return MapSelection.star(ids[0]);
    return { type: "stars", ids };
  },
};
