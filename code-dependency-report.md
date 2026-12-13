# Astral Atlas 逐文件职责、耦合与函数复用报告

> **前七期重构已完成。** 下文保留原始调用统计和模块名称。源码链接已按本轮迁移调整，当前接口请按下表定位。

| 原有职责 | 当前入口 | 验证 |
|---|---|---|
| 编辑器距离、边界和框选计算 | [SpatialGeometry](core/spatial-geometry.js) 的 distance、bounds、inBox，区域成员计算也使用该模块 | [空间计算测试](core/spatial-geometry.test.js) |
| 单星、航线与多选数据 | [MapSelection](core/map-selection.js) 的 star、route、ids、normalize。星系详情与编辑器共用 | [选区测试](core/map-selection.test.js) |
| 图层、标注、区域、解绑和制图校验 | [Drawing](core/drawing-commands.js) 保留原有接口。主应用、迁移页、导出验证页均加载核心脚本 | [独立制图与文档测试](core/drawing-commands.test.js) |
| 单星位置检查与整组移动预检 | [MapPlacement](core/map-placement.js) 的 checkPosition 和 prepareMove | [位置测试](core/map-placement.test.js) |
| 星系、航线、批量编辑及回放 | [MapCommands](core/map-commands.js) 的 command 和 applyRecord | [独立文档测试](core/map-commands.test.js) |
| 实体校验、版本和 UTF-8 大小预算 | [校验器](core/map-validator.js) 与 [MapFormat](core/map-format.js) | [格式边界测试](core/map-format.test.js) |
| 下载、本机副本和内置图读取 | [MapIO](files/map-io.js) 提供 snapshot、readBuiltin。文件菜单负责导出确认 | [文件流程测试](files/map-io.test.js) |
| 按 ID 查找和创建 HTML 元素 | [AtlasUI.el 和 element](ui/dom.js) 供各视图、编辑器、叠层及文件菜单共用。创建元素时父节点为首参 | [DOM 测试](ui/dom.test.js) |
| 操作按钮、提交按钮和统计列表 | [AtlasUI.button、submit 和 stats](ui/controls.js) 依赖 ui/dom.js。存档库通过提交按钮的 value 传递操作与条目索引 | [控件测试](ui/controls.test.js) |
| 无向航线键和批量新增上限 | [RouteRules](core/route-rules.js) 提供 key 和 maxAdditions。只对键排序，保留原始端点和边顺序 | [键测试](core/route-rules.test.js)、[命令回放](core/map-commands.test.js)、[Worker 测试](editor/network-analysis.test.js) |

[MapDocument](core/map-document.js#L103) 无需加载网络分析、编辑器、文件层或 UI。工作流覆盖 16 个 Node 测试文件。

基线为 `c13e9be`。本文是[架构与改进报告](code-structure-report.md)的配套索引。上篇记录了存档问题的复现步骤和生成耗时，本篇用于定位实现、评估修改范围和选择回归测试。

- [一、修改影响与依赖路径](#impact)
- [二、逐文件索引](#files) · [页面](#group1) · [核心](#group2) · [编辑](#group3) · [绘制](#group4) · [文件与构建](#group5) · [测试](#group6)
- [三、共享函数与调用点](#functions) · [界面](#func1) · [算法](#func2) · [应用](#func3) · [绘制](#func4)
- [四、重复实现与重构顺序](#changes)

<a id="impact"></a>

## 一、修改影响与依赖路径

**最应优先保护的是文档和存档的往返一致性。最值得先拆分的是编辑面板公共控件。** 两者由不同证据支持。文档只有少量直接提交入口，但每次修改都经过它。属性面板的节点构造函数在多个面板中反复使用，适合独立维护。改动时应分别看调用频次、调用文件分布和出错后果。

### 1.1 哪些文件影响面最广

下表只汇总第三节选出的 53 个函数。外部文件数按提供方去重，外部调用点排除提供方文件内部调用。表中列出至少有 5 个外部调用文件的提供方。这些数值用于比较所选接口的影响范围，无法覆盖所有数据依赖。

| 定义文件 | 外部文件 | 外部调用点 | 计入的接口 |
|---|---:|---:|---|
| [editor/editor-state.js](editor/editor-state.js) | 15 | 99 | el、star、distance、route |
| [core/map-state.js](core/map-state.js) | 11 | 27 | message、status、guard |
| [star-system.js](star-system.js) | 10 | 24 | systemRandom、clampOrbit、orbitNumber、orbitGaps、fitsGap、fromRecord |
| [paint/svg.js](paint/svg.js) | 9 | 93 | addSvg、addRadialGradient |
| [paint/map-viewport.js](paint/map-viewport.js) | 9 | 9 | focus、createMapViewport |
| [editor/editor-inspector.js](editor/editor-inspector.js) | 8 | 125 | element、button、guard、stats、confirm |
| [editor/editor.js](editor/editor.js) | 8 | 61 | hint、tool、select、status、execute、openPanel、refresh |
| [editor/editor-selection.js](editor/editor-selection.js) | 6 | 15 | ids、bounds、normalizeSelection、prepareMove |
| [core/router.js](core/router.js) | 6 | 14 | href、parse、update、show、go |
| [core/network-analysis.js](core/network-analysis.js) | 5 | 13 | key、analyze |
| [core/map-document.js](core/map-document.js) | 5 | 5 | execute、exportJSON |

例如 `editor-state.js` 定义了几个很短的工具函数，外部调用文件很多，但单纯修改工具函数内部实现通常风险较小。`map-document.js` 在这个样本中只计了 execute 和 exportJSON，未计入所有读取 `app.doc.galaxy`、订阅事件和动态撤销的代码。改它的记录结构时仍需跨模块验证。

### 1.2 从用户操作追踪到代码

| 用户操作 | 主要调用路径 | 容易漏掉的约束 |
|---|---|---|
| 打开默认地图 | application → MapIO.loadDefault → listSaves → read → MapDocument.importJSON → validateMapFile → reset → Atlas.activate | 显式 seed 跳过默认读取。空索引直接回退生成。默认图的种子不能写回默认入口。 |
| 切换视图 | Atlas.guard → 当前视图 guard → go → show → unmount / abort → views[view] | 链接、前进后退和替换文档有不同入口。异步返回时旧节点可能已被移除。 |
| 移动一组星系 | editor-interaction → prepareMove → inspector.guard → editor.execute → doc.execute → MapCommands.command → batch → applyRecord → indexGalaxy → changed | 预览和最终提交都要校验。撤销必须恢复原顺序、选择和关联航线。 |
| 编辑天体 | system-interaction → system-editor 草稿 → validateSystemBodies → doc.execute(updateSystem) → MapCommands.command | 草稿预览不能修改正式实体。普通星图改名走 updateStar，当前两条路径的名称校验有差异。 |
| 删除绑定标注的星系 | editor-inspector → 删除命令 → Drawing.detach → 同一历史记录 → apply | 星系与标注需要一起撤销，不能在绘制层单独丢弃绑定。 |
| 预览自动航线 | editor-network → Worker.postMessage → network-worker → NetworkAnalysis → onmessage → 预览 → 确认 → editRoutes | Worker 中的对象与主线程对象身份不同。核对修订号，超限统计不能作为可提交边列表。 |
| 修改文字或区域 | drawing-inspector / drawing-interaction → ctx.execute → editor.execute → Drawing.command → drawing.changed | 制图专属变更保留图索引。编辑器内容、星图渲染和 V5 校验需共享锚点与图层语义。 |
| 保存本机副本 | installLibrary → snapshot → doc.exportJSON → IndexedDB 事务 → localCopies → status | 摘要、正文、版本必须一致。跨标签失效时不能仅刷新列表。 |
| 导出图片 | exportDialog → MapExport.scene → createStarMap → layout → 序列化 SVG → 可选 PNG 转换 | 复用真实绘制链，导出时需清理交互节点。改标签或类名时也要查图片。 |

### 1.3 最容易被目录结构掩盖的耦合

| 耦合方式 | 源码证据 | 修改风险与建议 |
|---|---|---|
| 核心命令与界面预检 | [文档命令](core/map-document.js#L103) 调用 MapCommands 和 Drawing。拖动预览与最终提交共用 MapPlacement。 | 修改位置规则时同步测试预览、正式提交和撤销。 |
| 文档与文件读写 | [文档](core/map-document.js#L140) 使用 MapFormat，文件层调用文档接口。 | 构建脚本可单独加载 MapIO.saveNames，文档命令可在无文件层的环境中运行。 |
| 应用对象分散定义 | [map-state](core/map-state.js#L1) 创建 Atlas，[router](core/router.js#L1) 扩展它，[文件菜单](files/file-menu.js#L20) 安装 replace。 | 只阅读对象初始定义会漏掉方法。独立启动视图时需检查安装顺序和可用方法。 |
| 注入对象和闭包 | [编辑器装配](editor/editor.js#L9) 分步填充 editor，[制图装配](editor/editor-drawing.js#L138) 随后写入 ctx.controls。 | 工厂创建时其他组件可能尚未就绪。把即时依赖与事件触发后才读取的依赖分开记录。 |
| 文档到界面的回调 | [文档订阅](core/map-state.js#L44) 调用 current.changed，[编辑器](editor/editor.js#L106) 读取 drawingOnly、selection、type 等。 | 返回记录改名可能使判断失效并引起整图重绘。用事件结构测试覆盖普通、制图和元数据变更。 |
| SVG 结构作为接口 | [星图](paint/star-map.js#L118) 生成节点，[叠层](paint/editor-overlay.js#L22) 索引节点，[导出](paint/map-export.js#L25) 过滤节点。 | 修改 .node、data-id、.star-hit 等选择器要联查鼠标命中、键盘焦点、搜索和导出。 |
| 多个独立执行环境 | 主应用、[Worker](editor/network-worker.js#L2)、[迁移页](migration/index.html)、[浏览器测试页](editor/drawing-export.test.html)、Node 测试和构建各自装载依赖。 | 主入口可用不代表其他入口可用。新增共享依赖时逐个核对实际使用的入口。 |

<a id="files"></a>

## 二、逐文件索引

覆盖 Git 跟踪的全部 70 个 JS、HTML、CSS 文件，包括 51 个非测试 JS、6 个 Node 测试、8 个 HTML 和 5 个 CSS。行数按源码文本去除末尾空白后计算，包含注释和内部空行。最后一列列出最值得联查的依赖或调用方，包含函数、共享状态、模板和资源约定。

<a id="group1"></a>

### 2.1 应用入口与视图

| 文件 | 行数 | 主要用途 | 耦合与联查位置 |
|---|---:|---|---|
| [index.html](index.html) | 135 | 应用外壳、导航、文件操作、消息区、outlet、概览模板，决定 48 个脚本的加载次序。 | application 启动前必须注册各视图。router 用样式表 ID 切换 media，改 ID 需同步脚本。 |
| [overview.html](overview.html) | 9 | 旧链接重定向，保留查询串与 Hash。 | 交给 index.html。兼容性检查应覆盖带 seed 和视图参数的旧书签。 |
| [overview.js](overview.js) | 43 | 注册 overview，展示数量和星图，响应指定种子或随机生成。 | 从 app.doc 读图，调用 createStarMap、createMapViewport，换图经 app.replace。 |
| [planner.html](planner.html) | 88 | 规划器模板，包含起终点、范围模式、跳数、搜索和 SVG。 | router 提取 #view，app.js 按控件 ID 绑定事件，直访跳转 #planner。 |
| [app.js](app.js) | 191 | 注册 planner，把 URL 中的星系编号恢复为选择，计算路径或可达范围，并高亮和搜索。 | 依赖 galaxy.js、star-map、map-viewport 和 Atlas.update。更改路径返回格式要同步 draw。 |
| [system.html](system.html) | 96 | 恒星系轨道图、天体选择和编辑表单模板。 | system.js 查询 orbits 判断视图模式，system-editor 按 ID 读写字段，system.css 控制布局。 |
| [planet.html](planet.html) | 45 | 行星和小行星带共用的档案模板。 | router 将 belt 指向 planet 模板。system.js 根据视图和天体编号选择内容。 |
| [system.js](system.js) | 292 | 为 system、planet、belt 注册同一个 mount，填充轨道、档案选项卡、指标和导航。 | 消费 AtlasProfile、system-map，向 createSystemEditor 提供视图操作。切换星系时须清理旧天体参数。 |
| [system-editor.js](system-editor.js) | 406 | 创建星系草稿、预览光谱和轨道、校验间距、提交 updateSystem，处理历史与离开确认。 | 组合实体、档案、validateSystemBodies、installOrbitDrag、fileDialog。提交时还使用 MapSelection.star 构造选区。 |
| [system-interaction.js](system-interaction.js) | 102 | 由指针反算轨道距离和角度，处理修饰键、环带边界及拖动预览。 | 依赖 orbitProjection 与轨道边界函数，通过星系编辑器的 previewDrag、endDrag 回传。 |
| [style.css](style.css) | 424 | 应用基础色、排版、导航、概览与规划器布局及星图状态样式。 | 所有视图共享。SVG 类名和 CSS 变量也是绘制层及其他样式表的接口。 |
| [system.css](system.css) | 174 | 轨道图、详情、天体卡片及编辑表单布局。 | router 只在 system、planet、belt 启用，依赖两份模板和动态生成的节点。 |

<a id="group2"></a>

### 2.2 实体、算法和应用核心

| 文件 | 行数 | 主要用途 | 耦合与联查位置 |
|---|---:|---|---|
| [star-system.js](star-system.js) | 281 | 定义 SystemNode、StarSystem、Planet、AsteroidBelt，生成天体，分配编号，计算轨道间隙与冲突。 | 生成器、校验器、编辑命令、档案和绘制层共同依赖。随机数顺序、默认名称和序列化字段均影响旧图。 |
| [system-profile.js](system-profile.js) | 168 | AtlasProfile 按种子推导恒星光谱、行星环境、宜居度、资源和环带档案，整合显示顺序。 | 引用 star-system 的随机和轨道函数。结果供 system、system-editor、star-art 使用，不应修改原实体。 |
| [galaxy-generator.js](galaxy-generator.js) | 72 | buildGalaxy 校验数量，按种子放置星系、命名、生成最小生成树和额外航线，再缩放坐标。 | 借助 SystemNode.fromRecord 构造节点，由 MapDocument.createGenerated 调用。Node 下也从 galaxy.js 转出。 |
| [galaxy.js](galaxy.js) | 44 | shortestPath 返回最少跳数路径，reachableWithin 返回编号到跳数的 Map。 | 消费已排序的 neighbors。规划器和 NetworkAnalysis 使用，Worker 通过 importScripts 加载。 |
| [core/application.js](core/application.js) | 40 | 加载模板，合并查询串与 Hash，选择默认图或生成图，注册菜单、路由和离开保护。 | 启动顺序依赖 Atlas、MapIO、MapDocument、installFileMenu 和全部视图注册。失败写入 outlet。 |
| [core/map-state.js](core/map-state.js) | 54 | 定义 Atlas、当前文档、待应用与忙碌状态、通知、保护与激活逻辑。 | activate 订阅 MapDocument，再调用 router.show。视图经 current.changed、guard、pending 反向参与。 |
| [core/router.js](core/router.js) | 109 | 扩展 Atlas，获取模板、生成链接、切换视图、管理浏览器历史与草稿保护。 | 依赖 index 的 DOM、模板 #view、Atlas.views 注册表。切换依次调用 unmount 和 abort。 |
| [core/map-document.js](core/map-document.js) | 165 | 重建图索引，创建或导入文档，选择导出版本，分派命令并更新历史、修订和订阅者。 | 依赖 MapHistory、生成器、实体、validateMapFile、Drawing、MapCommands、MapFormat.limit。是文件、编辑和视图共同经过的边界。 |
| [core/map-history.js](core/map-history.js) | 21 | 管理撤销栈、重做栈和递增序列，最多保留 50 步。 | 由 MapDocument 控制提交方向，编辑器读取 peek 显示按钮说明。记录内容由命令层定义。 |
| [core/network-analysis.js](core/network-analysis.js) | 236 | 计算连通分区、桥、割点、删边影响、修复候选、健康检查与测距。 | 依赖 shortestPath 和图索引。编辑器、Worker 与网络叠层共享。WeakMap 以图对象身份缓存。 |
| [core/drawing-geometry.js](core/drawing-geometry.js) | 109 | 实现线段相交、区域校验、面积、中心、凸包、点包含、成员筛选与网格吸附。 | 制图命令、交互、面板和渲染调用。members 使用 SpatialGeometry.inBox 和 bounds。 |

<a id="group3"></a>

### 2.3 地图编辑与制图

| 文件 | 行数 | 主要用途 | 耦合与联查位置 |
|---|---:|---|---|
| [editor/index.html](editor/index.html) | 90 | 工具栏、搜索、地图分层、属性表单、网络和制图面板模板。 | 由 router 注入。控件 ID 需与 AtlasEditor.el、各叠层和快捷键一致。 |
| [editor/editor-state.js](editor/editor-state.js) | 15 | 创建 AtlasEditor 命名空间，提供元素查找、选区构造、距离和每次挂载的初始状态。 | 其余 editor 和部分 paint 脚本向该对象注册方法。必须先建立命名空间。 |
| [editor/editor.js](editor/editor.js) | 154 | 注册 editor，装配面板、视口、搜索、网络、制图和手势，集中提交命令与响应变更。 | 共享 editor 实例连接各工厂。changed 区分制图、元数据及其他变更，决定刷新范围和焦点恢复。 |
| [editor/editor-selection.js](editor/editor-selection.js) | 30 | 计算组内外航线和删除影响。 | 面板调用，依赖 NetworkAnalysis。 |
| [core/map-commands.js](core/map-commands.js) | 197 | 构造单星、航线和批量操作记录，按原顺序回放。 | 依赖 MapPlacement、MapSelection、实体校验和 NetworkAnalysis。 |
| [core/map-placement.js](core/map-placement.js) | 69 | 检查坐标、间距和群组移动冲突。 | 由核心命令和编辑器的属性、交互模块共用。 |
| [editor/editor-inspector.js](editor/editor-inspector.js) | 336 | 生成属性和批量表单，提供共用 DOM 工具、草稿保护、确认框、删除影响提示。 | 网络、测量和制图面板复用返回方法。提交走 editor.execute，切换走 guard。 |
| [editor/editor-interaction.js](editor/editor-interaction.js) | 269 | 分派地图点击、拖动、框选、移动、连接、快捷键及取消操作。 | 与 map-viewport 共享 beginDrag 约定，按 state.tool 委派给 inspector、overlay、network 和 drawing。 |
| [editor/editor-search.js](editor/editor-search.js) | 80 | 按名称或 #编号搜索、排序、高亮、键盘选取及定位。 | 通过 inspector.guard 切换选择或自动连线起点，调用 overlay.search 和 viewport.focus。 |
| [editor/editor-measure.js](editor/editor-measure.js) | 41 | 记录起终点、悬停预览并显示直线距离和网络路径。 | 调用 NetworkAnalysis.measure，借用 inspector 的面板工具及 network 的显示逻辑。 |
| [editor/editor-network.js](editor/editor-network.js) | 402 | 组织网络面板、诊断、自动连线、删除预览、异步计算与确认提交。 | 依赖 NetworkAnalysis、network-worker、network-overlay 和 inspector。用任务、图对象、修订号与节点状态排除过期结果。 |
| [editor/network-worker.js](editor/network-worker.js) | 51 | 接收精简图，重建 byId，执行分析、候选合并与超限统计。 | 独立执行环境，显式导入 galaxy 和 network-analysis。与 editor-network 通过 task、args、graph 和结果字段通信。 |
| [editor/editor-drawing.js](editor/editor-drawing.js) | 146 | 管理制图会话、草稿、图层、网格、选中对象和制图命令。 | 组装 ctx 并注入 drawingOverlay、drawingInspector、drawingInteraction，最终经 editor.execute 提交。 |
| [editor/drawing-commands.js](core/drawing-commands.js) | 157 | 定义 Drawing，构造默认图层，校验样式与几何，生成制图记录，删除星系时解绑标注。 | 被 MapDocument、map-validator 和制图视图共用。依赖 DrawingGeometry，字段变化直接影响 V5 文件。 |
| [editor/drawing-inspector.js](editor/drawing-inspector.js) | 284 | 展示图层树、标注和区域属性、成员统计、编辑控件与确认操作。 | 依赖 ctx、inspector 工具、Drawing、DrawingGeometry 和 fileDialog。element 在此解构为 add。 |
| [editor/drawing-interaction.js](editor/drawing-interaction.js) | 159 | 处理制图点击、拖动、顶点编辑、网格吸附和键盘操作。 | 通过 ctx 操作草稿与预览，依赖 DrawingGeometry、Drawing 和 inspector.guard。 |
| [editor/drawing-export.js](editor/drawing-export.js) | 97 | 收集导出范围、图层、倍率等选项，预览并下载 SVG 或 PNG。 | 文件菜单和编辑器共用。由 MapGrid 提供视口，MapExport 生成内容，MapIO.filename 处理文件名。 |
| [editor/editor.css](editor/editor.css) | 390 | 编辑器工具栏、画布、面板、搜索、网络与交互状态布局。 | router 仅在编辑视图启用，匹配 editor/index.html、动态面板及 SVG 叠层。 |
| [editor/drawing.css](editor/drawing.css) | 74 | 制图表单、图层列表、控制项及图片导出弹窗样式。 | index 全局加载。导出弹窗也供概览使用，收窄选择器时需保留该入口。 |

<a id="group4"></a>

### 2.4 绘制与视口

| 文件 | 行数 | 主要用途 | 耦合与联查位置 |
|---|---:|---|---|
| [paint/svg.js](paint/svg.js) | 14 | addSvg 统一创建 SVG 元素、设置属性并挂载，addRadialGradient 创建渐变和色标。 | 星体、网格、制图和图片导出共享。改命名空间、属性转换或返回值会影响多处。 |
| [paint/star-map.js](paint/star-map.js) | 227 | 建立星域背景、航线、星核、命中层、名称布局及分帧细节调度。 | 概览、规划器、编辑叠层、图片导出复用 createStarMap。依赖 star-art、label-layout、drawing-renderer 和 svg。 |
| [paint/star-art.js](paint/star-art.js) | 123 | 按档案计算星体半径、光谱、细节级别及纹理，缓存结果并更新绘制。 | 依赖 AtlasProfile、systemRandom 和 SVG 工具。星图、天体绘制及标签避让读取其结果。 |
| [paint/body-art.js](paint/body-art.js) | 65 | 绘制恒星和行星外观、渐变与地表纹理，区分细节等级。 | system-map 调用 renderBody，复用 AtlasStarArt、systemRandom、addSvg。 |
| [paint/system-map.js](paint/system-map.js) | 117 | 轨道投影与反投影、行星和小行星带绘制、缩略图与档案头像。 | system 和 system-interaction 共用投影及环带绘制。依赖 body-art、随机函数和 SVG 工具。 |
| [paint/label-layout.js](paint/label-layout.js) | 101 | UniformGrid 索引星核与标签矩形，placeLabel 搜索避让位置。 | star-map 使用，结合 AtlasStarArt.maxMapRadius 与实际星体半径。影响导出名称布局。 |
| [paint/map-viewport.js](paint/map-viewport.js) | 121 | 处理缩放、平移、适配、定位、尺寸变化和交互取消。 | 概览、规划器和编辑器复用。可调用的返回值附带 fit、focus、cancel 等方法，且会触发视图回调。 |
| [paint/editor-overlay.js](paint/editor-overlay.js) | 146 | 维护星系与航线节点索引，绘制选择、搜索、拖动和框选预览。 | 调用 createStarMap，依赖节点类名、data-id 和 onRoute。向编辑器提供 layout 和预览操作。 |
| [paint/network-overlay.js](paint/network-overlay.js) | 136 | 绘制连通区域、网络诊断、候选航线和测量辅助图形。 | 读取 editor.state、地图和叠层，复用 NetworkAnalysis.analyze、key 与距离函数。 |
| [paint/drawing-renderer.js](paint/drawing-renderer.js) | 99 | 绘制文字和区域、更新对象位置、为标签避让预留区域、跟随绑定星系。 | 由 star-map 创建，依赖 Drawing.point、DrawingGeometry.center 和 SVG 工具。静态导出也走同一路径。 |
| [paint/drawing-overlay.js](paint/drawing-overlay.js) | 58 | 绘制选中区域轮廓、顶点、控制点和临时预览。 | 由 editor-drawing 注入选中对象和锁定状态。使用屏幕变换维持控制点尺寸。 |
| [paint/map-grid.js](paint/map-grid.js) | 37 | 提供网格默认值、当前视口换算与可见网格绘制。 | 制图面板和图片导出复用。网格显示与 DrawingGeometry.snap 的吸附配置应一致。 |
| [paint/map-export.js](paint/map-export.js) | 58 | 计算图片尺寸，创建离屏 SVG 场景，剔除交互节点并转换 PNG。 | 依赖真实 DOM、createStarMap、MapGrid、SVG 工具和 Canvas。导出时依靠星图类名清理交互元素。 |

<a id="group5"></a>

### 2.5 文件、迁移与发布

| 文件 | 行数 | 主要用途 | 耦合与联查位置 |
|---|---:|---|---|
| [files/map-io.js](files/map-io.js) | 92 | 过滤和自然排序文件名，读取清单或本地目录，选择首个有效存档，解析 JSON 和发起下载。 | 调用 MapDocument 导入及导出。启动、存档库和迁移工具复用。Node 构建只使用 saveNames。 |
| [core/map-validator.js](core/map-validator.js) | 146 | 检查 V1–V5 格式、编号、天体名称、轨道、边和制图引用，规范化旧数据。 | 依赖 star-system 和 Drawing.validate。validateSystemBodies 也供编辑命令与星系表单使用。 |
| [files/file-dialog.js](files/file-dialog.js) | 75 | 构建字段、详情行、按钮和自定义内容，校验输入并在关闭后清理草稿状态。 | 文件菜单、星系编辑与制图面板共用，依赖 index 的 fileDialog 与 Atlas.status。 |
| [files/file-menu.js](files/file-menu.js) | 181 | 安装文件菜单、快捷键、导入预览、新建、属性、导出和文档替换保护。 | 动态给 Atlas 添加 replace。依赖 fileDialog、MapIO、installLibrary、MapDocument 及图片导出入口。 |
| [files/save-library.js](files/save-library.js) | 213 | 读写 IndexedDB 摘要及正文，核对版本、广播失效，提供本机与内置地图的浏览、复制、下载和打开。 | 文件菜单注入 dialog，调用 MapIO 和 app.replace。事务完成后才更新 localCopies。 |
| [files/file-menu.css](files/file-menu.css) | 111 | 文件菜单、文档状态、提示、文件对话框及存档列表样式。 | 配合 index.html 和 files 中动态生成的节点，跨视图常驻。 |
| [migration/index.html](migration/index.html) | 27 | 独立的旧版数据迁移入口，提供记录列表并按需加载一组经典脚本。 | 不启动主应用。新增导入依赖时检查此页的脚本清单。 |
| [migration/legacy-export.js](migration/legacy-export.js) | 53 | 读取指定前缀的旧 localStorage 记录，转换为 V1 输入，逐条提供下载。 | 经 SystemNode、MapDocument.importJSON 和 MapIO.download 处理。不依赖主路由。 |
| [scripts/build-pages.js](scripts/build-pages.js) | 28 | 创建新发布目录，按目录和后缀复制运行文件，排除测试，写入存档索引。 | Node 文件系统和 MapIO.saveNames。仅遍历指定层级，资源新增时核对发布产物。 |

<a id="group6"></a>

### 2.6 自动化测试与浏览器验证

| 文件 | 行数 | 主要用途 | 耦合与联查位置 |
|---|---:|---|---|
| [editor/editor.test.js](editor/editor.test.js) | 501 | 覆盖基础命令、撤销、旧档迁移、校验、路由、默认加载、离开提示与 Pages 构建。 | 通过 Node VM、模拟浏览器及临时发布目录验证主流程。依赖手工指定的脚本组合。 |
| [editor/batch.test.js](editor/batch.test.js) | 116 | 验证框选、批量移动和删除、备注、本机副本修订标记及千星撤销。 | 覆盖选择、命令、文档和历史。副本标记用例不执行真实 IndexedDB 事务。 |
| [editor/drawing.test.js](editor/drawing.test.js) | 139 | 验证几何、制图历史、图层锁定、绑定解除、V5 往返和大规模标注。 | 跨 DrawingGeometry、Drawing、MapDocument 和文件校验器。 |
| [editor/network-analysis.test.js](editor/network-analysis.test.js) | 168 | 验证图结构、候选策略、超限统计、删除重连、批处理回滚及测距。 | 联合测试 NetworkAnalysis、Worker 消息、编辑命令和持久化。 |
| [paint/star-art.test.js](paint/star-art.test.js) | 262 | 验证轨道拖动、环带、星体细节、标签避让、视口和资源释放。 | 覆盖星体绘制、system-interaction、star-map、label-layout 和 map-viewport，包含模拟绘制环境。 |
| [system-profile.test.js](system-profile.test.js) | 158 | 验证档案复现、光谱、环带、轨道顺序、天体身份和千星约束。 | 针对 star-system、system-profile 和生成器。修改随机序列与推导公式时优先执行。 |
| [editor/drawing-export.test.html](editor/drawing-export.test.html) | 51 | 浏览器生成独立 SVG，检查中文、隐藏图层和星体，再校验 3840 × 2440 PNG。 | 依赖真实 DOM、图像解码和 MapExport。通过源码 HTTP 服务单独运行，未随 Pages 发布。 |

### 补充配置

- [Pages 工作流](.github/workflows/pages.yml) 在默认分支执行显式列出的六个测试文件、构建、上传与部署。新增测试文件时要确认工作流也能运行。
- [源码存档清单](save/manifest.json) 是本地目录扫描配置，发布清单由构建脚本单独输出。文件筛选与排序的共同入口为 [MapIO.saveNames](files/map-io.js#L3)。[存档说明](save/README.md) 记录命名与版本规则。

<a id="functions"></a>

## 三、共享函数与调用点

### 如何读这些数字

对非测试 JavaScript 使用 Acorn 解析语法树，按直接调用表达式统计，人工核对全局对象、解构别名、局部函数与接收对象。每个源码调用表达式计一次，同一行出现两次计两次。调用文件数含发生调用的定义文件，列出的文件名链接跳到该文件第一个计入的调用位置。函数名链接跳到定义处。

- 选取跨文件使用或对主流程重要的 53 个接口，按用途分组。包括 `inspector.element` 的局部调用与 `element: add`，以及路由方法中的 `this` 和各视图的 `app`。不把规划器自己的 `el` 算入 `AtlasEditor.el`。
- 只统计表中标明的接收形式和已核对的别名。动态属性、经回调转发的间接执行、构造器、HTML 内联脚本和测试调用均不累计。比如 `editor.viewport.focus` 只统计编辑器实例上的调用。
- 此处衡量代码复用。循环中调用一次的表达式可能运行上千次，不能据此估计 CPU 消耗。修改函数前请同时阅读上面的数据与回调路径。

<a id="func1"></a>

### 3.1 界面工具与编辑器

| 函数与定义 | 调用点 | 文件数 | 约定或用途 | 各文件调用点数 |
|---|---:|---:|---|---|
| [`inspector.element`](ui/dom.js#L6) | 94 | 4 | 创建节点，写入文本和样式并挂载。制图面板用别名 add。 | [editor-network](editor/editor-network.js#L23) ×38、[editor-inspector](editor/editor-inspector.js#L18) ×32、[drawing-inspector](editor/drawing-inspector.js#L8) ×22、[editor-measure](editor/editor-measure.js#L26) ×2 |
| [`addSvg`](paint/svg.js#L1) | 89 | 10 | 创建并返回 SVG 命名空间节点。属性键必须匹配 SVG 语义。 | [system-map](paint/system-map.js#L35) ×27、[body-art](paint/body-art.js#L9) ×19、[star-art](paint/star-art.js#L40) ×18、[drawing-renderer](paint/drawing-renderer.js#L2) ×6、[drawing-overlay](paint/drawing-overlay.js#L4) ×5、[map-export](paint/map-export.js#L12) ×5、[map-grid](paint/map-grid.js#L19) ×4、[drawing-inspector](editor/drawing-inspector.js#L76) ×2、[svg](paint/svg.js#L9) ×2、[star-map](paint/star-map.js#L73) ×1 |
| [`AtlasEditor.el`](ui/dom.js#L2) | 74 | 11 | 按 ID 获取编辑器元素，模板改名会影响多个面板和叠层。 | [editor](editor/editor.js#L6) ×19、[editor-drawing](editor/editor-drawing.js#L4) ×17、[editor-interaction](editor/editor-interaction.js#L6) ×9、[editor-network](editor/editor-network.js#L5) ×9、[editor-inspector](editor/editor-inspector.js#L7) ×7、[drawing-interaction](editor/drawing-interaction.js#L18) ×3、[editor-overlay](paint/editor-overlay.js#L4) ×3、[network-overlay](paint/network-overlay.js#L4) ×3、[editor-search](editor/editor-search.js#L4) ×2、[drawing-inspector](editor/drawing-inspector.js#L95) ×1、[drawing-overlay](paint/drawing-overlay.js#L2) ×1 |
| [`inspector.button`](ui/controls.js#L2) | 53 | 4 | 组装按钮并绑定动作，内部复用 element。 | [editor-inspector](editor/editor-inspector.js#L31) ×22、[editor-network](editor/editor-network.js#L90) ×21、[drawing-inspector](editor/drawing-inspector.js#L40) ×7、[editor-measure](editor/editor-measure.js#L35) ×3 |
| [`inspector.guard`](editor/editor-inspector.js#L131) | 33 | 8 | 切换选择、工具或视图前处理未应用草稿，可能转交制图保护。 | [editor-inspector](editor/editor-inspector.js#L205) ×11、[drawing-interaction](editor/drawing-interaction.js#L70) ×7、[editor-interaction](editor/editor-interaction.js#L67) ×6、[editor](editor/editor.js#L135) ×3、[drawing-inspector](editor/drawing-inspector.js#L40) ×2、[editor-network](editor/editor-network.js#L64) ×2、[editor-drawing](editor/editor-drawing.js#L143) ×1、[editor-search](editor/editor-search.js#L18) ×1 |
| [`editor.hint`](editor/editor.js#L30) | 19 | 6 | 更新工具操作说明或临时提示。 | [editor-interaction](editor/editor-interaction.js#L41) ×8、[editor](editor/editor.js#L72) ×4、[drawing-interaction](editor/drawing-interaction.js#L123) ×2、[editor-drawing](editor/editor-drawing.js#L13) ×2、[editor-measure](editor/editor-measure.js#L13) ×2、[editor-network](editor/editor-network.js#L199) ×1 |
| [`editor.tool`](editor/editor.js#L84) | 15 | 5 | 切换工具并协调网络预览、面板和选区。 | [editor-network](editor/editor-network.js#L191) ×5、[editor-inspector](editor/editor-inspector.js#L241) ×4、[editor-interaction](editor/editor-interaction.js#L194) ×2、[editor-measure](editor/editor-measure.js#L37) ×2、[editor](editor/editor.js#L127) ×2 |
| [`editor.select`](editor/editor.js#L75) | 13 | 6 | 更新选中对象和对应的显示模式。 | [editor-interaction](editor/editor-interaction.js#L67) ×5、[editor-network](editor/editor-network.js#L74) ×3、[editor-inspector](editor/editor-inspector.js#L279) ×2、[drawing-inspector](editor/drawing-inspector.js#L218) ×1、[editor-search](editor/editor-search.js#L20) ×1、[editor](editor/editor.js#L119) ×1 |
| [`inspector.stats`](ui/controls.js#L15) | 11 | 4 | 将键值行写入指定面板。 | [editor-inspector](editor/editor-inspector.js#L163) ×5、[drawing-inspector](editor/drawing-inspector.js#L190) ×2、[editor-measure](editor/editor-measure.js#L30) ×2、[editor-network](editor/editor-network.js#L111) ×2 |
| [`editor.status`](editor/editor.js#L43) | 10 | 5 | 同步应用状态、历史按钮和工具可用性。 | [editor-inspector](editor/editor-inspector.js#L20) ×5、[editor](editor/editor.js#L71) ×2、[drawing-inspector](editor/drawing-inspector.js#L199) ×1、[drawing-interaction](editor/drawing-interaction.js#L39) ×1、[editor-drawing](editor/editor-drawing.js#L61) ×1 |
| [`editor.execute`](editor/editor.js#L97) | 9 | 5 | 将操作交给文档，捕获错误并反馈到界面。 | [editor-inspector](editor/editor-inspector.js#L80) ×3、[editor-interaction](editor/editor-interaction.js#L68) ×3、[editor-drawing](editor/editor-drawing.js#L71) ×1、[editor-network](editor/editor-network.js#L204) ×1、[editor](editor/editor.js#L137) ×1 |
| [`editor.openPanel`](editor/editor.js#L55) | 8 | 4 | 切换面板显示并记录当前状态。 | [editor](editor/editor.js#L81) ×5、[editor-drawing](editor/editor-drawing.js#L45) ×1、[editor-inspector](editor/editor-inspector.js#L139) ×1、[editor-network](editor/editor-network.js#L61) ×1 |
| [`inspector.confirm`](editor/editor-inspector.js#L26) | 7 | 4 | 构造编辑器内的确认交互，按选择执行回调。 | [editor-inspector](editor/editor-inspector.js#L120) ×3、[editor-drawing](editor/editor-drawing.js#L88) ×2、[drawing-inspector](editor/drawing-inspector.js#L93) ×1、[editor-network](editor/editor-network.js#L207) ×1 |
| [`editor.viewport.focus`](paint/map-viewport.js#L99) | 6 | 6 | 将单点或点组定位到可见范围，拖动时跳过。 | [drawing-inspector](editor/drawing-inspector.js#L103) ×1、[drawing-interaction](editor/drawing-interaction.js#L153) ×1、[editor-inspector](editor/editor-inspector.js#L165) ×1、[editor-interaction](editor/editor-interaction.js#L15) ×1、[editor-network](editor/editor-network.js#L67) ×1、[editor-search](editor/editor-search.js#L21) ×1 |
| [`editor.refresh`](editor/editor.js#L60) | 5 | 3 | 刷新工具状态和当前面板。 | [editor](editor/editor.js#L82) ×3、[editor-drawing](editor/editor-drawing.js#L46) ×1、[editor-network](editor/editor-network.js#L62) ×1 |
| [`fileDialog`](files/file-dialog.js#L2) | 4 | 3 | 用相同的表单与关闭机制返回异步选择。 | [system-editor](system-editor.js#L322) ×2、[drawing-inspector](editor/drawing-inspector.js#L45) ×1、[file-menu](files/file-menu.js#L5) ×1 |

<a id="func2"></a>

### 3.2 实体、选区与算法

| 函数与定义 | 调用点 | 文件数 | 约定或用途 | 各文件调用点数 |
|---|---:|---:|---|---|
| [`systemRandom`](star-system.js#L2) | 12 | 5 | 基于种子和用途键创建随机序列，影响档案、轨道与纹理。 | [star-system](star-system.js#L16) ×5、[system-profile](system-profile.js#L43) ×4、[body-art](paint/body-art.js#L8) ×1、[star-art](paint/star-art.js#L25) ×1、[system-map](paint/system-map.js#L22) ×1 |
| [`AtlasEditor.star`](core/map-selection.js#L2) | 11 | 8 | 构造单星选区对象，允许编号 0。 | [editor-commands](core/map-commands.js#L102) ×2、[editor-interaction](editor/editor-interaction.js#L96) ×2、[editor-network](editor/editor-network.js#L74) ×2、[editor-inspector](editor/editor-inspector.js#L303) ×1、[editor-search](editor/editor-search.js#L20) ×1、[editor-selection](core/map-selection.js#L21) ×1、[editor](editor/editor.js#L92) ×1、[system-editor](system-editor.js#L285) ×1 |
| [`AtlasEditor.distance`](core/spatial-geometry.js#L2) | 9 | 7 | 计算地图坐标的欧氏距离，用于位置检查、拖动与测距。 | [editor-commands](core/map-placement.js#L15) ×2、[editor-inspector](editor/editor-inspector.js#L280) ×2、[drawing-interaction](editor/drawing-interaction.js#L31) ×1、[editor-measure](editor/editor-measure.js#L20) ×1、[editor-selection](core/map-placement.js#L52) ×1、[editor-overlay](paint/editor-overlay.js#L45) ×1、[network-overlay](paint/network-overlay.js#L50) ×1 |
| [`NetworkAnalysis.key`](core/route-rules.js#L5) | 9 | 4 | 将无向边规范化为较小编号与较大编号组成的键。 | [editor-commands](core/map-commands.js#L12) ×4、[network-overlay](paint/network-overlay.js#L37) ×3、[editor-inspector](editor/editor-inspector.js#L289) ×1、[editor-network](editor/editor-network.js#L322) ×1 |
| [`AtlasEditor.ids`](core/map-selection.js#L10) | 6 | 4 | 从单选或多选取出星系编号，其他类型返回空数组。 | [editor-interaction](editor/editor-interaction.js#L25) ×3、[drawing-inspector](editor/drawing-inspector.js#L275) ×1、[editor-drawing](editor/editor-drawing.js#L107) ×1、[editor](editor/editor.js#L64) ×1 |
| [`clampOrbit`](star-system.js#L96) | 6 | 3 | 将轨道值限制在给定边界。 | [system-interaction](system-interaction.js#L14) ×4、[star-system](star-system.js#L113) ×1、[system-editor](system-editor.js#L201) ×1 |
| [`AtlasEditor.route`](core/map-selection.js#L6) | 5 | 4 | 构造有序端点的航线选区。 | [editor-commands](core/map-commands.js#L38) ×2、[editor-inspector](editor/editor-inspector.js#L279) ×1、[editor-interaction](editor/editor-interaction.js#L185) ×1、[editor-network](editor/editor-network.js#L74) ×1 |
| [`AtlasEditor.checkPosition`](core/map-placement.js#L8) | 5 | 3 | 校验越界、重合与近距离，区分错误和警告。 | [editor-interaction](editor/editor-interaction.js#L120) ×3、[editor-commands](core/map-commands.js#L108) ×1、[editor-inspector](editor/editor-inspector.js#L68) ×1 |
| [`orbitNumber`](star-system.js#L149) | 5 | 4 | 生成轨道序号，影响自动命名及重名校验。 | [system-profile](system-profile.js#L158) ×2、[map-validator](core/map-validator.js#L43) ×1、[star-system](star-system.js#L62) ×1、[system-editor](system-editor.js#L158) ×1 |
| [`orbitGaps`](star-system.js#L56) | 5 | 3 | 枚举可放置天体的轨道间隙。 | [star-system](star-system.js#L41) ×3、[system-editor](system-editor.js#L114) ×1、[system-profile](system-profile.js#L141) ×1 |
| [`fitsGap`](star-system.js#L75) | 5 | 3 | 判断指定轨道或环带能否放入间隙。 | [star-system](star-system.js#L125) ×2、[system-editor](system-editor.js#L117) ×2、[system-profile](system-profile.js#L141) ×1 |
| [`NetworkAnalysis.analyze`](core/network-analysis.js#L34) | 4 | 4 | 共享连通性与关键节点分析结果。图对象身份决定缓存命中。 | [editor-inspector](editor/editor-inspector.js#L236) ×1、[editor-network](editor/editor-network.js#L7) ×1、[editor-selection](editor/editor-selection.js#L15) ×1、[network-overlay](paint/network-overlay.js#L56) ×1 |
| [`AtlasEditor.bounds`](core/spatial-geometry.js#L6) | 4 | 3 | 计算点集外接矩形，框选与区域成员共用。 | [editor-interaction](editor/editor-interaction.js#L30) ×2、[drawing-geometry](core/drawing-geometry.js#L104) ×1、[editor-inspector](editor/editor-inspector.js#L162) ×1 |
| [`AtlasEditor.normalizeSelection`](core/map-selection.js#L16) | 4 | 3 | 去重、过滤无效编号、排序并归一为单选、多选或空。 | [editor-interaction](editor/editor-interaction.js#L32) ×2、[drawing-inspector](editor/drawing-inspector.js#L218) ×1、[editor-selection](core/map-commands.js#L162) ×1 |
| [`AtlasEditor.prepareMove`](core/map-placement.js#L23) | 3 | 3 | 预建空间索引并返回整组移动检查函数。 | [editor-inspector](editor/editor-inspector.js#L184) ×1、[editor-interaction](editor/editor-interaction.js#L26) ×1、[editor-selection](core/map-commands.js#L134) ×1 |
| [`validateSystemBodies`](core/map-validator.js#L1) | 3 | 3 | 校验并规范化天体字段、轨道及显示名称。 | [editor-commands](core/map-commands.js#L93) ×1、[map-validator](core/map-validator.js#L127) ×1、[system-editor](system-editor.js#L75) ×1 |
| [`SystemNode.fromRecord`](star-system.js#L271) | 3 | 3 | 从已有记录或生成输入恢复星图节点。 | [map-document](core/map-document.js#L69) ×1、[galaxy-generator](galaxy-generator.js#L66) ×1、[legacy-export](migration/legacy-export.js#L12) ×1 |

<a id="func3"></a>

### 3.3 应用、文档与路由

| 函数与定义 | 调用点 | 文件数 | 约定或用途 | 各文件调用点数 |
|---|---:|---:|---|---|
| [`Atlas.message`](core/map-state.js#L21) | 14 | 6 | 展示短时全局消息，重置旧计时器。 | [file-menu](files/file-menu.js#L11) ×5、[save-library](files/save-library.js#L92) ×5、[application](core/application.js#L29) ×1、[map-state](core/map-state.js#L47) ×1、[drawing-export](editor/drawing-export.js#L81) ×1、[editor-network](editor/editor-network.js#L204) ×1 |
| [`Atlas.status`](core/map-state.js#L14) | 11 | 7 | 根据 pending、dirty 和 locallySaved 更新文档提示。 | [save-library](files/save-library.js#L91) ×3、[file-dialog](files/file-dialog.js#L35) ×2、[system-editor](system-editor.js#L39) ×2、[map-state](core/map-state.js#L45) ×1、[router](core/router.js#L61) ×1、[editor-drawing](editor/editor-drawing.js#L22) ×1、[editor](editor/editor.js#L44) ×1 |
| [`Atlas.href`](core/router.js#L14) | 7 | 4 | 合并参数并生成 Hash，跨星系时清掉旧天体编号。 | [router](core/router.js#L33) ×4、[editor-inspector](editor/editor-inspector.js#L284) ×1、[overview](overview.js#L6) ×1、[system](system.js#L15) ×1 |
| [`Atlas.parse`](core/router.js#L27) | 5 | 3 | 解析视图名和查询参数，对未知视图回退。 | [router](core/router.js#L33) ×3、[application](core/application.js#L8) ×1、[system](system.js#L29) ×1 |
| [`Atlas.update`](core/router.js#L32) | 5 | 3 | 更新当前历史项和导航链接。 | [system](system.js#L20) ×3、[app](app.js#L71) ×1、[router](core/router.js#L56) ×1 |
| [`Atlas.replace`](files/file-menu.js#L20) | 5 | 3 | 在替换文档前检查未保存修改，可附带版本复核。 | [file-menu](files/file-menu.js#L55) ×3、[save-library](files/save-library.js#L188) ×1、[overview](overview.js#L29) ×1 |
| [`Atlas.guard`](core/map-state.js#L29) | 4 | 3 | 处理忙碌、文件对话框和当前视图的操作保护。 | [router](core/router.js#L80) ×2、[file-menu](files/file-menu.js#L152) ×1、[system](system.js#L238) ×1 |
| [`Atlas.show`](core/router.js#L43) | 4 | 3 | 卸载旧视图、切换样式、克隆模板并挂载新视图。 | [router](core/router.js#L69) ×2、[map-state](core/map-state.js#L52) ×1、[system](system.js#L29) ×1 |
| [`Atlas.go`](core/router.js#L64) | 4 | 3 | 新增浏览器历史项并切换视图。 | [system](system.js#L249) ×2、[router](core/router.js#L80) ×1、[editor-inspector](editor/editor-inspector.js#L284) ×1 |
| [`doc.execute`](core/map-document.js#L103) | 3 | 3 | 统一分派文档命令，更新历史与修订。与 editor.execute 分属两层。 | [editor](editor/editor.js#L99) ×1、[file-menu](files/file-menu.js#L84) ×1、[system-editor](system-editor.js#L285) ×1 |
| [`doc.exportJSON`](core/map-document.js#L78) | 3 | 3 | 选择存档版本并序列化，供文件下载、大小检查和本机快照使用。 | [map-document](core/map-document.js#L140) ×1、[map-io](files/map-io.js#L79) ×1、[save-library](files/save-library.js#L75) ×1 |
| [`MapIO.download`](files/map-io.js#L82) | 3 | 3 | 从文档生成 JSON 下载，标记导出由文件菜单处理。注意链接点击与文件落盘的区别。 | [file-menu](files/file-menu.js#L10) ×1、[save-library](files/save-library.js#L169) ×1、[legacy-export](migration/legacy-export.js#L35) ×1 |

<a id="func4"></a>

### 3.4 绘制与几何

| 函数与定义 | 调用点 | 文件数 | 约定或用途 | 各文件调用点数 |
|---|---:|---:|---|---|
| [`Drawing.point`](core/drawing-commands.js#L16) | 7 | 4 | 把标注锚点换算为实际位置，支持处于移动预览的绑定星系。 | [drawing-interaction](editor/drawing-interaction.js#L64) ×3、[drawing-inspector](editor/drawing-inspector.js#L103) ×2、[drawing-overlay](paint/drawing-overlay.js#L27) ×1、[drawing-renderer](paint/drawing-renderer.js#L8) ×1 |
| [`addRadialGradient`](paint/svg.js#L8) | 6 | 3 | 在 defs 中创建径向渐变并返回可用作填充的 URL。 | [star-art](paint/star-art.js#L36) ×3、[body-art](paint/body-art.js#L11) ×2、[map-export](paint/map-export.js#L19) ×1 |
| [`DrawingGeometry.problem`](core/drawing-geometry.js#L51) | 5 | 3 | 返回区域几何的校验问题，供交互反馈与提交检查。 | [drawing-interaction](editor/drawing-interaction.js#L10) ×3、[drawing-commands](core/drawing-commands.js#L58) ×1、[drawing-inspector](editor/drawing-inspector.js#L185) ×1 |
| [`createStarMap`](paint/star-map.js#L63) | 4 | 4 | 创建绘图函数，绘制后再返回带资源释放能力的标签布局函数。 | [app](app.js#L24) ×1、[overview](overview.js#L11) ×1、[editor-overlay](paint/editor-overlay.js#L22) ×1、[map-export](paint/map-export.js#L25) ×1 |
| [`createMapViewport`](paint/map-viewport.js#L1) | 3 | 3 | 建立视口与事件处理，返回带定位和取消方法的边界设置函数。 | [app](app.js#L12) ×1、[editor](editor/editor.js#L21) ×1、[overview](overview.js#L15) ×1 |
| [`MapGrid.defaults`](paint/map-grid.js#L2) | 3 | 3 | 创建独立的网格配置，避免跨视图共享修改。 | [drawing-export](editor/drawing-export.js#L1) ×1、[drawing-inspector](editor/drawing-inspector.js#L266) ×1、[editor-drawing](editor/editor-drawing.js#L5) ×1 |
| [`orbitProjection`](paint/system-map.js#L1) | 3 | 3 | 同时提供距离投影和反算，显示与拖动需一致。 | [system-map](paint/system-map.js#L71) ×1、[system-interaction](system-interaction.js#L37) ×1、[system](system.js#L211) ×1 |
| [`drawBeltMarker`](paint/system-map.js#L39) | 3 | 3 | 更新环带标记，供初绘与拖动预览使用。 | [system-map](paint/system-map.js#L85) ×1、[system-interaction](system-interaction.js#L64) ×1、[system](system.js#L213) ×1 |
### 高频局部函数与间接复用

| 位置 | 已核对的调用点 | 解读 |
|---|---:|---|
| [system-editor 的 $](system-editor.js#L2) / [system 的 $](system.js#L2) / [规划器 el](app.js#L2) | 56 / 45 / 32 | 与 AtlasEditor.el 的实现接近，分别定义。它们说明控件 ID 是重要契约，机械合并成一个全局函数帮助有限。 |
| [system 的 element](ui/dom.js#L6) | 17 | 参数顺序是 tag、text、parent。编辑器的 element 以 parent 开头，替换时需调整参数。 |
| [fileDialog 的 make](ui/dom.js#L6) | 12 + 6 | 自身 12 处，[存档库](files/save-library.js#L146) 通过 content 回调参数复用 6 处。 |
| [制图面板 action](editor/drawing-inspector.js#L39) | 17 | 把按钮和 guard 包装在一起。这里的 17 个调用点不会再次计入 inspector.button 的直接调用数。 |
| [星图 svg](paint/star-map.js#L72) | 14 | 封装默认父节点后委托给 addSvg。改 addSvg 会间接影响这些绘制点。 |
| [制图校验 requireValid](core/drawing-commands.js#L21) | 16 | 文件内部集中处理校验失败，建议保留制图领域的错误消息。 |
| [星系表单 field](system-editor.js#L86) | 12 | 负责表单值同步，与制图面板生成输入控件的同名函数职责不同。 |

### 调用少但不能忽略的接口

- [createStarMap](paint/star-map.js#L63) 返回 render，render 再返回带 viewChanged、dispose、art、grid 的布局函数。改为普通对象会影响概览、规划器、编辑器与导出四个使用方。
- [MapDocument.execute](core/map-document.js#L103) 的三个直接提交处分别是地图编辑器、地图属性表单和星系编辑器。地图编辑器内部还有一层 editor.execute，制图又通过 ctx.execute 转发。不能只统计 doc.execute 就判断某个命令很少被使用。
- [NetworkAnalysis](core/network-analysis.js#L2) 的部分方法通过 [`NetworkAnalysis[task]`](editor/network-worker.js#L9) 动态选择。重命名时要连同任务字符串、参数顺序、消息结果与错误分支一起改。
- [MapHistory.commit](core/map-history.js#L12) 只在文档内部集中维护历史。使用点少有助于保持历史一致，应继续通过文档提交。

<a id="changes"></a>

## 四、重复实现与重构顺序

| 顺序 | 具体问题与取舍 | 建议改法 | 验收依据 |
|---|---|---|---|
| 1 | 自动天体名称参与显示与唯一性校验。[普通星系改名](core/map-commands.js#L115) 可能绕过 [天体校验](core/map-validator.js#L43)。 | 先提取最终显示名称和重名检查，让 updateStar、updateSystem 与导入使用同一规则。 | 复现上篇 New I 案例。失败时历史、实体不变，修正后能存取。 |
| 2 | 下载请求和保存状态相互绑定。文件下载、本机快照与编辑前预检各自计算体积。 | 分开构造可写入内容、发起下载、确认保存三个步骤。一次操作共享相同的序列化结果与修订号。 | 测取消后再次替换、大小临界值、跨标签冲突、中文 JSON 往返。 |
| 3 | 无向边键在 [网络分析](core/network-analysis.js#L5)、[校验器](core/map-validator.js#L135) 和 [编辑叠层](paint/editor-overlay.js#L27) 重复。 | 第七期已提取 [RouteRules.key](core/route-rules.js#L5)，迁移页只加载航线规则。 | a–b 与 b–a 键一致，重复边被拒绝，原始边顺序可撤销恢复。 |
| 4 | element、button、stats 的调用分别集中于四个面板文件。调用时目前需要先拿到 inspector。 | 先将无状态的 element、button 提取到编辑器 UI 工具，stats 显式传入容器。guard、confirm 仍保留与草稿及模态框相关的上下文。 | 属性、制图、测量、网络面板均能创建、确认及取消操作，按钮不会意外提交表单。 |
| 5 | 框选和区域成员已共享 SpatialGeometry。 [视口定位](paint/map-viewport.js#L99) 也单独扫描边界。 | 已移除编辑器旧入口。视口单点缩放和空数组处理继续由视口负责。 | 测空集、反向框选、边界点、凹区域和单点定位。 |
| 6 | [默认加载](files/map-io.js#L44) 和 [存档库](files/save-library.js#L129) 各自拼接内置文件 URL、请求并检查体积。 | 复用单文件读取函数。默认入口继续跳过坏文件，用户点选时仍显示具体失败原因。 | 项目子路径下验证含空格、中文、百分号的名称，损坏文件、空索引、有效后备和显式种子。 |

**推荐保留的边界**。星图与星系详情的 guard 各自处理不同草稿。图算法和区域几何虽都涉及距离，但使用的坐标与约束不同。优先共享稳定的数据规则，界面工作流按各自的确认、取消和焦点行为维护。

### 修改类型与最小回归范围

| 变更 | 先运行的 Node 测试文件 | 还需人工检查 |
|---|---|---|
| 实体、种子、轨道、档案 | system-profile.test.js、paint/star-art.test.js、editor/editor.test.js | 重复生成、轨道拖动、改名、重开档案 |
| 文档、命令、选区 | editor/editor.test.js、editor/batch.test.js、editor/drawing.test.js | 撤销分支、批量删除、标注解绑、焦点 |
| 网络与 Worker | editor/network-analysis.test.js、editor/batch.test.js | 快速切图、取消计算、过期结果、路径与范围 |
| SVG、标签、制图导出 | paint/star-art.test.js、editor/drawing.test.js | 源码服务打开 editor/drawing-export.test.html，核对缩放、隐藏图层和图片 |
| 文件、路由与发布 | editor/editor.test.js、editor/batch.test.js | 按 [AGENTS.md](AGENTS.md) 在项目子路径测试两类索引、个人副本、替换确认及前进后退 |

各测试可用 `node --test <文件路径>` 单独运行，完整检查用 `node --test`。表中人工检查是后续修改时的验收建议。本篇为静态审阅，未执行浏览器交互、运行时调用跟踪或新一轮性能基准。
