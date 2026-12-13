# Astral Atlas 星图编辑使用说明书
# Star Map Editor User Guide

本指南按操作步骤中英对照。**粗体中文**对应实际界面，箭头表示依次点击。  
Each step appears in Chinese and English. **Bold Chinese labels** match the interface. Follow the arrows in order.

**离开前请保存。** 按 `Ctrl+S` 保存本机副本，按 `Ctrl+Shift+E` 导出 JSON。仅当有未保存修改时才需要确认已取得文件。下载取消时选「尚未保存」。<br>
**Save before leaving.** Press `Ctrl+S` to save in this browser or `Ctrl+Shift+E` to export JSON. For unsaved edits, confirm only after checking the file. Choose **尚未保存** if the download was cancelled.

[快速上手 Quick start](#start) · [文件 Files](#files) · [地图操作 Navigation](#view) · [星系与航线 Systems and routes](#stars) · [批量编辑 Groups](#groups) · [网络 Network](#network) · [制图 Cartography](#drawing) · [图片导出 Export](#export) · [排错 Troubleshooting](#help)

<a id="start"></a>

## 1. 快速上手 · Make your first map

从首页右上角进入 **星图编辑**。本地运行时，在项目根目录执行 `python -m http.server 8000 --bind 127.0.0.1`，再打开 [AT-01 练习星图](http://127.0.0.1:8000/index.html?seed=AT-01&count=80#editor)。  
Choose **星图编辑** at the top right of the home page. To run locally, use the command above in the project root, then open the [AT-01 practice map](http://127.0.0.1:8000/index.html?seed=AT-01&count=80#editor).

### 练习：绘制苍海联邦 · Exercise — Map the Azure Federation

| 步骤 | 中文 | English |
|---|---|---|
| 1 | **文件 → 生成新星域**，种子填 `AT-01`，数量填 `80`。已有该星图可跳过。 | In **文件 → 生成新星域**, generate 80 systems with seed `AT-01`. Skip this if already open. |
| 2 | 按 `B`，拖框选中几个相邻星系。打开 **属性 → 生成区域**。 | Press `B` and drag around a few nearby systems. Choose **属性 → 生成区域**. |
| 3 | 留白设为 20，检查额外包含的星系。命名为「苍海联邦」，选择蓝色填充，点击 **创建区域**。 | Set padding to 20 and check for extra systems inside the outline. Name it “Azure Federation”, choose a blue fill and click **创建区域**. |
| 4 | 切回 **属性**，按 `V` 选中区内一颗星系。点击 **创建绑定文字**，输入「联邦首都」，点击 **创建文字**。 | Return to **属性**, press `V` and select a system inside the region. Choose **创建绑定文字**, enter “Federal capital” and click **创建文字**. |
| 5 | 回到 **属性**，拖动首都。文字应跟随星系，边界保持不动。按 `Ctrl+Z` 撤销这次移动。 | Back in **属性**, drag the capital. Its label follows while the border stays put. Press `Ctrl+Z` to undo the move. |
| 6 | 打开 **银河系全图** 检查效果。按 `Ctrl+Shift+E` 保存 JSON，再从 **文件 → 导出星图图片** 导出 PNG。 | Review the map in **银河系全图**. Save JSON with `Ctrl+Shift+E`, then export a PNG through **文件 → 导出星图图片**. |

<a id="files"></a>

## 2. 新建、保存与恢复 · Create, save and reopen

同一页面内的四个顶部标签共享当前星图。**银河系全图**显示制图成果，**星域**用于规划航线，**恒星系**查看单个星系详情，**星图编辑**修改地图。  
The four tabs share the current map within the page. **银河系全图** shows the illustrated overview, **星域** plans routes, **恒星系** shows system details and **星图编辑** edits the map.

| 文件菜单 · File menu | 中文 | English |
|---|---|---|
| **新建空白星图** | 从空白画布开始，默认 960 × 610。按 `S` 放置第一颗星系。 | Start with an empty canvas, 960 × 610 by default. Press `S` to place the first system. |
| **生成新星域** | 输入种子和 1–1000 个星系。相同参数可重现初始布局，手动修改需从存档恢复。 | Enter a seed and 1–1,000 systems. The same inputs reproduce the starting layout. Load a save to recover edits. |
| **地图属性** | 修改地图名称和说明。 | Edit the map name and description. |
| **保存本机副本** · `Ctrl+S` | 首次命名，之后更新当前副本。 | Name the first copy, then update it in place. |
| **另存为** · `Ctrl+Shift+S` | 新建并切换到独立副本。 | Create a new copy and switch to it. |
| **导出 JSON** · `Ctrl+Shift+E` | 下载可继续编辑的文件，适合备份、分享和跨设备使用。 | Download an editable file for backups, sharing or transfer to another device. |
| **导入 JSON** · `Ctrl+O` | 选文件，检查预览，再点 **载入星图**。 | Choose a file, review the preview and click **载入星图** to load it. |
| **存档库** | 在当前浏览器保存、打开、复制、覆盖、下载或删除本机副本。 | Save, open, duplicate, overwrite, download or delete local copies in this browser. |
| **导出星图图片** | 生成展示用 PNG 或 SVG。保留 JSON 以便以后继续编辑。 | Create a PNG or SVG for display. Keep the JSON for future editing. |

### 本机存档 · Browser library

1. **文件 → 保存本机副本**。再次按 `Ctrl+S` 更新当前副本。另存为、打开或确认覆盖其他副本后，保存目标随之切换。悬停在状态文字上可查看目标。<br>
   Press `Ctrl+S` again to update the current copy. Save As, opening a copy or confirming an overwrite changes the save target. Hover over the status to check it.
2. 恢复时进入 **存档库 → 本机副本**，找到目标，点击 **打开 → 确认载入**。内置地图只读，可另存副本。  
   In **存档库 → 本机副本**, find the copy and choose **打开 → 确认载入**. Built-in maps are read-only. Save a separate copy to keep changes.
3. 本机副本保存在浏览器的站点数据中。更换浏览器、域名或端口可能看不到原副本，清除站点数据会删除它们。重要地图请另存 JSON。  
   Copies live in browser site data. A different browser, host or port may show a different library. Clearing site data removes copies. Keep a JSON backup of important maps.

导入支持 V1–V5，最大 32 MiB。基础地图导出为 V3，含星系备注时为 V4，含文字、区域或自定义图层配置时为 V5。载入另一张地图会替换当前内容并清空撤销记录。  
Imports accept V1–V5 files up to 32 MiB. Exports use V3 for basic maps, V4 for notes and V5 for annotations, regions or custom layer settings. Loading another map replaces the current one and clears undo history.

<a id="view"></a>

## 3. 工作区与快捷键 · Workspace and shortcuts

左侧选工具，中央操作星图，右侧切换 **属性 / 网络 / 制图**。底部显示坐标、缩放和操作提示。窄屏工具栏横排，面板移至底部，可收起以扩大画布。  
Pick tools on the left, edit in the center and switch between **属性** (Properties), **网络** (Network) and **制图** (Cartography) on the right. The status bar shows coordinates, zoom and hints. On narrow screens the toolbar runs horizontally and the bottom panel collapses for more space.

快捷键在画布上使用。先退出输入框或对话框。Mac 可用 `Cmd` 代替 `Ctrl`。  
Use shortcuts with the canvas active. Leave text fields and dialogs first. On Mac, use `Cmd` in place of `Ctrl`.

| 按键 · Key | 中文 | English |
|---|---|---|
| `V` | 选择。点空白取消选择，拖空白平移 | Select. Click empty space to deselect or drag it to pan |
| `H` / 按住 · hold `Space` | 平移 / 临时平移 | Pan / temporarily pan |
| 滚轮 · Wheel / **＋ −** | 缩放 | Zoom |
| `F` / `0` | 居中所选 / 查看全图 | Center selection / fit the whole map |
| `Ctrl+K` | 按名称或编号搜索，如 `#0`。上下键选结果，回车定位 | Search by name or ID such as `#0`. Use arrows and Enter to locate a result |
| `S` / `L` / `B` | 添加星系 / 连线 / 框选 | Add system / draw route / box-select |
| `A` / `M` | 自动连线 / 测距 | Suggest routes / measure |
| `T` / `P` | 文字 / 多边形 | Text / polygon |
| `G` / `Shift+G` | 切换网格 / 切换吸附 | Toggle grid / toggle snapping |
| `Delete` / `Esc` | 删除所选 / 取消操作 | Delete selection / cancel operation |
| `Ctrl+Z` | 撤销 | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | 重做 | Redo |
| `Ctrl+Shift+E` | 导出 JSON | Export JSON |

最多保留最近 50 次编辑。一次拖动或批量应用算一步。撤销后提交新修改会清空重做记录。  
History retains up to 50 edits. Each drag or batch application counts as one step. A new edit after undo clears redo history.

<a id="stars"></a>

## 4. 恒星系与航线 · Systems and routes

**添加星系**　按 `S` 点击空白处，输入星域内唯一的名称，核对 X、Y，点击 **创建恒星系**。新星系初始没有航线。  
**Add a system.** Press `S`, click empty space, enter a unique name, check X and Y and click **创建恒星系**. The new system starts without routes.

**修改星系**　按 `V` 选中星系，在 **属性** 编辑名称、坐标和备注（最多 2,000 字符）。点 **应用修改** 一次提交，或点 **放弃修改** 恢复。  
**Edit a system.** Press `V`, select the system and edit its name, coordinates and notes (up to 2,000 characters) under **属性**. Click **应用修改** to commit them together or **放弃修改** to revert the form.

**移动**　拖动星系，航线和绑定文字会跟随。左上角为原点，X 向右、Y 向下，数值为地图单位。越界或中心完全重合会被拒绝，距离小于 30 时会提示。移动保留行星和设施。  
**Move.** Drag a system to move its routes and attached labels with it. Coordinates are in map units from the top left, increasing rightward and downward. Out-of-bounds or identical positions are rejected. A separation below 30 triggers a warning. Planets and facilities are preserved.

**连线**　按 `L` 依次点击两颗星系。再次点起点或按 `Esc` 取消。航线双向，不允许自连或重复。交叉处难以选中时，从端点的 **直连航线** 列表选择。  
**Connect.** Press `L` and click two systems in sequence. Click the first again or press `Esc` to cancel. Routes are bidirectional. Self-links and duplicates are blocked. At crossings, pick the exact route from an endpoint’s **直连航线** list.

**删除**　选中星系或航线，按 `Delete`，检查影响后确认。删除星系会移除其全部直连航线。可以删除最后一个星系，再用 `S` 重新开始。  
**Delete.** Select a system or route, press `Delete`, review the impact and confirm. Deleting a system removes all its incident routes. You can delete the last system and start again with `S`.

<a id="groups"></a>

## 5. 批量编辑 · Edit multiple systems

1. 按 `B` 拖框，中心落入框内的星系会被选中。重新框选会替换选择。按住 `Shift` 拖框可追加，触屏可用 **追加**。选择模式下按住 `Shift` 点击单颗星系可加入或移出。  
   Press `B` and drag a box around system centers. A new box replaces the selection. Hold `Shift` or use **追加** on touchscreens to add a box. In selection mode, Shift-click a system to toggle membership.
2. 按 `V` 拖动任一已选成员，或在 **属性 → 整体移动** 输入 ΔX、ΔY，点击 **应用偏移**。例如 `20, -10` 表示向右 20、向上 10。  
   Press `V` and drag a selected member, or enter ΔX and ΔY under **属性 → 整体移动** and click **应用偏移**. For example, `20, -10` moves the group 20 right and 10 up.
3. 选择 **追加备注 / 覆盖备注 / 清空备注**，再点 **应用备注**。覆盖会替换各成员原有的不同内容。  
   Choose **追加备注** (append), **覆盖备注** (replace) or **清空备注** (clear), then **应用备注**. Replace overwrites each member’s individual notes.
4. 批量删除前检查内部航线、对外航线及断开影响。确认后可一次撤销整组删除。  
   Check internal routes, external links and possible splits before deleting. One undo restores the entire group.

<a id="network"></a>

## 6. 网络检查与自动连接 · Analyze and connect the network

在 **网络** 中点击 **检查星图**。查看哪些星系可以互达，打开高亮定位孤立星系、叶节点、枢纽、关键航线和关键星系。删除关键航线或关键星系会把原本互通的网络分开。这里的连通区域按航线划分，与手绘区域无关。  
Under **网络**, click **检查星图**. Inspect reachable groups and highlight isolated systems, leaves, hubs, bridges and articulation points. Removing a bridge or articulation point splits a connected group. These groups depend on routes, independently of drawn borders.

**测距**　按 `M` 依次点击两点测直线距离。选两颗星系时，可比较直线距离、最少跳数和相应路径长度。需要直连时，点击 **创建直连航线**，检查预览后点 **确认添加**。  
**Measure.** Press `M` and click two points for straight-line distance. With two systems, compare direct distance with the fewest hops and the length of that path. To add a direct link, click **创建直连航线**, review the preview and choose **确认添加**.

**自动连接**　先选一颗星系，按 `A`，检查 **作用范围**。要处理全图，请明确选择 **整张星图**。  
**Automatic connections.** Select one system, press `A` and check **作用范围** (scope). Choose **整张星图** explicitly for the whole map.

| 连接策略 · Strategy | 中文 | English |
|---|---|---|
| **最近邻连接** | 连接最近的 1–20 个尚未直连的星系。 | Add links to the nearest 1–20 systems without an existing direct link. |
| **范围连接** | 连接指定半径内的星系，含边界。 | Connect systems within the radius, including its boundary. |
| **自动补全** | 从目标连接最近的其他连通区域。全图模式用最少的新航线连通各部分，并最小化新增总长度。 | Connect the target to the nearest separate component. Whole-map mode joins all components with the fewest new links and minimum added length. |
| **最小生成树** | 仅全图可用。补齐几何最小生成树缺少的边，已连通时也可能增加航线。 | Whole map only. Add missing edges of the geometric minimum spanning tree, even if the network is already connected. |

点击 **生成预览**，检查新增数量和走向，再点 **确认添加**。原航线保留，整批可一次撤销。超过 500 条需额外确认，超过 5,000 条请缩小范围。  
Click **生成预览**, check the count and placement, then click **确认添加**. Existing routes remain. Undo reverses the batch in one step. More than 500 additions require extra confirmation. Reduce the scope above 5,000.

**保留连通性**　删除关键航线时选择 **寻找替代航线 → 确认替换**，需要分割网络时选 **仍然断开**。删除关键星系时可用 **预览重新连接 → 确认删除并重连**。  
**Preserve connectivity.** When removing a bridge, use **寻找替代航线 → 确认替换** to replace it, or **仍然断开** to allow the split. For a critical system, use **预览重新连接 → 确认删除并重连** to reconnect the remaining groups.

<a id="drawing"></a>

## 7. 制图 · Cartography

打开 **制图** 后，用 `V` 选择和拖动文字或区域。切回 **属性** 或 **网络** 可穿过图形选择星系和航线。制图内容显示在编辑器与银河系全图中，不影响寻路。  
Open **制图** and use `V` to select and drag text or regions. Switch to **属性** or **网络** to select systems and routes through artwork. Drawings appear in the editor and overview without affecting routing.

### 7.1 图层与对象 · Layers and objects

- 在 **图层与对象** 点击图层名以设为活动图层，展开后点击对象名定位。默认有 **地名标注** 和 **区域标记**。用 **＋ 新建图层** 添加图层，每层都可容纳文字和区域。  
  Click a layer name in **图层与对象** to activate it. Expand the list and click an object to locate it. The default layers are place labels and regions. Use **＋ 新建图层** to add layers. Each can hold both text and regions.
- 眼睛图标切换可见性，隐藏内容不导出。锁定后仍可查看和导出，修改前要解锁。用 **所属图层** 移动对象，用上下箭头排序。区域始终在航线下方，标注在星系名称上方。  
  The eye toggles visibility. Hidden content is excluded from export. Locked content remains visible and exportable. Unlock it to edit. Move objects with **所属图层** and reorder with arrows. Regions stay below routes and annotations above system names.
- 可改名或复制图层。删除时选择转移或删除所属对象。最后一个图层只能清空。  
  Rename or duplicate layers as needed. When deleting one, move or remove its contents. The last layer can only be emptied.

### 7.2 文字与星系绑定 · Text and anchored labels

1. 按 `T`，点击放置位置，输入 1–500 个字符，可换行。选择预设或调整字号、粗细、对齐、颜色、描边、不透明度和旋转，点击 **创建文字**。  
   Press `T`, click the anchor position and enter 1–500 characters across one or more lines. Choose a preset or edit size, weight, alignment, color, outline, opacity and rotation. Click **创建文字**.
2. 选中文字，点击 **绑定星系** 再点目标星系。也可从星系 **属性 → 创建绑定文字** 开始。拖动绑定文字只改变相对偏移。**解除绑定** 会保留当前绝对位置。  
   Select text, click **绑定星系** and pick a system. Alternatively, start from the system’s **属性 → 创建绑定文字**. Dragging an attached label changes its offset. **解除绑定** detaches it in place.
3. 删除星系时，绑定文字默认留在原地并解除绑定。可选择同时删除未锁定的文字。锁定图层的文字会保留。撤销可恢复绑定。  
   Deleting a system detaches its labels in place by default. You can also delete unlocked labels. Locked labels stay. Undo restores the bindings.

### 7.3 绘制与修改区域 · Draw and reshape regions

**手绘**　按 `P` 依次点击顶点。按 `Backspace` 退一步，按 `Esc` 取消。点回起点、双击或按 `Enter` 闭合。设置名称、填充、边框和名称显示，点击 **创建区域**。不透明度范围为 0–1，20% 填 `0.2`。  
**Draw by hand.** Press `P` and click each vertex. Use `Backspace` to remove the last point or `Esc` to cancel. Click the starting point, double-click or press `Enter` to close. Set the name, fill, border and label visibility, then click **创建区域**. Opacity runs from 0 to 1. Enter `0.2` for 20%.

使用 3–1,000 个不同的地图内顶点，围出有面积的轮廓。允许凹形和不同区域重叠。同一轮廓不能自交、折返重叠或让不相邻的边接触。  
Use 3–1,000 distinct points inside the map to enclose a nonzero area. Concave shapes and overlapping regions are allowed. A single outline cannot cross itself, double back or have nonadjacent edges touch.

**从星系生成**　框选后点 **生成区域** 或 **制图 → 框选生成区域**。调整 **边界留白**（0–200，默认 20）。凸包会包住最外侧星系，也可能包含未选星系，创建前请检查预览。单颗、两颗或全部共线时须使用正留白。  
**Generate from systems.** Box-select systems and click **生成区域** or **制图 → 框选生成区域**. Set **边界留白** (padding, 0–200, default 20). The convex hull encloses the outermost systems and may include unselected ones. Check the preview before creating it. Use positive padding for one, two or collinear systems.

**修改轮廓**　双击区域或点 **编辑顶点**。拖实心点移动顶点，点边中点插入，选中顶点按 `Delete` 删除。精调时填写 **顶点 X / 顶点 Y** 并应用。拖动区域内部整体移动，拖动区域名称只调整名称位置。  
**Reshape.** Double-click the region or choose **编辑顶点**. Drag solid handles to move vertices, click edge midpoints to insert and press `Delete` on a selected vertex to remove it. For precision, edit **顶点 X / 顶点 Y** and apply. Drag the interior to move the region or its name to move only the label.

**反向选择**　查看面积、周长、星系数及内外航线数。点 **选择区域内星系** 返回星系操作。中心在边界上的星系计入。之后移动星系不会重算轮廓。  
**Select by region.** Review area, perimeter, system count and internal and external routes. Click **选择区域内星系** to work with the enclosed systems. Centers on the boundary count as inside. Moving systems later leaves the outline unchanged.

### 7.4 网格与吸附 · Grid and snapping

在 **制图 → 网格设置** 设置间距（1–1,000，默认 20）、主网格、坐标数字、颜色和不透明度。按 `G` 显示网格，`Shift+G` 独立开关吸附，按住 `Alt` 暂停吸附。<br>
In **制图 → 网格设置**, set spacing (1–1,000, default 20), major lines, coordinate numbers, color and opacity. Press `G` to toggle the grid, `Shift+G` to toggle snapping independently and hold `Alt` to bypass snapping.

吸附适用于文字和多边形顶点。整体移动区域以首顶点为准。星系、框选、连线、测距及手动输入的坐标不受影响。网格设置只在当前会话保留。  
Snapping affects text and polygon vertices. Whole regions snap by their first vertex. Systems, selection boxes, routes, measurements and typed coordinates remain unaffected. Grid preferences last for the current session.

<a id="export"></a>

## 8. 导出星图图片 · Export a map image

1. 应用修改。导出局部图时先平移、缩放到所需构图。点击 **文件 → 导出星图图片**。<br>
   Apply edits first. For a close-up, pan and zoom to frame the image. Choose **文件 → 导出星图图片**.
2. **完整星图** 使用地图原始范围。**当前视野** 保留打开窗口时的画布构图和宽高比，1× 对应画布的 CSS 像素尺寸。  
   **完整星图** uses the full map bounds. **当前视野** preserves the framing and aspect ratio at the time the dialog opens. At 1× it uses the canvas size in CSS pixels.
3. 选择 **PNG** 或 **SVG**。PNG 适合分享和印刷。SVG 可缩放并保留可编辑文字，接收设备字体不同可能导致字形差异。  
   Choose **PNG** for sharing or printing. **SVG** scales freely and keeps text editable. Lettering may vary with fonts on the receiving device.
4. 根据预览选择星空、透明背景、航线、星系、星系名称、文字标注、区域和网格。星系名称可选 **自动 / 尽量显示全部 / 隐藏**。网格默认关闭。填写文件名，点 **导出图片**。  
   Review the preview and choose the star field, transparency, routes, systems, names, annotations, regions and grid. Name density options are **自动** (automatic), **尽量显示全部** (show as many as possible) and **隐藏** (hide). The grid starts off. Enter a filename and click **导出图片**.

| 默认全图 PNG · Standard full-map PNG | 1× | 2× | 4× 默认 · default | 8× |
|---|---|---|---|---|
| 像素 · Pixels | 960 × 610 | 1,920 × 1,220 | 3,840 × 2,440 | 7,680 × 4,880 |

PNG 单边上限 8,192 像素，总计不超过 40,960,000 像素。导出不含隐藏图层、选中框、控制点、网络高亮、测距线或绘制草稿。导出图片后仍需保存可编辑星图。  
PNG limits are 8,192 pixels per side and 40,960,000 pixels total. Hidden layers, selection outlines, handles, network highlights, measurements and drafts are excluded. Save the editable map separately after exporting an image.

<a id="help"></a>

## 9. 常见问题 · Troubleshooting

| 现象 · Symptom | 处理办法 | What to do |
|---|---|---|
| 点不到文字或区域 · Cannot select artwork | 切到 **制图**，按 `V`，检查图层可见性和锁定状态，或直接从对象列表定位。 | Open **制图**, press `V`, check visibility and locks, or locate the object in the layer list. |
| 快捷键无反应 · Shortcuts inactive | 完成输入或关闭对话框，再点击画布。 | Finish typing or close the dialog, then click the canvas. |
| 区域无法完成 · Polygon rejected | 检查重复点、越界和交叉边。用 `Backspace` 退回错误点。生成区域时尝试增加留白。 | Check for duplicate points, out-of-bounds vertices and crossings. Backtrack with `Backspace`. For generated regions, increase padding. |
| 存档冲突 · Copy changed elsewhere | 先另存当前副本或导出 JSON，再刷新存档库核对版本。 | Save a separate copy or export JSON first, then refresh the library and compare versions. |
| 导入失败 · Import failed | 核对文件为星图 JSON、版本和大小符合要求。保留原文件，尝试上一次有效备份。 | Check the map JSON format, version and size. Keep the original and try the last valid backup. |
| PNG 导出失败 · PNG export failed | 降低倍率后重试，或改用 SVG。 | Retry at a lower scale or use SVG. |
