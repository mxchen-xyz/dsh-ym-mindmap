/**
 * dsh-ym-mindmap — 客户端装配（ctx.slots / ctx.locale / ctx.effect 注入样式）。
 *
 * build.mjs 把本文件 + 内联 mind-elixir 包成
 *   window.__ModuleLoader__.load({ id:'dsh-ym-mindmap', factory(require){ ... } })
 * 这里用 CommonJS 风格（require / module.exports），由 build.mjs 的模块表解析。
 */
const { registerConversationView } = require('./slots/conversationView.js')
const { createMindMapView } = require('./components/MindMapView.jsx')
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
  let uiConversation = undefined
  let sessions = undefined
  try { uiWorkspace = ctx.get ? ctx.get('uiWorkspace') : undefined } catch (e) { /* ignore */ }
  try { sidebarRight = ctx.get ? ctx.get('sidebarRight') : undefined } catch (e) { /* ignore */ }
  try { uiConversation = ctx.get ? ctx.get('uiConversation') : undefined } catch (e) { /* ignore */ }
  try { sessions = ctx.get ? ctx.get('sessions') : undefined } catch (e) { /* ignore */ }
  try {
    const React = require('react')
    if (React && typeof React.createElement === 'function') MindMapView = createMindMapView(React, { uiWorkspace, sidebarRight, uiConversation, sessions })
  } catch (e) { /* React 由浏览器模块表提供 */ }
  if (!MindMapView) return undefined
  return registerConversationView(ctx, t, MindMapView)
}

const inject = ['slots', 'locale']

module.exports = { apply, inject, NS }
