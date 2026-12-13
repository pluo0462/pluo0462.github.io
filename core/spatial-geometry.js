const SpatialGeometry = {
  distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  },

  bounds(points) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { x, y } of points) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    return { left, top, right, bottom };
  },

  inBox(galaxy, { left, right, top, bottom }) {
    return galaxy.stars.filter(({ position: { x, y } }) =>
      x >= left && x <= right && y >= top && y <= bottom).map(node => node.id);
  },
};
