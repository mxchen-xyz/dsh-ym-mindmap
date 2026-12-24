# UI 设计参考：XMind 与其他思维导图产品

> 2026-12-23 · 用户：「设计感觉有些丑，XMIND 是这样吗？节点怎么创建的？看看其他类似项目的 UI 设计，学习下」
> 结论先：**XMind 不是「每个节点一个带边框卡片」的样子**。它是**根=填充色块，分支=彩色文字+序号，子级=纯文字，细肘形线**。
> 下面是从产品截屏/文档里总结的要点 + 我们 v2 预览怎么照做。
>
> **v3 更新**：预览的**示例内容已改用参考截图「rag」的那棵树**（取其中一部分：1. 项目背景 / 2. 解析 / 3. 检索 / 4. 稳定性），
> 并在 1.项目背景 下挂 📄 项目背景.md 文档卡、4.稳定性 下挂「稳定性评审」会话卡 —— 两种新节点形态各示范一次。

---

## 1. XMind 长什么样（参考截图）

用户给的 XMind 截图要点：

- **中心主题**：小号**蓝色填充圆角块**，白字（「面试」）。四周留白很大。
- **一级分支**：**彩色文字 + 序号**，如 `1. 项目背景`（橙/红）、`5. 网关`、`6. 资源`；**没有边框/底色**，只是有色文字。
- **更深层**：**纯黑文字**，无框，字号更小；只有文字。
- **连线**：**细线**（浅米色/灰），**肘形（elbow）** 或平缓曲线；从父的右侧出来，竖着分叉到各子。
- **方向**：整张图**向右展开**（逻辑图 / 向右树）；不是左右对称。
- **层级靠字号+缩进+线**表达，**不靠卡片**。
- 折叠按钮：节点旁的小圆（−/＋），通常 hover 才明显。
- XMind 还有：**格式面板**（右侧：结构/样式/文字/分支/画布）、**顶部工具栏**（主题/子主题/联系/概要/标记/外框/超链接）、**大纲视图**、多种**结构骨架**（思维导图/逻辑图/组织图/树形图/括号图/矩阵…）、**彩虹分支**（每分支一色）、**渐变粗细分支**。

## 2. 其它同类产品的 UI 共识

| 产品 | UI 特征（借鉴点） |
|---|---|
| **MindMeister** | 节点是圆角 pill；每分支一色；上下文 tool bar 贴节点；主题预设很多 |
| **Whimsical** | 极简：节点无边框纯文字 + 细线；可选曲线/直线；方向切换；文本格式（粗/斜） |
| **MindManager** | 偏 Office 风；节点为圆角矩形 + 边线 |
| **mind-elixir（默认 Latte 主题）** | root `--root-radius:30px` 深色填充药丸；main 圆角 20px 白底；palette 10 色；每根主分支一色 |
| **Xmind（逻辑图）** | 上面那条 ▸ |

**共同点（共识）**
1. **根大、一级大，往下更小更淡** —— 靠字号/颜色/粗细拉开层级。
2. **每根主分支一个色**（palette / rainbow branch）—— 视觉上「分支属于哪一脉」。
3. **线要细**，不是粗线；颜色跟分支色或浅灰。
4. **节点轻**：要么无框纯文字（逻辑图），要么圆角 pill；不要统一描边大卡片。
5. 选中才有框/高亮（outline）；hover 才出操作（＋ 加子/同级）。
6. 大量留白；根周围要空。

## 3. 我们上一版预览的问题（为什么说丑）

- 每个节点都是**统一描边+白色圆角 card** → 像流程图 / 像标签堆，**没有主次**。
- 连线是**粗的（3px）直角折线 + 颜色杂** → 抢眼、乱。
- 根节点是普通描边盒、不突出。
- 没有**分支色**、没有字号层次。
- 全图居中铺满，根不占视觉中心。

## 4. v2 做法（已改到 preview HTML）

1. 根：`#3b6fe0` 蓝底圆角块 + 白字（学参考图的「面试」蓝块）。
2. L1：**彩色文字 + 「1. 文档」「2. 会话」序号**，色取 mind-elixir Latte palette（`#dd7878`、`#1e66f5`…）。
3. 子级：**纯文字无框**。
4. 连线：**肘形细线**（父横→竖→子横）；根→L1 用分支色，其余 `#c9c2b4` 浅灰；1.3–1.8px。
5. **全部向右展开**（逻辑图）—— 对齐参考图。
6. 自动 **fit 视图**（初始缩放）；选中 outline `#4dc4ff`；hover 出现 `＋`；折叠圆钮 `−`。
7. **文档/会话节点保持卡片**（这是需求：节点=文档缩略图）；深色时卡片跟 token。
8. 加了 XMind 味的「**格式面板**」（结构/主题/分支/画布）。~~选中浮动条~~ → **v5 定稿：只留右键上下文菜单**（浮动条删掉；挂文档/绑会话也在菜单里）。

> 预览见 `../preview/dsh-ym-mindmap-preview.html`；截图 `../preview/shot-*.png`。

---

## 5. 节点怎么创建（mind-elixir 的键位，官方快捷键表）

| 快捷键 | 动作 |
|---|---|
| `Tab` | 插入**子节点**（当前节点的下一级） |
| `Enter` | 插入**同级**（兄弟节点） |
| `Shift+Enter` | 往前插入同级 |
| `Ctrl+Enter` | 插入**父节点** |
| `F2` / 双击 | 编辑当前节点文字 |
| `Delete` / `Backspace` | 删除节点/箭头/摘要 |
| `↑ ↓ ← →` | 选择节点 |
| `PageUp` / `Alt+↑`，`PageDown` / `Alt+↓` | 上移 / 下移（同级换序） |
| `Ctrl+←` `Ctrl+→` `Ctrl+↑` | 左 / 右 / 两侧 布局 |
| `Ctrl+C/X/V` | 复制 / 剪切 / 粘贴 |
| `Ctrl+Z` / `Ctrl+Y` | 撤销 / 重做 |
| `Ctrl+"+"` `Ctrl+"-"` `Ctrl+0` | 放大 / 缩小 / 重置缩放 |
| `Ctrl+K` 组合 | 折叠/展开所有 / 展开到第 N 级 |

**除了键盘**：右键菜单（`contextMenu:true`）有「添加子主题/子主题/兄弟」；`toolBar:true` 有工具栏按钮；
编程式：`mind.addChild(el, node)` / `insertSibling('after'|'before', ...)` / `beginEdit(el)` / `setNodeTopic(el, text)`。

**我们的文档/会话/子导图节点不走键盘**：**右键节点 → 上下文菜单** 的「📄 挂文档…」「👤 绑会话…」「🧭 前往该思维导图」挂在**选中节点**上；或直接写 `%%doc:file:…%%` / `%%session:<id>%%` / `%%map:<id>%%`；或让 AI 调 `mindmap_doc_bind`。

---

## 6. 落地到真插件（要改的设计）

- SOP §7.2 画布手感：补「**默认主题要换 / 改 cssVar**」——
  - `--root-radius:30px` → 学参考图可小一点；`--root-bgcolor:#3b6fe0`；`--main-radius:20px`；
  - **palette 用分支色**；要不要「彩虹分支」（mind-elixir 默认 palette 就按主分支轮色）。
- 真实现要继续用 mind-elixir 默认排版（它有正确算法）；预览的手摆样式只是**视觉参考**。
- 加 **XMind 风的格式面板**（可选）：结构 / 主题 / 分支 / 画布。
- 文档节点用 `dangerouslySetInnerHTML` 的卡片与「其余节点纯文字」共存。

---

## 7. 来源（可点）

- XMind 官网 · 样式：[xmind.com/zh-hant/user-guide/style-new](https://xmind.com/zh-hant/user-guide/style-new)
- XMind 学习笔记（界面组成·工具栏·格式面板·主题形式）: https://xmind.cn/mindmaps-gallery/xmindxue-xi/juiG47/
- mind-elixir 默认 theme / cssVar：`SSShooter/mind-elixir-core` `src/const.ts`（THEME「Latte」/ DARK_THEME）
- mind-elixir 节点数据: https://docs.mind-elixir.com/zh-Hans/docs/guides/node-data
- mind-elixir 快捷键: https://docs.mind-elixir.com/zh-Hans/docs/guides/shortcuts
- mind-elixir 节点操作: https://docs.mind-elixir.com/zh-Hans/docs/guides/node-operation
- mind-elixir 主题: https://docs.mind-elixir.com/zh-Hans/blog/how-to-use-mind-elixir
- Whimsical 学习: https://x.whimsical.com/learn/get-started/mind-maps
