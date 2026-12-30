/**
 * dsh-ym-mindmap — Host 侧插件配置默认值（SOP §9.2 的 src/host/state/config.js）。
 */
import { VERSION } from '../version.js'

export const DEFAULT_CONFIG = {
  version: VERSION,
  /** 允许挂文档的大小上限（字节）。 */
  maxSaveBytes: 2 * 1024 * 1024,
  /** 缩略卡片正文前几行。 */
  previewLines: 4,
}

export function normalizeConfig(config = {}) {
  return { ...DEFAULT_CONFIG, ...(config && typeof config === 'object' ? config : {}) }
}
