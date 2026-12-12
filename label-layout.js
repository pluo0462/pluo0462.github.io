// 星核以点登记，标签以矩形登记。跨越网格边界的标签会出现在多个格子中。
class UniformGrid {
  constructor() {
    this.cells = new Map();
  }

  *keys(left, top, right, bottom) {
    const size = 32;
    // 极大坐标的网格编号可能无法再逐一递增。
    const cell = n => Math.max(Number.MIN_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(n / size)));
    const lastY = cell(bottom), lastX = cell(right);
    for (let y = cell(top); y <= lastY; y++) {
      for (let x = cell(left); x <= lastX; x++) {
        yield x + "," + y;
      }
    }
  }

  insert(item, left, top, right, bottom) {
    for (const key of this.keys(left, top, right, bottom)) {
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(item);
    }
  }

  intersects(left, top, right, bottom, test) {
    for (const key of this.keys(left, top, right, bottom)) {
      if (this.cells.get(key)?.some(test)) return true;
    }
    return false;
  }
}

function placeLabel(star, bounds, cores, occupied, active) {
  const gap = 7;
  const right = star.position.x + gap;
  const left = star.position.x - gap - bounds.width;
  const above = star.position.y - gap - bounds.height;
  const below = star.position.y + gap;
  for (const [x, y] of [
    [right, above],
    [left, above],
    [right, below],
    [left, below],
  ]) {
    // SVG 文字描边宽 3，测量框每侧留出 2 个单位。
    const box = {
      l: x - 2,
      t: y - 2,
      r: x + bounds.width + 2,
      b: y + bounds.height + 2,
    };
    // 按最大星核半径加留白扩展查询，确保相邻格的星核也会参与检测。
    if (
      cores.intersects(
        box.l - 5.5,
        box.t - 5.5,
        box.r + 5.5,
        box.b + 5.5,
        (other) => {
          const dx = Math.max(box.l - other.position.x, 0, other.position.x - box.r);
          const dy = Math.max(box.t - other.position.y, 0, other.position.y - box.b);
          const radius = active.has(other.id) ? 5.5 : 4;
          return dx * dx + dy * dy <= radius * radius;
        },
      )
    )
      continue;
    if (
      occupied.intersects(
        box.l,
        box.t,
        box.r,
        box.b,
        (other) =>
          box.l < other.r &&
          box.r > other.l &&
          box.t < other.b &&
          box.b > other.t,
      )
    )
      continue;
    occupied.insert(box, box.l, box.t, box.r, box.b);
    // 候选位置是包围框左上角，SVG text 的定位点还需扣除字体测量偏移。
    return { x: x - bounds.x, y: y - bounds.y };
  }
  return null;
}
