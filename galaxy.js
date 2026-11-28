// 每条航线计一跳。广度优先搜索首次发现星系时，记录抵达它的前一个星系。
function shortestPath(neighbors, start, end) {
  const queue = [start],
    previous = new Map([[start, null]]);
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i];
    if (here === end) {
      // 从终点沿前驱回到起点，再反转为航行顺序。
      const path = [];
      for (let j = end; j !== null; j = previous.get(j)) path.push(j);
      return path.reverse();
    }
    for (const next of neighbors[here])
      if (!previous.has(next)) {
        previous.set(next, here);
        queue.push(next);
      }
  }
  return [];
}

// 返回范围内各星系到起点的最少跳数，起点本身记为零跳。
function reachableWithin(neighbors, origin, limit) {
  const distances = new Map([[origin, 0]]);
  const queue = [origin];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    const hops = distances.get(current) + 1;
    // 队列按跳数递增，下一层超出预算后即可结束搜索。
    if (hops > limit) break;
    for (const next of neighbors[current]) {
      if (distances.has(next)) continue;
      distances.set(next, hops);
      queue.push(next);
    }
  }
  return distances;
}
if (typeof module !== "undefined")
  module.exports = {
    buildGalaxy: require("./galaxy-generator").buildGalaxy,
    shortestPath,
    reachableWithin,
  };
