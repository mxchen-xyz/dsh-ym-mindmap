# dsh-ym-mindmap 1.0.1

挂文件面板变好用了：本地文件从「平铺路径列表」变成**可折叠目录树**，可以直接**新建 md 文件 / 新建文件夹**；右键菜单多了 **🧭 新建子导图**。

---

## 本版更新

### 1. 挂文件面板 · 目录树

- 「挂文件…」→「本地文件」改成**可折叠目录树**：文件夹在前（带文件计数）、文件在后，同层按名字排；空目录也显示。
- 搜索仍是过滤，但**命中文件的祖先目录自动展开**，命中处高亮；清空恢复原树。
- `GET /list` 响应新增 `dirs` 树（`entries` 一维数组保留，不破坏旧调用）。

### 2. 新建文件 / 新建文件夹

- 面板顶部多了「**＋ 新建 md 文件**」「**＋ 新建文件夹**」两个按钮，点了在树上方出输入行。
- 输入相对路径（如 `notes/方案.md`）：父目录不存在自动建；后缀省略自动补 `.md`；**文件已存在会报错，不覆盖**；创建成功后直接挂到当前节点并打开编辑页（预填 `# 方案`）。
- 文件丢失提示条多了一个「**＋ 新建此文件**」——就走同一个 `POST /docraw/new`。
- 新接口：`POST /docraw/new`、`POST /folder/new`。

### 3. 新建子导图

- 右键节点 →「**🧭 新建子导图**」：在 `.dsh/mindmaps/<mapId>.md` 新建一张只有中心节点的子导图，立即挂到该节点；撞名自动加后缀。
- 加了 `mindmap_map_create` 工具；右键菜单也有「🔗 解绑子导图」。
- 新接口：`POST /map/new`。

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
| `dsh-ym-mindmap-1.0.1.tgz` | 插件安装包（`plugin_manager action=install_bundle target=<此文件>`） |

---

## 文档

- [README](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/README.md) —— 总览 + 界面预览
- [实现现状](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E7%8E%B0%E7%8A%B6-261224.md) —— 已实现功能 / 16 工具 / 21 路由 / 14 测试
- [运维-安装与排障](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E8%BF%90%E7%BB%B4-%E5%AE%89%E8%A3%85%E4%B8%8E%E6%8E%92%E9%9A%9C.md) —— 安装 / 重载 / 排障
- [挂文件面板草图](https://github.com/mxchen-xyz/dsh-ym-mindmap/blob/main/docs/%E8%8D%89%E5%9B%BE/%E6%8C%82%E6%96%87%E4%BB%B6%E9%9D%A2%E6%9D%BF-%E8%8D%89%E5%9B%BE.html) —— 本版的界面草图
