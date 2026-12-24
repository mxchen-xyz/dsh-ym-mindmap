# dsh-ym-mindmap UI 验收缺陷修复 · 规格（spec）

> 来源：`docs/审查-UI验收-2612232355.md`（版本 2612232355）· 工作流实例 20261224-000224-6cf0 · 第 1 轮
> 用户输入：根据 审查-UI验收-2612232355.md 修复和优化，弄完后自行根据运维文档，安装验收

## 用户场景

- US-1 用户在「思维导图」tab 里用 Tab / Enter / F2 新建或改名节点：改名框出现在节点旁、文字默认全选、输入框里只有裸文字。
- US-2 用户点节点左/右侧的折叠按钮 − / ＋，能收起 / 展开子节点。
- US-3 用户右键节点弹出上下文菜单（＋子节点 / ＋同级 / 改名 / 删除 / 折叠 / 挂文档… / 绑会话…）。
- US-4 用户进入子导图（如 检索详图）编辑节点：改动写回 `.dsh/mindmaps/<mapId>.md`，不丢数据。
- US-5 用户改完代码后按运维手册 build → 测试 → 安装 → 验证，插件装好可用。

## 功能需求（每条可验收）

- FR-1（D-01）改名输入框不得遮挡顶部 tab 栏；按节点坐标（pos[node.id]）或 getBoundingClientRect 定位在节点旁的就地浮层。
  验收：Tab/Enter/F2 弹出改名框时，「对话|思维导图|上下文|工作流」tab 栏完整可见可点。
- FR-2（D-02）改名框自动获得焦点时必须全选文本（onFocus/autoFocus 后 `el.select()`），一打字即替换而非追加。
  验收：Tab 加子节点后立即打字，得到的是所打文字，不是「新节点xxx」。
- FR-3（D-03）F2 改名时输入框只含裸文字（node.text），不含「1. 」这类显示层序号；回车后不出现「1. 1. 召回」。
  验收：F2「1. 召回」→ 输入框为「召回」→ 回车 → 树里 text = 「召回」，显示仍「1. 召回」。
- FR-4（D-04）折叠 −/＋ 按钮必须可见、可点，点击后收起/展开子节点。根因需先查代码确认后修。
  验收：hover 有子节点的节点出现 − 钮，点击后其子节点消失（显示 ＋），再点回来。
- FR-5（D-05）右键节点必须弹出上下文菜单（ContextMenuView）。根因需先查代码确认后修。
  验收：右键节点 → 出现菜单，含「＋ 子节点」「✎ 改名」「🗑 删除」等项。
- FR-6（D-06）子导图支持编辑并写回自己的文件（`.dsh/mindmaps/<mapId>.md`），不再因 pathStack.length 早退而不落盘。
  验收：子图 Tab 加节点 / 改名 → 看 `retr.md` 字节数变化，内容含新节点；主图 `.dsh/mindmap.md` 不被误改。
- FR-7（待补测）补测 EDIT-08 Ctrl+Enter 加父节点、EDIT-12 拖拽换父级、EDIT-14 改后写回主图 `.dsh/mindmap.md`、
  DOC-01/02 文档弹窗预览/编辑、SESS-01 会话卡「正在做什么」、MAP-06 面包屑回退。
  验收：逐项给出 PASS/FAIL 结论并留下证据。
- FR-8 全部修完后按 `docs/运维-安装与排障.md` 走：`node build.mjs` → `node tests/run-all.cjs` →（已装则）`plugin_manager set_plugin enabled:true` →
  cordis_inspect client Slots `conversation.view` occupant 含 `{id:"mindmap", order:5, active:true}` 等 §4 三步验证。
  验收：给出安装验收结果（工具 7 个、health 路由、slot occupant）。

## 非功能需求

- NFR-1 不改公共接口；非改不可时在 plan.md 写明原因（如新增子图保存路由，需在 plan 写清楚）。
- NFR-2 改动后 9 个测试文件全绿（`node tests/run-all.cjs`），并新增覆盖本次修复的回归断言。
- NFR-3 文档与说明用中文；每份产出写清验收标准怎么验证。
- NFR-4 一次只做 spec 范围内的事。

## 不做的事

- 不做审查清单（D-01~D-06）与「待补测」以外的重构、不重写画布。
- 不改与本次无关的模块（host 工具集、doc/session 绑定逻辑等）的行为。
- 「待补测」项只做验证补测，不为其新增功能。

## 待确认

- （本轮无未决项 —— 3 个关键问题已由 ask_user_question 确认，结论记入 gap-backlog §B）
