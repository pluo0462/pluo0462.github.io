const DrawingGeometry = (() => {
  const eps = 1e-8;
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const equal = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < eps;
  const inside = (p, g) => p.x >= 0 && p.y >= 0 && p.x <= g.width && p.y <= g.height &&
    Number.isFinite(p.x) && Number.isFinite(p.y);
  function on(a, b, p) {
    return Math.abs(cross(a, b, p)) < eps && (p.x - a.x) * (p.x - b.x) <= eps &&
      (p.y - a.y) * (p.y - b.y) <= eps;
  }
  function intersects(a, b, c, d) {
    return on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b) ||
      (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0);
  }
  function contains(v, p) {
    let hit = false;
    for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
      const a = v[j], b = v[i];
      if (on(a, b, p)) return true;
      if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y)) hit = !hit;
    }
    return hit;
  }
  function metrics(v) {
    let sum = 0, x = 0, y = 0, perimeter = 0;
    v.forEach((a, i) => {
      const b = v[(i + 1) % v.length], t = a.x * b.y - a.y * b.x;
      sum += t;
      x += (a.x + b.x) * t;
      y += (a.y + b.y) * t;
      perimeter += Math.hypot(b.x - a.x, b.y - a.y);
    });
    return { area: Math.abs(sum / 2), perimeter, center: { x: x / (3 * sum), y: y / (3 * sum) } };
  }
  function center(v) {
    const p = metrics(v).center;
    if (contains(v, p)) return p;
    const ys = v.map(a => a.y);
    const y = (Math.min(...ys) + Math.max(...ys)) / 2, xs = [];
    v.forEach((a, i) => {
      const b = v[(i + 1) % v.length];
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
    });
    xs.sort((a, b) => a - b);
    let best = 0;
    for (let i = 2; i < xs.length; i += 2)
      if (xs[i + 1] - xs[i] > xs[best + 1] - xs[best]) best = i;
    return { x: (xs[best] + xs[best + 1]) / 2, y };
  }
  // 拖动时只检查改变的两条边，提交时检查全部。
  function problem(v, g, changed) {
    const n = v.length;
    if (n < 3 || n > 1000) return "区域需要 3 至 1000 个顶点";
    if (!v.every(p => p && inside(p, g))) return "区域顶点越界";
    for (let i = 0; i < n; i++) {
      const a = v[i], b = v[(i + 1) % n], c = v[(i + 2) % n];
      if (equal(a, b) || on(a, b, c) || on(b, c, a)) return "顶点重复或相邻边重叠";
      if (changed != null && changed !== i && changed !== (i + 1) % n) continue;
      for (let j = changed == null ? i + 2 : 0; j < n; j++) {
        if (j === i || j === (i + 1) % n || (j + 1) % n === i) continue;
        if (intersects(a, b, v[j], v[(j + 1) % n])) return "区域边界不能自交或接触";
      }
    }
    const { area, center } = metrics(v);
    return area > eps && Number.isFinite(area + center.x + center.y) ? "" : "区域面积无效";
  }
  function hull(points, padding, g) {
    if (!(padding >= 0 && padding <= 200)) throw new Error("留白范围为 0 至 200");
    const samples = padding ? points.flatMap(p => Array.from({ length: 8 }, (_, i) => ({
      x: p.x + padding * Math.cos(i * Math.PI / 4), y: p.y + padding * Math.sin(i * Math.PI / 4),
    }))) : points.slice();
    samples.sort((a, b) => a.x - b.x || a.y - b.y);
    function chain(list) {
      const half = [];
      for (const p of list) {
        while (half.length >= 2 && cross(half.at(-2), half.at(-1), p) <= eps) half.pop();
        half.push(p);
      }
      return half.slice(0, -1);
    }
    let v = chain(samples).concat(chain(samples.reverse()));
    // 依次裁切四条地图边界。
    for (const [axis, limit, sign] of [["x", 0, 1], ["y", 0, 1], ["x", g.width, -1], ["y", g.height, -1]]) {
      const out = [];
      v.forEach((a, i) => {
        const b = v[(i + 1) % v.length];
        const valid = p => (p[axis] - limit) * sign >= 0;
        if (valid(a)) out.push(a);
        if (valid(a) !== valid(b)) {
          const t = (limit - a[axis]) / (b[axis] - a[axis]);
          out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), [axis]: limit });
        }
      });
      v = out.filter((p, i) => !equal(p, out[(i + 1) % out.length]));
    }
    if (v.length < 3) throw new Error("无法形成区域，请增加留白");
    const error = problem(v, g);
    if (error) throw new Error(error);
    return v;
  }
  function members(g, vertices) {
    const bounds = SpatialGeometry.bounds(vertices);
    const candidates = SpatialGeometry.inBox(g, bounds);
    return candidates.filter(id => contains(vertices, g.byId.get(id).position));
  }
  function snap(p, grid, alt) {
    const round = n => Math.round(n / grid.step) * grid.step;
    return grid.snap && !alt ? { x: round(p.x), y: round(p.y) } : { x: p.x, y: p.y };
  }
  return { problem, metrics, center, contains, hull, members, inside, snap, intersects, equal, on };
})();
