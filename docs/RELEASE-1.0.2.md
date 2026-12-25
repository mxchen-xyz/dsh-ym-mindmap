# dsh-ym-mindmap 1.0.2

这一版：**txt 文件节点**、**新建 Word / Excel / 纯文本 txt**（4 类型 popover）、**Word/Excel 预览乱码修复**、**csv 预览**、缩放三按钮挪到 ⟳ 旁。

---

## 本版更新

### 1. txt 文件节点

- `fileKindOf` 新增 `text` 类型（`.txt`）；节点徽标写「TXT · 本地」、图标 📃（`FILE_KIND_LABEL.text` 仍是「文本」）。
- 点 txt 节点 → 弹窗预览全文（200KB 截断）；`/file-preview` 加 `text` 分支。
- 导出 HTML 的 viewer 也支持 text 预览（`data/page-N.js` 的 docs 里 `kind:'text'`）。

### 2. 新建文件 · 4 类型（Markdown / Word / Excel / 纯文本 txt）

- 挂文件面板「＋ 新建文件」改成 4 类型选择 popover（新的 `.bp-typemenu` 样式）。
- `POST /docraw/new` 带 `kind` 按后缀分派（md / docx / xlsx / txt）；选了类型与路径后缀不一致会报错。
- `.docx` / `.xlsx` 用 python-docx / openpyxl 生成最小空白文件（`newBlankOffice`）。
- 文件丢失条「＋ 新建此文件」按后缀建对应类型。

### 3. Word / Excel / txt 预览走 DSH 文档浮窗

- 点 Word/Excel/txt 节点 → `sidebarRight.openResource` 停靠开 → `float()` 放大 860×640 居中；不可用回落自家 `FilePreviewModal`。
- 在线 URL 文档节点 → 右侧内置浏览器 tab（`openTab('browser', {url})`）。

### 4. 预览修复

- **xlsx / word 乱码**：Windows 上 Python stdout 是 GBK → `spawnSync` 加 `PYTHONIOENCODING=utf-8` / `PYTHONUTF8=1`。
- **csv 预览**：`.csv` 被归到 excel → openpyxl 读 csv 报「File is not a zip file」→ 改走 `csv` 模块（`CSV_PY`，utf-8-sig，120 行 × 30 列）。
- 导出 viewer 的 URL 文档点击用 `window.open` 打开（原来 template literal 里 `\/` 转义被展开 → 正则语法错 → 导出页空白）。

### 5. UI

- 缩放三按钮（＋ ⤢ －）从右下角挪到顶部 ⟳（重读）按钮旁，不再被底部提示条挡住。
- 已移除「上传腾讯文档」分享（aipage 渲染不了导出 HTML，实测废弃；详见 docs/调研-腾讯文档上传可行性-261224.md 顶部说明）。

---

## 安装

```
plugin_manager  action=install_bundle  target=<tgz 或仓库根绝对路径>
```

**重载**（改了源码之后）：

```
plugin_manager  action=set_plugin  target=include:dsh-ym-mindmap  enabled=true
```

**验证**：client `conversation.view` 的 occupants 里要有 `{ id: "mindmap", order: 5, active: true }`。

---

## 附件

| 文件 | 说明 |
|---|---|
| `dsh-ym-mindmap-1.0.2.tgz` | 插件安装包（`plugin_manager action=install_bundle target=<此文件>`） |

---

## 文档

- [README](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/README.md) —— 总览 + 界面预览
- [实现现状](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E7%8E%B0%E7%8A%B6-261224.md) —— 已实现功能 / 16 工具 / 21 路由 / 16 测试
- [运维-安装与排障](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E8%BF%90%E7%BB%B4-%E5%AE%89%E8%A3%85%E4%B8%8E%E6%8E%92%E9%9A%9C.md) —— 安装 / 重载 / 排障
- [文件类型草图](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E8%8D%89%E5%9B%BE/%E6%96%87%E4%BB%B6%E7%B1%BB%E5%9E%8B-%E8%8D%89%E5%9B%BE.html) —— 本版的界面草图
