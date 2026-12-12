const AtlasEditor = {
  el: id => document.getElementById(id),
  star: id => ({ type: "star", id }),
  route: (a, b) => ({ type: "route", a: Math.min(a, b), b: Math.max(a, b) }),
  distance: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
  createState() {
    return {
      tool: "select", selection: null, interaction: null, draft: null,
      panelTab: "properties", layers: new Set(), preview: null, measurement: null,
      focusedComponent: null, matches: new Set(),
      space: false, extend: false,
      inspectorOpen: matchMedia("(min-width: 900px)").matches,
    };
  },
};
