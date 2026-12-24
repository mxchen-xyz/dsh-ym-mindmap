# dsh-ym-mindmap 1.0.0

DSH（DeepSeek Harness）Web 插件：**工作区级思维导图** —— 一个工作区一张图，节点可挂**文档**、**会话**、**子思维导图**。

> 数据模型：**Markdown 为唯一真相**（`<workspace>/.dsh/mindmap.md`，`%%…%%` 记号往返）
> 画布内核：mind-elixir（XMind 逻辑图风）

---

## 界面预览

### 主画布 · XMind 逻辑图风（全部向右）

![主画布](docs/界面预览/a2a08396-4c39-48a7-85c8-b54a6c2c821c.png)

中心节点蓝底白字；一级分支**彩色文字 + 序号**；二三级为**纯文字无边框**；细肘形连线，根→L1 用分支色。
底部常驻提示条：`Enter 同级 · Tab 子节点 · Ctrl+Enter 父节点 · F2 改名 · Delete 删除 · 拖拽换父级 · Ctrl+Z 撤销 · 右键节点 → 菜单`

### 子思维导图 · 面包屑导航

![子导图](docs/界面预览/3cd41074-d68f-4c19-90e2-7435f97d8a13.png)

点击子导图节点即前往该子图，**面包屑跟着变**，可点任意一级回退。重排后自动跑**布局检测**，节点间距过小会 toast 提示。

### 文档弹窗 · 预览 / 编辑 双模式

![文档弹窗](docs/界面预览/17aab06e-e0aa-44fc-a032-39bc487093be.png)

头部**预览**（md 渲染）↔ **编辑**（textarea 源码）一键切换；保存后写回文件，缩略图与画布同步刷新。

### 会话弹窗 · 点节点直接看对话

![会话弹窗](docs/界面预览/9468f2a3-5c33-4898-81ec-5b1dbbf7e1aa.png)

不用离开导图就能看会话进度；会话卡实时显示状态：在跑 / 等你验收 / 空闲 / 出错 + 正在做什么 + 工作目录。

---

## 功能一览

| 能力 | 说明 |
|---|---|
| 工作区级唯一导图 | 一个工作区一张图；新建会话初始为空态 →「新建」后只有中心节点「新主题」 |
| Markdown 唯一真相 | 导图内容即 `.md` 文件，`%%…%%` 记号往返 |
| 节点三类 | **文档**（本地 md / 在线 URL）· **会话**（状态胶囊 + 正在做什么）· **子导图**（缩略图 + 模型总结，点击前往） |
| 画布交互 | 拖拽平移 / 滚轮缩放 / 拖拽换父级 / 折叠展开 / Ctrl+Z 撤销 / 布局切换（逻辑图 ↔ 左右两翼） |
| 键盘编辑 | `Tab` 子节点 · `Enter` 同级 · `Ctrl+Enter` 父节点 · `F2` 改名 · `Delete` 删除 · 双击改名 |
| 唯一菜单 | 右键上下文菜单：＋子节点 / ＋同级 / 改名 / 删除 / 折叠展开 / 挂文件… / 绑会话… / 解绑 |
| 文件预览 | `md / image / excel / pdf / word`；图片与 PDF 直接内嵌，Excel / Word 服务端解析 |
| 布局检测 | 重排后算相邻节点间距，过小则 toast 提示 |
| 导出 | 右上角「导出 HTML」→ 只读 HTML 工程 zip（`index.html` + `maps/` + `sessions/` + `data/` + `files/` + `assets/` + `manifest.json`），带进度，默认落到系统下载目录 |
| 从对话生成 | 空状态按钮 → 自动新建会话 + 写好提示词 → AI 用 `mindmap_*` 工具建图 |
| AI 工具 | **15 个** host 工具，`workspaceId` 可省略（按 cwd 反查） |

---

## 安装

**方式一：安装包**（下载 `dsh-ym-mindmap-1.0.0.tgz`）

```
plugin_manager  action=install_bundle  target=<tgz 绝对路径>
```

**方式二：源码目录**（开发用）

```powershell
npm install          # 安装依赖（含 mind-elixir）
node build.mjs       # → lib/client.js（构建产物，必做）
node tests/run-all.cjs   # → 12 个测试文件应全过
```

```
plugin_manager  action=install_bundle  target=<仓库根绝对路径>
```

**重载**（改了源码之后）

```
plugin_manager  action=set_plugin  target=include:dsh-ym-mindmap  enabled=true
```

**验证**：client `conversation.view` 的 occupants 里要有 `{ id: "mindmap", order: 5, active: true }`（排在「对话」tab 右边的第一个）。

> 完整安装 / 排障流程见仓库 [`docs/运维-安装与排障.md`](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E8%BF%90%E7%BB%B4-%E5%AE%89%E8%A3%85%E4%B8%8E%E6%8E%92%E9%9A%9C.md)。

---

## 试玩：全功能示例工作区

附件 **`dsh-ym-mindmap-sample-workspace.zip`**（273 KB）是一个开箱即用的演示工作区 —— 解压后用 DSH 打开该文件夹，点对话右侧「**思维导图**」tab，就能看到覆盖全部节点类型与交互的示例图。

包含：主图（10 个一级分支：结构 / 节点类型 / 颜色 / 折叠 / 文档 / 文件预览 / 子导图 / 会话 / 操作与交互）+ 子导图 + 各类挂载素材（md / 图片 / Excel / PDF / Word / CSV / SVG）+ 说明文档。

---

## 附件

| 文件 | 说明 |
|---|---|
| `dsh-ym-mindmap-1.0.0.tgz` | 插件安装包（`plugin_manager action=install_bundle target=<此文件>`） |
| `dsh-ym-mindmap-sample-workspace.zip` | 全功能示例工作区（解压后用 DSH 打开） |

---

## 文档

- [README](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/README.md) —— 总览 + 界面预览
- [00-上下文总览](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/00-%E4%B8%8A%E4%B8%8B%E6%96%87%E6%80%BB%E8%A7%88.md) —— 需求演变与决策
- [主 SOP v5](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/SOP-dsh-ym-mindmap.md) —— 完整设计与验收
- [实现现状](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E7%8E%B0%E7%8A%B6-261224.md) —— 已实现功能 / 15 工具 / 18 路由 / 12 测试
- [运维-安装与排障](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E8%BF%90%E7%BB%B4-%E5%AE%89%E8%A3%85%E4%B8%8E%E6%8E%92%E9%9A%9C.md) —— 安装 / 重载 / 排障
