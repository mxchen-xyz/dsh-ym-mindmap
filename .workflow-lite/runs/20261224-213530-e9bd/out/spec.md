# dsh-ym-mindmap · 文件类型（txt 文件节点 + 新建 Word/Excel/txt + 预览走 DSH 浮窗）规格

> 来源：`docs/草图/文件类型-草图.html` · 工作流实例 20261224-213530-e9bd · 第 1 轮
> 用户输入：按照 docs\草图\文件类型-草图.html 执行，做完后根据运维文档自己去验收效果，没成功就自己修复，直到成功或修复轮次达 10 次

## 用户场景

- US-1 用户在导图里挂着一个 `.txt` 文件节点：能看见它（📃 图标、TXT 徽标），点它能看文本预览。
- US-2 用户在「挂文件」面板点「＋ 新建文件」，在类型选择里选 Markdown / Word / Excel / 纯文本，输入相对路径（可不写后缀）即可创建并挂到节点。
- US-3 用户点 Word / Excel / txt 节点 → 打开 DSH 文档浮窗（放大到与 md 弹窗同尺寸 860×640）；浮窗不可用时回落自家 FilePreviewModal。
- US-4 用户看到「文件丢失」提示条时点「＋ 新建此文件」，按该路径的后缀直接建对应类型的文件，不用再选类型。
- US-5 改完代码后按运维手册 build → 测试 → 重载 → 验证，插件装好可用。

## 功能需求（每条可验收）

- FR-1 `fileKindOf(path)` 增加 `text` kind（`.txt`）；`FILE_KIND_LABEL.text='文本'`，`FILE_KIND_ICON.text='📃'`。
  验收：`fileKindOf('a.txt') === 'text'`；节点显示 📃 图标、徽标「TXT · 本地」。
- FR-2 `GET /file-preview` 增加 `text` 分支：读 .txt 全文（UTF-8），超过 ~200KB 截断并给出截断提示，返回 `{ok, kind:'text', text, bytes}`。
  验收：请求 .txt 返回 `kind:'text'` 与 `text`；超限时 text 被截断并带提示。
- FR-3 FilePreviewModal 增加 `kind === 'text'` 分支：等宽字体、只读、可滚动（`<pre>` 样式），底部显示路径与字数。
  验收：兜底弹窗里 .txt 呈现等宽纯文本。
- FR-4 挂文件面板按钮由「＋ 新建 md 文件」改为「＋ 新建文件」→ 弹类型选择（4 行：Markdown / Word / Excel / 纯文本 txt，带图标与后缀）。
  验收：点击后出现 4 个选项，各自后缀 .md / .docx / .xlsx / .txt。
- FR-5 选了类型后输入行标题带类型（如「新建 Excel 表格 · 相对路径」）与「会自动补 .xlsx」提示；路径可不写后缀 → 按选中类型自动补后缀；写了不匹配的后缀 → 报错（如「选了 Word，但路径是 .md」）；已存在 → 报错不覆盖。
  验收：`notes/周报` + Excel → `notes/周报.xlsx` 新建成功；`.md` 选 Word → 报错。
- FR-6 `newDoc` 放开为扩展名白名单 `.md/.markdown/.docx/.xlsx/.txt`；按后缀走不同写法：md 预填 `# 标题`、txt 写文本、docx/xlsx 调本机 Python 生成最小空文档（Word 带占位文字，Excel 一个 Sheet「Sheet1」带占位文字）；父目录自动建。
  验收：四种后缀都能新建成功，md/txt 为文本文件，docx/xlsx 能被 openpyxl / python-docx 正常读。
- FR-7 本机 Python 不可用 → 提示「本机 Python 不可用，暂时建不了 Word/Excel」，不静默写 0 字节坏文件。
  验收：模拟不可用时返回明确错误、不产生文件。
- FR-8 新建成功后：重新拉树 → 新文件自动选中（缩略图「Excel · 点击预览」）→ 点「保存并挂到节点」可挂上；Word / Excel / txt 建好后不能像 md 那样在弹窗里编辑源码，只能预览。
  验收：新建 Excel → 树里出现并选中 → 保存后节点绑定该文件。
- FR-9 「文件丢失」提示条的「＋ 新建此文件」按该路径后缀建对应类型（.xlsx 建 Excel 空表，.txt 建文本），不再选类型。
  验收：丢失 notes/周报.xlsx → 点「＋ 新建此文件」→ 生成可用 xlsx。
- FR-10 点 Word / Excel / txt 节点 → `sidebarRight.openResource(dsh-resource://file/session/<sessionId>/<path>, { destination: 'float' })` → 再 `float(tab.id, rect)` 放大到 `w=min(860, round(vw*0.92)), h=min(640, round(vh*0.88)), x=(vw-w)/2, y=(vh-h)/2`（居中）。
  验收：点 Word/Excel/txt 节点出现浮窗，尺寸约 860×640 居中。
- FR-11 `openResource` 抛错或不可用时回落自家 FilePreviewModal（自己弹窗留着做兜底）。
  验收：sidebarRight 不可用时仍能看文本预览弹窗。
- FR-12 `isListableFile` 的扩展名集合加 `txt`（否则树里看不到 .txt）。
  验收：工作区里的 .txt 出现在文件树。

## 非功能需求

- NFR-1 不改公共接口；非改不可时在 plan.md 写明原因。
- NFR-2 写中文文档；每份产出写明验收标准怎么验证。
- NFR-3 一次只做 spec 范围内的事。
- NFR-4 改动后 `node build.mjs` 成功、`node tests/run-all.cjs` 全绿，并为本次新增行为补测试
  （filekinds：`fileKindOf('a.txt')==='text'`；newDoc 各后缀；txt 预览）。
- NFR-5 按 `docs/运维-安装与排障.md` 验收：build → 测试 → `plugin_manager set_plugin include:dsh-ym-mindmap enabled:true`
  → `cordis_inspect` client Slots `conversation.view` occupant 含 `{id:"mindmap", order:5, active:true}`；不通过就自修，最多 10 轮。

## 不做的事

- 不做 Word / Excel 预览乱码修复（草图第 6 节已定 B · DSH 文档浮窗 → 第 4 节不做）——用户确认。
- 不改 docx/xlsx 解析逻辑，不改前端 FilePreviewModal 的 render 结构（只加 text 分支）。
- 不做草图以外的新功能（如别的文件类型）。

## 待确认

- （本轮无未决项——3 个关键问题已由 ask_user_question 确认，结论记入 gap-backlog §B：
  新建 Word/Excel 带占位文字；新建 txt 带一行空文本；确认不做乱码修复）
