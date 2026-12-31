import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))

function src(rel) {
  let s = readFileSync(join(here, rel), 'utf8')
  s = s.replace(/^import\s+.*$/gm, '').replace(/^export\s+/gm, '')
  return s
}

const CORE = `
(function () {
  var P = window.__MMD_PAGE__ || null
  var app = document.getElementById('app')
  if (!P || !app) return
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>\"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' })[c] }) }
  function kindOfNode(n) { return n && n.docRef ? 'doc' : n && n.sessionRef ? 'sess' : n && n.mapRef ? 'map' : 'plain' }
  function foldedOf(n) { return Array.isArray(n.markers) && n.markers.indexOf('fold') >= 0 }

  function ctext(content) {
    if (typeof content === 'string') return content
    if (!Array.isArray(content)) return ''
    return content.map(function (b) { return b && b.type === 'text' ? b.text : '' }).filter(Boolean).join('\\n')
  }
  function snapHtml(snap) {
    var out = ''
    var byKey = {}
    ;(snap.nodes || []).forEach(function (n) { byKey[n.key] = n })
    ;(snap.order || []).forEach(function (key) {
      var n = byKey[key]; if (!n) return
      var d = n.data || {}
      if (n.kind === 'user' || n.kind === 'steering') {
        out += '<div class=\"mmd-chat mmd-chat-user\"><div class=\"mmd-chat-bubble\">' + esc(ctext(d.content)) + '</div></div>'
        if (d.time) { var td = new Date(d.time); out += '<div class=\"mmd-chat-meta\">' + ('0' + td.getHours()).slice(-2) + ':' + ('0' + td.getMinutes()).slice(-2) + '</div>' }
      } else if (n.kind === 'assistant-step') {
        var blocks = Array.isArray(d.blocks) ? d.blocks : []
        for (var i = 0; i < blocks.length; i++) {
          var b = blocks[i]
          if (b && b.kind === 'text' && b.text) out += '<div class=\"mmd-chat mmd-chat-assistant mmd-docpage-prose\">' + mdRender(b.text) + '</div>'
          else if (b && b.kind === 'reasoning' && b.text) out += '<details class=\"mmd-reason\"><summary>思考</summary><div>' + esc(b.text) + '</div></details>'
        }
      } else if (n.kind === 'tool-call') {
        var rn = (d.root && d.root.name) || ''
        out += '<div class=\"mmd-chat mmd-chat-tool\">' + (/bash|pwsh|powershell|shell|command/i.test(rn) ? '>_ 执行了命令' : '✧ 已调用工具') + '</div>'
      } else if (n.kind === 'turn-error') {
        out += '<div class=\"mmd-chat mmd-chat-tool\">任务出错：' + esc((d.failure && d.failure.message) || d.message || '') + '</div>'
      } else if (n.kind === 'compaction') {
        out += '<div class=\"mmd-chat mmd-chat-tool\">上下文已压缩</div>'
      } else if (n.kind === 'inherited-history') {
        out += '<div class=\"mmd-chat mmd-chat-tool\">— 继承的历史 —</div>'
      }
    })
    return out
  }
  if (P.kind === 'session') {
    var wrap = document.createElement('div')
    wrap.className = 'mmd-sesspage'
    var h = '<div class=\"mmd-sesshead\"><a class=\"mmd-sessback\" href=\"' + esc(P.back || '../index.html') + '\">← 返回导图</a><h1>' + esc(P.title || P.sessionId) + '</h1><span class=\"mmd-sessstate\">只读聊天记录</span></div>'
    h += '<div class=\"mmd-sesslist\">'
    if (P.chatSnapshot && P.chatSnapshot.nodes && P.chatSnapshot.nodes.length) {
      h += snapHtml(P.chatSnapshot)
    } else {
      ;(P.messages || []).forEach(function (m) {
        if (m.role === 'user') {
          h += '<div class=\"mmd-chat mmd-chat-user\"><div class=\"mmd-chat-bubble\">' + esc(m.text || '') + '</div></div>'
          if (m.time) { var d = new Date(m.time); var tm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); h += '<div class=\"mmd-chat-meta\">' + tm + '</div>' }
        } else if (m.role === 'assistant') {
          h += '<div class=\"mmd-chat mmd-chat-assistant mmd-docpage-prose\">' + mdRender(m.text || '') + '</div>'
        } else if (m.role === 'tool-call') {
          var isCmd = /bash|pwsh|powershell|shell|command/i.test(String(m.name || ''))
          h += '<div class=\"mmd-chat mmd-chat-tool\">' + (isCmd ? '>_ 执行了命令' : '✧ 已调用工具') + '</div>'
        }
      })
      if (!(P.messages || []).length) h += '<div class=\"mmd-loading\">这个会话没有可显示的消息</div>'
    }
    h += '</div>'
    wrap.innerHTML = h
    app.appendChild(wrap)
    return
  }

  var state = { tree: P.tree, collapsed: {}, layoutMode: 'logic' }
  var zoom = { scale: 1, tx: 0, ty: 0 }
  var app = document.getElementById('app'); app.innerHTML = ''
  var top = document.createElement('div'); top.className = 'canvastop'
  var crumb = document.createElement('div'); crumb.className = 'crumb'
  P.crumbs && P.crumbs.forEach(function (c, i) {
    if (i > 0) { var sp = document.createElement('span'); sp.className = 'sep'; sp.textContent = '›'; crumb.appendChild(sp) }
    if (c.href) { var a = document.createElement('a'); a.className = 'crumb-btn'; a.href = c.href; a.textContent = c.title; crumb.appendChild(a) }
    else { var b = document.createElement('b'); b.textContent = c.title; crumb.appendChild(b) }
  })
  top.appendChild(crumb)
  var dock = document.createElement('div'); dock.className = 'layoutdock'
  ;[['logic', '逻辑图'], ['mind', '思维导图']].forEach(function (it) {
    var btn = document.createElement('button'); btn.className = 'layicon'; btn.title = it[1]; btn.textContent = it[0] === 'logic' ? '目' : '脑'
    btn.addEventListener('click', function () { state.layoutMode = it[0]; renderAll() })
    dock.appendChild(btn)
  })
  top.appendChild(dock)
  app.appendChild(top)

  var canvas = document.createElement('div'); canvas.className = 'canvas'
  var world = document.createElement('div'); world.className = 'world'
  world.style.position = 'absolute'; world.style.left = '50%'; world.style.top = '50%'; world.style.transformOrigin = '0 0'
  canvas.appendChild(world); app.appendChild(canvas)

  function pruneWith(node, collapsed) {
    if (!node) return node
    var kids = collapsed[node.id] ? [] : (node.children || []).map(function (k) { return pruneWith(k, collapsed) })
    return Object.assign({}, node, { children: kids })
  }
  function applyZoom() { world.style.transform = 'translate(' + zoom.tx + 'px,' + zoom.ty + 'px) scale(' + zoom.scale + ')' }

  var nodesById = {}
  ;(function index(n) { if (!n) return; nodesById[n.id] = n; (n.children || []).forEach(index) })(P.tree)

  function showFile(path) {
    var d = (P.docs || {})[path]
    if (!d) { showModal('<div class=\"mmd-loading\">文件不存在：' + esc(path) + '</div>'); return }
    var body = ''
    if (d.kind === 'md') body = '<div class=\"mmd-docpage-prose\">' + mdRender(d.text || '') + '</div>'
    else if (d.kind === 'image') body = '<img class=\"mmd-file-img\" src=\"' + esc(d.src) + '\">'
    else if (d.kind === 'pdf') body = '<iframe class=\"mmd-file-pdf\" src=\"' + esc(d.src) + '\"></iframe>'
    else if (d.kind === 'excel') body = (d.sheets || []).map(function (sh) { return '<div class=\"mmd-xls-tab\">' + esc(sh.name) + '</div><table class=\"mmd-xtable\">' + (sh.rows || []).map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>' }).join('') + '</tr>' }).join('') + '</table>' }).join('')
    else if (d.kind === 'word') body = (d.blocks || []).map(function (b) { return b.type === 'table' ? '<table class=\"mmd-xtable\">' + (b.rows || []).map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>' }).join('') + '</tr>' }).join('') + '</table>' : '<p class=\"mmd-word-p\">' + esc(b.text) + '</p>' }).join('')
    else if (d.kind === 'text') body = (d.truncated ? '<div class=\"mmd-file-text notice\">文本超过 200KB，已截断显示前 200KB（共 ' + esc(d.bytes || 0) + ' 字节）</div>' : '') + '<pre class=\"mmd-file-text\">' + esc(d.text || '') + '</pre>'
    else body = '<div class=\"mmd-loading\">不支持预览</div>'
    showModal(body, path)
  }
  function showModal(bodyHtml, title) {
    var old = document.querySelector('.mmd-export-modal'); if (old) old.remove()
    var bg = document.createElement('div'); bg.className = 'mmd-export-modal'
    bg.innerHTML = '<div class=\"mmd-docpage\"><div class=\"mmd-docpage-hdr\"><div class=\"mmd-docpage-title\">' + esc(title || '') + '</div><span class=\"grow\"></span><button class=\"mmd-docpage-close\">✕</button></div><div class=\"mmd-docpage-body\">' + bodyHtml + '</div></div>'
    bg.addEventListener('click', function (e) { if (e.target === bg || e.target.className === 'mmd-docpage-close') bg.remove() })
    document.body.appendChild(bg)
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var m = document.querySelector('.mmd-export-modal'); if (m) m.remove() } })

  canvas.addEventListener('click', function (e) {
    var foldEl = e.target.closest && e.target.closest('[data-fold]')
    if (foldEl) { var fi = foldEl.getAttribute('data-fold'); state.collapsed[fi] = !state.collapsed[fi]; renderAll(); return }
    var el = e.target.closest && e.target.closest('.md-node'); if (!el) return
    var node = nodesById[el.getAttribute('data-id')]; if (!node) return
    var k = kindOfNode(node)
    if (k === 'doc') {
      if (node.docRef.kind === 'url') { if (/^https?:\\/\\//i.test(String(node.docRef.url || ''))) window.open(node.docRef.url, '_blank', 'noopener'); else showModal('<div class=\"mmd-loading\">只允许 http(s) 链接</div>', '链接'); return }
      showFile(node.docRef.path); return
    }
    if (k === 'map') { var ml = (P.mapLinks || {})[node.mapRef.mapId]; if (ml) location.href = ml; else showModal('<div class=\"mmd-loading\">子导图未导出</div>', node.text); return }
    if (k === 'sess') { var sl = (P.sessionLinks || {})[node.sessionRef.sessionId]; if (sl) location.href = sl; return }
  })
  canvas.addEventListener('wheel', function (e) { e.preventDefault(); zoom.scale = Math.min(3, Math.max(0.1, zoom.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); applyZoom() }, { passive: false })
  var drag = null
  canvas.addEventListener('mousedown', function (e) { if (e.target.closest('.md-node')) return; drag = { x: e.clientX, y: e.clientY, tx: zoom.tx, ty: zoom.ty } })
  window.addEventListener('mousemove', function (e) { if (!drag) return; zoom.tx = drag.tx + e.clientX - drag.x; zoom.ty = drag.ty + e.clientY - drag.y; applyZoom() })
  window.addEventListener('mouseup', function () { drag = null })

  var fitDone = false
  function renderAll() {
    world.innerHTML = ''
    var vtree = pruneWith(state.tree, state.collapsed)
    var flat = flatten(vtree)
    var SIZE = {}
    flat.forEach(function (it) {
      var node = it.node
      var el = document.createElement('div')
      el.setAttribute('data-id', node.id)
      el.className = nodeClassOf(node, { depth: it.depth, sessionState: undefined })
      var html = nodeHtml(node, {
        depth: it.depth,
        index: it.depth === 1 ? (vtree.children || []).indexOf(node) : 0,
        docInfo: node.docRef ? { title: (node.docRef.title || (node.docRef.path || node.docRef.url || '').split(/[\\/]/).pop() || '文档'), preview: node.docRef.preview || '' } : undefined,
        sessionTitle: node.sessionRef && P.sessions && P.sessions[node.sessionRef.sessionId] ? P.sessions[node.sessionRef.sessionId].title : undefined,
        activity: '', sessionStatus: undefined, updatedAt: undefined, cwd: P.cwd || '',
      })
      if ((node.children || []).length) html += '<span class=\"mmd-collapse' + (state.collapsed[node.id] ? ' in' : '') + '\" data-fold=\"' + esc(node.id) + '\">' + (state.collapsed[node.id] ? '＋' : '−') + '</span>'
      el.innerHTML = html
      world.appendChild(el)
      var r = el.getBoundingClientRect()
      SIZE[node.id] = { w: r.width || 10, h: r.height || 24 }
    })
    var out = computeLayout({ root: vtree, flat: flat, measure: function (id) { return SIZE[id] || { w: 10, h: 24 } }, mode: state.layoutMode })
    flat.forEach(function (it) { var e = world.querySelector('[data-id=\"' + (window.CSS && CSS.escape ? CSS.escape(it.node.id) : it.node.id) + '\"]'); var p = out.pos[it.node.id]; if (e && p) { e.style.left = p.x + 'px'; e.style.top = p.y + 'px' } })
    ;(out.edges || []).forEach(function (ed) { edgeSegments(ed).forEach(function (s) { var st = segStyle(s); if (!st) return; var d = document.createElement('div'); Object.assign(d.style, st); world.appendChild(d) }) })
    if (!fitDone && flat.length) {
      fitDone = true
      var b = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9 }
      flat.forEach(function (it) { var p = out.pos[it.node.id], s = SIZE[it.node.id]; if (!p) return; b.minX = Math.min(b.minX, p.x - s.w / 2); b.maxX = Math.max(b.maxX, p.x + s.w / 2); b.minY = Math.min(b.minY, p.y - s.h / 2); b.maxY = Math.max(b.maxY, p.y + s.h / 2) })
      var cw = window.innerWidth || 1200, ch = window.innerHeight || 700
      zoom.scale = Math.min(1, Math.min(cw / Math.max(300, b.maxX - b.minX + 200), ch / Math.max(200, b.maxY - b.minY + 200)) * 0.9)
    }
    applyZoom()
  }
  renderAll()
})()
`

export function buildViewerJs() {
  const parts = [
    src('../shared/filekinds.js'),
    src('../client/lib/escapeHtml.js'),
    src('../client/lib/mdRender.js'),
    src('../client/lib/mindmapModel.js'),
    src('../client/lib/layout.js'),
  ]
  return parts.join('\n') + '\n' + CORE
}

export function buildViewerCss() {
  const base = readFileSync(join(here, '../client/styles/preview-port.css'), 'utf8')
  return base + `
/* export viewer */
:root{--dsw-alias-bg-base:#ffffff;--dsw-alias-bg-overlay:#ffffff;--dsw-alias-bg-layer-1:#f6f6f6;--dsw-alias-bg-layer-2:#eef1f6;--dsw-alias-label-primary:#1f2328;--dsw-alias-label-secondary:#6b7280;--dsw-alias-border-l1:#e5e7eb;--dsw-alias-border-l2:#d1d5db;--dsw-alias-brand-primary:#3b6fe0;--dsw-alias-state-success-primary:#22a06b;--dsw-alias-state-warn-primary:#d97706;--dsw-alias-state-error-primary:#e64553;--dsw-alias-state-idle-primary:#9aa3b2}
html,body{margin:0;height:100%;background:#f6f6f6;color:#1f2328;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}
#app{position:fixed;inset:0;overflow:hidden;background:#f6f6f6}
.mmd-export-modal{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}
.mmd-export-modal .mmd-docpage{position:relative;left:auto;top:auto;transform:none;max-height:88vh}
.mmd-sesspage{position:fixed;inset:0;overflow:auto;padding:24px 28px;background:#f6f6f6}
.mmd-sesshead{max-width:900px;margin:0 auto 14px;display:flex;align-items:baseline;gap:12px}
.mmd-sesshead h1{font-size:18px;margin:0}
.mmd-sessback{font-size:12.5px;color:#3b6fe0;text-decoration:none}
.mmd-sessstate{font-size:12px;color:#8a94a6;margin-left:auto}
.mmd-sesspage .mmd-sesslist{max-width:900px;margin:0 auto}
.mmd-chat{max-width:820px;margin:6px auto;line-height:1.7;font-size:13.5px}
.mmd-chat-user{display:flex;justify-content:flex-end}
.mmd-chat-bubble{background:#e8f0fe;color:#1f2328;border-radius:12px;padding:8px 12px;white-space:pre-wrap;max-width:78%}
.mmd-chat-meta{max-width:820px;margin:2px auto 10px;text-align:right;font-size:11px;color:#9aa3b2}
.mmd-chat-assistant{margin:10px auto;color:#1f2328}
.mmd-chat-assistant p{margin:8px 0}
.mmd-chat-assistant code{background:#f0f2f5;border-radius:4px;padding:1px 5px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px}
.mmd-chat-assistant pre{background:#f0f2f5;border-radius:8px;padding:10px 12px;overflow:auto;font-size:12.5px}
.mmd-chat-assistant h1,.mmd-chat-assistant h2,.mmd-chat-assistant h3{margin:14px 0 6px;line-height:1.4}
.mmd-chat-tool{font-size:12px;color:#8a94a6;white-space:pre-wrap}
.mmd-chat-result{opacity:.7}
.crumb a.crumb-btn{color:var(--dsw-alias-label-secondary);text-decoration:none}
`
}
