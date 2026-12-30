/**
 * dsh-ym-mindmap — 共享常量（Host 与 Client 都用）。
 */

/** 路由前缀（ctx.webServer.register({ kind: 'prefix' })）。 */
export const BASE = '/dsh-ym-mindmap-dev'

/** 插件 id（cordis 行 id、slot 归属）。 */
export const PLUGIN_ID = 'dsh-ym-mindmap-dev'

/** 工具名前缀：dev 包与正式包各自注册独立的工具名，避免同名冲突。 */
export const TOOL_PREFIX = 'mindmap_dev_'

/** 导图文件相对工作区根的路径（一个工作区只有一张）。 */
export const MAP_FILE = '.dsh/mindmap.md'

/** 子导图目录（相对工作区根）。 */
export const MAPS_DIR = '.dsh/mindmaps'

/** 上限：保存/写入的字节数。 */
export const MAX_SAVE_BYTES = 2 * 1024 * 1024

/** 允许的文档扩展名。 */
export const DOC_EXT = /\.(md|markdown)$/i

/** 文档缩略卡片的正文行数。 */
export const PREVIEW_LINES = 4

/** 会话状态枚举。 */
export const SESSION_STATE = {
  running: 'running',
  pending: 'pending',
  idle: 'idle',
  error: 'error',
  archived: 'archived',
}

/** conversation.view 注册信息。 */
export const VIEW_SLOT = {
  name: 'conversation.view',
  id: 'mindmap-dev',
  order: 6,
}

/** i18n 命名空间。 */
export const NS = 'mindmap.docs.dev'

/** 新建导图的中心节点文字。 */
export const NEW_TOPIC = '新主题'
