// 只传输拓扑和坐标，大范围计算可直接终止，不阻塞平移与缩放。
importScripts("../galaxy.js", "../core/route-rules.js", "../core/network-analysis.js?v=5");

self.onmessage = ({ data: { graph, task, args } }) => {
  const { stars, edges } = graph;
  graph.byId = new Map(stars.map(s => [s.id, s]));
  try {
    if (task !== "suggestConnections" && task !== "reconnect") {
      self.postMessage(NetworkAnalysis[task](graph, ...args));
      return;
    }
    const omitted = task === "reconnect" ? args[0] : null;
    const parent = new Map(stars.filter(s => s.id !== omitted).map(s => [s.id, s.id]));
    let regions = parent.size;
    function root(id) {
      while (parent.get(id) !== id) {
        parent.set(id, parent.get(parent.get(id)));
        id = parent.get(id);
      }
      return id;
    }
    function merge({ a, b }) {
      if (a === omitted || b === omitted) return;
      const x = root(a), y = root(b);
      if (x !== y) {
        parent.set(x, y);
        regions--;
      }
    }
    edges.forEach(merge);
    let count = 0, length = 0;
    const candidates = [];
    function collect(edge) {
      count++;
      length += edge.d;
      merge(edge);
      if (count <= RouteRules.maxAdditions) candidates.push(edge);
    }
    const result = task === "suggestConnections" ?
      NetworkAnalysis.suggestConnections(graph, args[0], collect) :
      NetworkAnalysis.reconnect(graph, args[0]);
    result.forEach(collect);
    if (count > RouteRules.maxAdditions) candidates.length = 0;
    else candidates.sort((x, y) => x.d - y.d || x.a - y.a || x.b - y.b);
    self.postMessage({
      edges: candidates, count, regions, length,
    });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
