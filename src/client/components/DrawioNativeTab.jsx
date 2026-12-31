/**
 * dsh-ym-mindmap — 原生右侧栏降级通道（不依赖 dsh-better-sidebar）。
 *
 * 当 better-sidebar 不在时：
 *   - `ctx.sidebarRightTabs.register({ id, kind: 'drawio', patterns: [...], priority: 'extension', title })`
 *     让 DSH 原生右侧栏把 `dsh-resource://file/**` 里的 `.drawio` 地址交给我们的原生 tab 视图；
 *   - 再用 slots 注册 `sidebar.right.pane.tab` 和 `.tab.title`（key = tab id）渲染画布。
 *
 * 正文复用 DrawioFileViewer 的 DiagramViewer（同一个离线 iframe），这里只做地址/会话适配。
 */
import { DiagramViewer, RUNTIME_URL } from './DrawioFileViewer.jsx'
import { parseDrawioAddress, relativeToWorkspace, fileNameOfAddress } from '../lib/drawioAddress.js'

export const NATIVE_TAB_ID = 'dsh-ym-mindmap:drawio'
export const NATIVE_TAB_KIND = 'drawio'

function h(React, type, props, ...children) {
  return React.createElement(type, props, ...children)
}

/** 从 sidebarRightTabs 注册参数。 */
export function nativeTabDefinition() {
  return {
    id: NATIVE_TAB_ID,
    kind: NATIVE_TAB_KIND,
    // 整地址 glob 更长，能赢过 better-sidebar 的 `dsh-resource://file/**`（同 extension 带内按 pattern 长度排）。
    patterns: ['dsh-resource://file/**/*.drawio', '*.drawio'],
    priority: 'extension',
    title: (address) => fileNameOfAddress(address),
  }
}

/** tab 标题槽：只显示文件名。 */
export function NativeDrawioTabTitle({ React, useTabInfo }) {
  let title = 'Draw.io'
  try {
    const info = typeof useTabInfo === 'function' ? useTabInfo() : undefined
    const tab = info && info.tab
    title = (tab && tab.title) || fileNameOfAddress((tab && tab.navigation && tab.navigation.address) || '') || 'Draw.io'
  } catch { /* ignore */ }
  return h(React, 'span', { style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'inherit' } }, '🧭 ', title)
}

/**
 * 原生右侧栏 tab 正文。
 * props 由 DSH 注入：{ React?, sessionId, useTabInfo, useSessions, ... }
 * 在 slot 注册的 inject 钩子里我们塞了 React；这里用 props.React 兜底。
 */
export function NativeDrawioTabBody(props) {
  const React = props.React
  const info = typeof props.useTabInfo === 'function' ? props.useTabInfo() : undefined
  const tab = info && info.tab
  const rawAddress = tab && tab.navigation && tab.navigation.address
  const object = props.object
  const sessionId = props.sessionId || (object && object.sessionId) || ''
  const resource = React.useMemo(() => parseDrawioAddress(rawAddress, sessionId), [rawAddress, sessionId])

  // 取会话 cwd：优先 useSessions（DSH 根 hook），否则用 props 里可能给的 cwd，或 null。
  let cwd = props.cwd || ''
  if (!cwd && typeof props.useSessions === 'function') {
    try {
      // DSH 原生 tab 的 injected props 里可能带 useSessions（根 hook）；按 sessionId 取工作目录。
      const sel = (s) => {
        const id = (resource && resource.sessionId) || sessionId
        const p = s && s.projectionsBySession && s.projectionsBySession[id] && s.projectionsBySession[id].values
        const b = s && s.byId && s.byId[id]
        return (p && p.workingDirectory) || (b && ((b.projectionValues && b.projectionValues.workingDirectory) || b.cwd)) || ''
      }
      if (typeof props.useSessions.useSessions === 'function') cwd = props.useSessions.useSessions(sel) || ''
      else cwd = props.useSessions(sel) || ''
    } catch { /* ignore */ }
  }

  const effectiveSessionId = sessionId || (resource && resource.sessionId) || ''
  const titleText = (tab && tab.title) || fileNameOfAddress(rawAddress || '')
  let openPath = resource ? resource.path : ''
  let outside = false
  if (resource && resource.scope === 'absolute') {
    const rel = cwd ? relativeToWorkspace(resource.path, cwd) : null
    if (rel === null) outside = true
    else openPath = rel
  }

  if (!resource || !openPath) {
    return h(React, 'div', { className: 'mmd-drawio-fail', style: { padding: 16 } },
      h(React, 'div', null, '无法打开画板'),
      h(React, 'div', { style: { opacity: 0.7, marginTop: 6, fontSize: 12 } }, rawAddress ? ('无法解析 draw.io 文件地址：' + rawAddress) : '无法获取文件导航地址。'),
    )
  }
  if (outside) {
    return h(React, 'div', { className: 'mmd-drawio-fail', style: { padding: 16 } },
      h(React, 'div', null, '无法打开画板'),
      h(React, 'div', { style: { opacity: 0.7, marginTop: 6, fontSize: 12 } }, '该文件不在当前工作区内，画板只能打开工作区中的 .drawio 文件。'),
    )
  }

  return h(DiagramViewer, {
    React,
    scope: { sessionId: effectiveSessionId, cwd },
    path: openPath,
    title: titleText,
    customData: { kind: 'ready', text: '', version: '', path: openPath },
  })
}

/**
 * 注册原生右侧栏降级通道。ctx 需要是插件的 client context（有 slots / sidebarRightTabs）。
 * 返回一个整体 disposer。
 */
export function registerNativeDrawioTab(ctx, React) {
  if (!ctx || typeof ctx.sidebarRightTabs?.register !== 'function') return () => {}
  const disposers = []
  try {
    disposers.push(ctx.sidebarRightTabs.register(nativeTabDefinition()))
  } catch (e) { /* 已存在同名 kind 等 → 跳过 */ }
  try {
    const slots = ctx.slots
    if (slots && typeof slots.inject === 'function') {
      disposers.push(slots.inject('sidebar.right.pane.tab', () => slots.register({
        name: 'sidebar.right.pane.tab',
        key: NATIVE_TAB_ID,
        inject: (sessionId) => ({ React, sessionId }),
      }, NativeDrawioTabBody)))
      disposers.push(slots.inject('sidebar.right.pane.tab.title', () => slots.register({
        name: 'sidebar.right.pane.tab.title',
        key: NATIVE_TAB_ID,
        inject: (sessionId) => ({ React, sessionId }),
      }, NativeDrawioTabTitle)))
    }
  } catch (e) { /* ignore */ }
  return () => { for (const d of disposers) { try { if (typeof d === 'function') d() } catch { /* ignore */ } } }
}

export { DiagramViewer, RUNTIME_URL, nativeTabDefinition, NativeDrawioTabBody, NativeDrawioTabTitle, registerNativeDrawioTab, NATIVE_TAB_ID, NATIVE_TAB_KIND }
