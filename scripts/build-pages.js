// 仅写入新的发布目录，保留源目录中的本地扫描配置。
const { copyFileSync, mkdirSync, readdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const MapIO = require("../files/map-io");

function buildPages(root, output) {
  mkdirSync(output);
  for (const folder of ["", "core", "editor", "files", "migration", "paint", "ui"]) {
    if (folder) mkdirSync(join(output, folder));
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      if (!entry.isFile() || !/\.(html|css|js)$/.test(entry.name) || /\.test\.(js|html)$/.test(entry.name)) continue;
      copyFileSync(join(root, folder, entry.name), join(output, folder, entry.name));
    }
  }
  const entries = readdirSync(join(root, "save"), { withFileTypes: true });
  const files = MapIO.saveNames(entries.filter(entry => entry.isFile()).map(entry => entry.name));
  mkdirSync(join(output, "save"));
  for (const name of files) copyFileSync(join(root, "save", name), join(output, "save", name));
  writeFileSync(join(output, "save", "manifest.json"), JSON.stringify({ files }, null, 2) + "\n");
  return files;
}

if (require.main === module) {
  const files = buildPages(join(__dirname, ".."), process.argv[2] || "_site");
  console.log("已生成发布站点，存档数量为 " + files.length);
}

module.exports = buildPages;
