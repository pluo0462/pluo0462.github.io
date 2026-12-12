# 默认星图

将「文件 → 导出 JSON」下载的星图放在此目录的第一层，打开 `index.html` 或刷新默认入口即可载入。建议用 `01-主星图.json`、`02-备份.json` 控制顺序。

- 按文件名自然排序，依次检查到第一份有效的 V1、V2 或 V3 星图为止。忽略其他文件和子目录。
- V1、V2 读入后保留原有天体，不会自动补充小行星带。导出统一使用 V3，请使用支持 V3 的版本重新打开。
- 没有可用存档时随机生成星图，默认 80 个星系。带 `?seed=AT-01&count=80` 的链接按指定种子生成。
- 本地运行 `python -m http.server 8000 --bind 127.0.0.1`，保留仓库中 `manifest.json` 的 `"source": "directory"` 配置。每次启动会重新扫描目录。请勿在此目录放置 index.html，它会遮挡目录列表。
- GitHub Pages 首次部署时，在仓库 Settings → Pages → Build and deployment → Source 选择 GitHub Actions。推送到默认分支后，工作流自动在发布目录生成 `manifest.json`，例如 `{"files":["01-主星图.json"]}`，无需手动维护。此文件名保留给索引使用。
- 空索引 `{"files":[]}` 会直接随机生成星图。索引缺失或解析失败时尝试读取目录列表。其他静态托管环境可运行 `node scripts/build-pages.js _site` 后发布整个 `_site` 目录，输出目录须尚未创建。
- 此目录只读。编辑结果仍在内存中，请手动导出后将文件放入此处。部署到公开站点时，此目录中的文件也会公开。
