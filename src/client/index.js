/**
 * dsh-ym-mindmap — 客户端装配（ctx.slots / ctx.locale / ctx.effect 注入样式）。
 *
 * build.mjs 把本文件 + 内联 mind-elixir 包成
 *   window.__ModuleLoader__.load({ id:'dsh-ym-mindmap', factory(require){ ... } })
 * 这里用 CommonJS 风格（require / module.exports），由 build.mjs 的模块表解析。
 */
const { registerConversationView } = require('./slots/conversationView.js')
const { createMindMapView } = require('./components/MindMapView.jsx')
const { createDiagramViewerDescriptor, DRAWIO_VIEWER_ID } = require('./components/DrawioFileViewer.jsx')
const { registerNativeDrawioTab } = require('./components/DrawioNativeTab.jsx')
const { PLUGIN_ID, NS } = require('../shared/constants.js')
const zh = require('../../locale/zh.json')
const en = require('../../locale/en.json')
const mindmapCss = require('./styles/mindmap.css')
const previewPortCss = require('./styles/preview-port.css')

function lookup(dict, key) {
  return String(key).split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), dict)
}

/** 注入本插件的 <style data-plugin="dsh-ym-mindmap">，返回 cleanup。 */
function injectStyles() {
  if (typeof document === 'undefined') return () => {}
  const id = PLUGIN_ID + '/styles'
  const existing = document.querySelector(`style[data-plugin-css="${id}"]`)
  if (existing) return () => {}
  const tag = document.createElement('style')
  tag.dataset.plugin = PLUGIN_ID
  tag.dataset.pluginCss = id
  tag.textContent = mindmapCss + '\n' + previewPortCss
  document.head.appendChild(tag)
  return () => { try { tag.remove() } catch (e) { /* ignore */ } }
}

function apply(ctx) {
  const t = (key) => lookup(zh, key) ?? lookup(en, key) ?? key
  try { ctx.locale?.register?.(NS, { zh, en }) } catch (e) { /* ignore */ }
  // 样式：ctx.effect 里注册（卸载时清）
  try {
    if (ctx.effect) ctx.effect(() => injectStyles(), PLUGIN_ID + ' styles')
    else injectStyles()
  } catch (e) { /* ignore */ }
  let MindMapView = undefined
  let uiWorkspace = undefined
  let sidebarRight = undefined
  let betterSidebar = undefined
  let uiConversation = undefined
  let sessions = undefined
  try { uiWorkspace = ctx.get ? ctx.get('uiWorkspace') : undefined } catch (e) { /* ignore */ }
  try { sidebarRight = ctx.get ? ctx.get('sidebarRight') : undefined } catch (e) { /* ignore */ }
  try { betterSidebar = ctx.get ? ctx.get('betterSidebar') : undefined } catch (e) { /* ignore */ }
  try { uiConversation = ctx.get ? ctx.get('uiConversation') : undefined } catch (e) { /* ignore */ }
  try { sessions = ctx.get ? ctx.get('sessions') : undefined } catch (e) { /* ignore */ }
  // betterSidebar 可能在 apply 之后才出现 / 消失（晚装、禁用、重载）：用一个可读引用，openDrawio 每次调用时取最新值。
  const betterRef = { current: betterSidebar }
  try {
    const React = require('react')
    if (React && typeof React.createElement === 'function') {
      MindMapView = createMindMapView(React, { uiWorkspace, sidebarRight, betterSidebar: betterRef, uiConversation, sessions })
      // 双通道右侧栏：
      //   1) better-sidebar 存在 → 注册 .drawio 文件查看器（registerFileViewer），节点点击用 betterSidebar.openFile。
      //   2) 否则 → 原生 sidebarRightTabs（注册 drawio tab 类型 + sidebar.right.pane.tab 两个 slot），节点点击用原生 openResource。
      // 用 ctx.inject 等待服务出现/消失，自动切换；两者都不在时静默降级（不报错）。
      const setupChannel = (bs, disposeRef) => {
        if (disposeRef.current) { try { disposeRef.current() } catch { /* ignore */ } disposeRef.current = null }
        betterRef.current = bs || undefined
        try {
          if (bs && typeof bs.registerFileViewer === 'function') {
            disposeRef.current = bs.registerFileViewer(createDiagramViewerDescriptor(React))
            return
          }
        } catch (e) { /* duplicate id / already registered → fall through to native */ }
        if (typeof ctx.slots?.inject === 'function') {
          disposeRef.current = registerNativeDrawioTab(ctx, React)
        }
      }
      const disposeRef = { current: null }
      if (ctx.inject && typeof ctx.inject === 'function') {
        // 监听 betterSidebar 服务（晚到/消失时重新挂载）；上下文销毁时自动清理。
        // 回调收到的注入上下文用 .get() 取服务（与 dsh-drawio-chat 的用法一致）。
        ctx.inject(['betterSidebar'], (injected) => {
          const svc = (injected && typeof injected.get === 'function') ? injected.get('betterSidebar') : (injected && injected.betterSidebar)
          setupChannel(svc, disposeRef)
          return () => { if (disposeRef.current) { try { disposeRef.current() } catch { /* ignore */ } disposeRef.current = null } }
        })
      }
      // 同步先试一次：ctx.inject 回调可能稍后才被触发（或者服务映射方式不同）。
      if (!disposeRef.current) setupChannel(betterSidebar, disposeRef)
      if (ctx.effect) ctx.effect(() => () => { if (disposeRef.current) { try { disposeRef.current() } catch { /* ignore */ } disposeRef.current = null } }, PLUGIN_ID + ' drawio sidebar channel')
    }
  } catch (e) { /* React 由浏览器模块表提供 */ }
  if (!MindMapView) return undefined
  return registerConversationView(ctx, t, MindMapView)
}

const inject = ['slots', 'locale']

module.exports = { apply, inject, NS }
