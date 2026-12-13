const RouteRules = {
  maxAdditions: 5000,

  // 仅对查找键排序，保留原始航线的方向及存档顺序。
  key(a, b) {
    return Math.min(a, b) + ":" + Math.max(a, b);
  },
};

if (typeof module !== "undefined") module.exports = RouteRules;
