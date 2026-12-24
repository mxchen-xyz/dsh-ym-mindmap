# dsh-ym-mindmap — 文档索引

> **2026-12-24 现状**：v5 设计已实现、已安装（desktop profile，link 安装）、已重载生效（`fiberPhase: active`，occupant `mindmap order 5 active`）。
> 设计口径 = 主 SOP v5（2026-12-23 定稿）；**实现现状以 `现状-261224.md` 为准**。下文标注「审查 / 测试用例」的是 12-23 的历史快照。

| 文件 | 内容 |
|---|---|
| **[00-上下文总览.md](./00-上下文总览.md)** | **先读这个**：一页看懂（需求演变 / 结论 / 决策 / 已核实事实） |
| **[现状-261224.md](./现状-261224.md)** | **实现现状快照（2026-12-24）**：状态 / 已实现功能 / 15 工具 / 18 路由 / 12 测试 / 已知边界 |
| **[SOP-dsh-ym-mindmap.md](./SOP-dsh-ym-mindmap.md)** | **主 SOP（最终版 v5）**：需求 → 调研 → 选型 → 数据模型 → 交互 → 接口 → 步骤 → 验收 → 风险 |
| [目录规范-dsh-ym-mindmap.md](./目录规范-dsh-ym-mindmap.md) | DSH 插件项目目录规范设计（最终 v5） |
| [复盘-从对话生成-261224.md](./复盘-从对话生成-261224.md) | 「从对话生成」实测复盘：4 个坑 + 已做优化（12-24） |
| [SpecKit-规格驱动-使用说明.md](./SpecKit-规格驱动-使用说明.md) | 「SpecKit-规格驱动」工作流包（`SpecKit-规格驱动.wflite.zip`）怎么用：要装 `@xiaoso/dsh-workflow-lite` 等、怎么导入、跑之前改什么 |
| [调研笔记-两个上游插件对比.md](./调研笔记-两个上游插件对比.md) | 一手调研笔记（两仓源码要点对比） |
| [调研-可扩展方向-261224.md](./调研-可扩展方向-261224.md) | **可扩展方向调研（2026-12-24）**：竞品功能面（XMind 2025 等）→ 对照现状缺口 → 按 价值×成本 排出的扩展清单与落地顺序 |
| [工具链与脚手架调研.md](./工具链与脚手架调研.md) | create-dsh-plugin 等脚手架 / 官方模板 / 创造模式 / dsh-hmr |
| [UI-设计参考-其他思维导图产品.md](./UI-设计参考-其他思维导图产品.md) | XMind / MindMeister / Whimsical / mind-elixir 的 UI 对照 + 节点快捷键 |
| [设计修订-v2-工作区级导图与会话节点.md](./设计修订-v2-工作区级导图与会话节点.md) | v2 修订原文（**已并入主 SOP**，存为修订过程存档） |
| [../preview/dsh-ym-mindmap-preview.html](../preview/dsh-ym-mindmap-preview.html) | **界面效果预览**（HTML mock，可点） · 说明 [preview/README.md](../preview/README.md) |
| **[界面预览/](./界面预览/)** | **真机运行截图**（5 张：主画布 / 子导图 / 文档弹窗 / 会话弹窗 / 宽视口）→ 根 [README.md](../README.md) 开头已内嵌 |
| [审查-功能缺口-2612232313.md](./审查-功能缺口-2612232313.md) | **功能缺口审查（版本 2612232313 · 历史快照）**：对照 SOP 验收清单，未实现/部分实现清单 G-01…G-28（后续已修） |
| **[运维-安装与排障.md](./运维-安装与排障.md)** | **说「安装」就照这个做**：构建 → 安装/重载 → 验证 → 上次踩的坑（`ctx.uiWorkspace` 未 inject 导致 occupant 消失）→ 回滚 → 打包 |
| [测试用例-UI验收-2612232355.md](./测试用例-UI验收-2612232355.md) | **UI 验收测试用例（版本 2612232355 · 历史快照）**：按设计图 + SOP §10 编的用例（ENT/VIS/EDIT/MAP/DOC/SESS/MENU/SAFE），带 CUA 操作记录 |
| [审查-UI验收-2612232355.md](./审查-UI验收-2612232355.md) | **UI 验收审查（版本 2612232355 · 历史快照）**：CUA 实测 16 PASS / 4 FAIL，缺陷 D-01~D-06（后续已修） |

## 插件名（已定）

- **`dsh-ym-mindmap`**（用户 2026-12-23 选定）——`dsh-ym-` 前缀沿用既有 `dsh-ym-voice-assistant` 的命名习惯。
- 目录 = `dsh-ym-mindmap/`；cordis 行 id = `dsh-ym-mindmap`；路由前缀 = `/dsh-ym-mindmap`；slot id = `mindmap`（`conversation.view`）。
- 备用候选（未选）：dsh-ym-mindmap-live / dsh-ym-docmap / dsh-ym-nodemap / dsh-ym-atlas / dsh-ym-workspace-map。

## 一句话（最终 v5）

- **导图文件在「工作区」里**：`<workspace.path>/.dsh/mindmap.md`（一个工作区只有一张，不是每个会话一张）。新建会话初始是**空状态** → 新建 → 只有中心节点「新主题」。
- 节点三种：**文档**（`%%doc:…%%`）、**会话**（`%%session:<sessionId>%%` → `uiWorkspace.openSession(id)`）、**子思维导图**（`%%map:<mapId>%%` → 缩略图+模型总结 → 点击前往，面包屑跟着变）。
- 节点显示 **会话状态**（`useSessionStatus` 实时）：在跑 / 等你验收 / 空闲 / 出错 + 正在做什么 + cwd（不显示 sessionId）。
- **唯一菜单 = 右键上下文菜单**（含 挂文件… / 绑会话…）；文档弹窗有 预览/编辑 切换；文件（图片 / Excel / PDF / Word）有预览弹窗。
- **访问入口 = 对话 tab 的右边（第一个）** → 注册 `conversation.view`，id `mindmap`，order 5，label 思维导图。
- 视觉 = XMind 逻辑图风（根蓝块 / L1 彩色文字+序号 / 子级纯文字 / 细肘形线 / 全向右）。

## 参考克隆（本地）

- `../../_mindmap_research/TheycallmeXH-dsh-mindmap`
- `../../_mindmap_research/SSShooter-dsh-mindmap-live`
