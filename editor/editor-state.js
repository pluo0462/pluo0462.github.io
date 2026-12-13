const AtlasEditor = {
  el: id => document.getElementById(id),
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
