/**
 * dsh-ym-mindmap — MindMapView（conversation.view 的主体）。
 *
 * 自绘 XMind 逻辑图画布（preview 移植）：
 *   - 布局：computeLayout / edgeSegments / segStyle（量 DOM 后摆绝对坐标）
 *   - 编辑：treeOps 纯函数 + history 撤销重做 + 键盘快捷键 + 拖拽换父级 → 防抖 POST /save
 *   - 导航：子导图点击前往（GET /map）+ 多级面包屑（pathStack）可点回退
 *   - 会话：点卡片 uiWorkspace.openSession；状态 4 态 + 「正在做什么」+ 5s 轮询
 *   - 绑定：右键挂文档（/list 或 URL）/ 绑会话 / 解绑 / 拖 .md 进节点
 */
import { BASE, TOOL_PREFIX } from '../../shared/constants.js'
import { fileKindOf, FILE_KIND_LABEL, FILE_KIND_ICON } from '../../shared/filekinds.js'
import { createPortal } from 'react-dom'
import { nodeHtml, nodeClassOf, flatten, bareRenameText, nodeColor } from '../lib/mindmapModel.js'
import { computeLayout, edgeSegments, segStyle } from '../lib/layout.js'
import { mdRender } from '../lib/mdRender.js'
import { addChild, addSibling, addParent, renameNode, removeNode, toggleFold, reparent, findNode, cloneTree, isFolded } from '../lib/treeOps.js'
import { createHistory } from '../lib/history.js'
import { shortcutOf } from '../lib/shortcuts.js'
import { stateOf as sessionStateOf } from '../lib/sessionState.js'
import { sessionFileAddress } from '../lib/fileAddress.js'
import { buildBranchPrompt, countSubtree } from '../lib/branchPrompt.js'
import { mergeChildMapIntoParent } from '../lib/mapMerge.js'

export function isHttpUrl(url) { return /^https?:\/\//i.test(String(url ?? '')) }

export async function loadWorkspaceMap(workspaceId) {
  const res = await fetch(`${BASE}/workspace?workspaceId=${encodeURIComponent(workspaceId)}`)
  return res.json()
}
export async function createNewMap(workspaceId) {
  const res = await fetch(`${BASE}/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId }) })
  return res.json()
}
export async function saveMap(workspaceId, tree, mapId) {
  const payload = mapId ? { workspaceId, tree, mapId } : { workspaceId, tree }
  const res = await fetch(`${BASE}/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  return res.json()
}
export async function loadDocRaw(workspaceId, path) {
  const res = await fetch(`${BASE}/docraw?workspaceId=${encodeURIComponent(workspaceId)}&path=${encodeURIComponent(path)}`)
  return res.json()
}
export async function saveDocRaw(workspaceId, path, content) {
  const res = await fetch(`${BASE}/docraw/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, path, content }) })
  return res.json()
}
export async function loadChildMap(workspaceId, mapId) {
  const res = await fetch(`${BASE}/map?workspaceId=${encodeURIComponent(workspaceId)}&mapId=${encodeURIComponent(mapId)}`)
  return res.json()
}
export async function createChildMap(workspaceId, title, mapId) {
  const body = mapId ? { workspaceId, title, mapId } : { workspaceId, title }
  const res = await fetch(`${BASE}/map/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return res.json()
}
export async function loadSessionActivity(sessionId) {
  const res = await fetch(`${BASE}/session-activity?sessionId=${encodeURIComponent(sessionId)}`)
  return res.json()
}
export async function loadSessionMessages(sessionId, limit = 120) {
  const res = await fetch(`${BASE}/session-messages?sessionId=${encodeURIComponent(sessionId)}&limit=${limit}`)
  return res.json()
}
export async function loadFilePreview(workspaceId, path) {
  const res = await fetch(`${BASE}/file-preview?workspaceId=${encodeURIComponent(workspaceId)}&path=${encodeURIComponent(path)}`)
  return res.json()
}
/** 新建本地 .md（POST /docraw/new）。path 相对工作区根；父目录自动建；已存在 → 400。 */
export async function newDocFile(workspaceId, path, content) {
  const res = await fetch(`${BASE}/docraw/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, path, content }) })
  return res.json()
}
/** 新建文件夹（POST /folder/new）。 */
export async function newFolder(workspaceId, path) {
  const res = await fetch(`${BASE}/folder/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, path }) })
  return res.json()
}

export function viewStateOf(map) { return map && map.exists ? 'canvas' : 'empty' }

/** 从 useWorkspaces 快照（{items:[{workspaceId,title,sessionIds}]}）按 sessionId 找 workspaceId。 */
export function workspaceIdFromSnapshot(snapshot, sessionId) {
  for (const w of (snapshot?.items ?? [])) if ((w.sessionIds ?? []).includes(sessionId)) return w.workspaceId ?? w.id ?? ''
  return ''
}
export function workspaceIdFromSession(session, workspaces) {
  const cwd = session?.cwd ?? session?.workspacePath ?? ''
  const hit = (workspaces ?? []).find((w) => w.path === cwd)
  return hit ? hit.id : ''
}

/** 折叠：把 folded 节点的 children 临时藏掉（不动原树）。 */
export function pruneFolded(node) {
  if (!node) return node
  const kids = isFolded(node) ? [] : (node.children ?? []).map(pruneFolded)
  return { ...node, children: kids }
}

// ─────────────────────────────────────────────────────────────
// React 组件
// ─────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────
// 「从对话生成」发给新会话的那句提示词（带上 workspaceId + 结构约束）
// ─────────────────────────────────────────────────────────────

export function genPrompt(workspaceId) {
  // dev 包的工具名带 TOOL_PREFIX（如 mindmap_dev_read），命名空间与正式包隔离。
  const T = TOOL_PREFIX || 'mindmap_'
  const wid = workspaceId ? `\nworkspaceId = ${workspaceId}（${T}* 工具直接传这个，不用再猜；也可以省略，工具会按本会话 cwd 自动解析）` : ''
  return [
    '请帮我用 mindmap 工具给当前工作区画一张思维导图。',
    wid,
    '步骤：',
    `1) 先 ${T}read 看现在的导图。exists=false（tree=null）就是还没有导图 → 从头建。`,
    `2) 用 ${T}doc_list 看工作区里的 .md 文档（很多时可传 dir 缩到某个子目录），靠它们归纳主题。`,
    '3) 结构：1 个主题 = 根节点；**一级分支 3–8 个**（按项目/主题分，不要按目录结构照抄）；每个分支 2–5 条要点。',
    '4) 关键文档可以挂到节点上：行尾写 %%doc:file:<相对工作区的路径>%%；别给每个文件都挂。',
    `5) 会话节点只列**未归档**的：先 ${T}session_list，取 archived=false 的；行尾写 %%session:<sessionId>%%。`,
    `6) 最后 ${T}save 写回 .dsh/mindmap.md（传 markdown 或 tree）。`,
    `写完可再 ${T}read 回读确认。`,
  ].join('\n')
}

export function createMindMapView(React, extras = {}) {
  const h = React.createElement

  return function MindMapView(props) {
    const { sessionId, t } = props
    const [workspaceId, setWorkspaceId] = React.useState('')
    const [map, setMap] = React.useState(null)
    const [phase, setPhase] = React.useState('loading')
    const [tick, setTick] = React.useState(0)
    const [genNote, setGenNote] = React.useState('')
    const rootRef = React.useRef(null)

    // 遮住 DSH 的对话输入框：挂上 data-mindmap-active（同 workflow-lite 的做法）
    React.useLayoutEffect(() => {
      const host = rootRef.current && rootRef.current.closest && rootRef.current.closest('[data-conversation-content]')
      if (!host) return undefined
      host.setAttribute('data-mindmap-active', '')
      return () => { try { host.removeAttribute('data-mindmap-active') } catch { /* ignore */ } }
    }, [phase])

    const snapshot = typeof props.useWorkspaces === 'function' ? props.useWorkspaces((s) => s) : undefined
    // 实时会话状态（running / pendingInteraction / completionFailed）：DSH 的 useSessionStatus 根 hook
    const sessionStatus = typeof props.useSessionStatus === 'function' ? props.useSessionStatus((s) => s) : undefined
    React.useEffect(() => {
      const id = props.workspaceId || workspaceIdFromSnapshot(snapshot, sessionId || '')
      if (id) setWorkspaceId(id)
    }, [snapshot, sessionId])

    React.useEffect(() => {
      if (!workspaceId) return
      let alive = true
      setPhase('loading')
      ;(props.load ?? loadWorkspaceMap)(workspaceId).then((m) => {
        if (!alive) return
        setMap(m); setPhase(viewStateOf(m))
      }).catch(() => { if (alive) setPhase('error') })
      return () => { alive = false }
    }, [workspaceId, tick])

    const onCreate = () => {
      ;(props.createNew ?? createNewMap)(workspaceId).then(() => setTick((n) => n + 1))
    }
  const GEN_PROMPT = genPrompt(workspaceId)
  const onGenerate = async () => {
    try {
      if (!uiWorkspace || typeof uiWorkspace.connectWorkspace !== 'function') { setGenNote('当前没有 uiWorkspace 服务'); return }
      setGenNote('正在新建会话…')
      const sid = await uiWorkspace.connectWorkspace(workspaceId)
      if (typeof uiWorkspace.openSession === 'function') uiWorkspace.openSession(sid)
      const scoped = sessions && typeof sessions.scope === 'function' ? sessions.scope(sid) : undefined
      const conv = scoped && typeof scoped.get === 'function' ? scoped.get('conversation') : undefined
      if (!conv || typeof conv.send !== 'function') { setGenNote('会话已新建，但发送提示词失败：没有 conversation 服务'); return }
      await conv.send(GEN_PROMPT)
      setGenNote('已新建会话并发送提示词')
    } catch (e) { setGenNote('从对话生成失败：' + (e && e.message ? e.message : e)) }
  }

    const uiWorkspace = props.uiWorkspace || extras.uiWorkspace
    const sidebarRight = props.sidebarRight || extras.sidebarRight
    const betterSidebar = props.betterSidebar || extras.betterSidebar
    const uiConversation = props.uiConversation || extras.uiConversation
    const sessions = props.sessions || extras.sessions

    if (phase === 'loading') return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef }, h('div', { className: 'mmd-loading' }, '…'))
    if (phase === 'error') return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef }, '读取导图失败')
    if (phase === 'empty') {
      return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef },
        h(EmptyStateView, { React, onCreate, onGenerate, t }),
        genNote ? h('div', { className: 'mmd-toast' }, genNote) : null)
    }
    return h('div', { className: 'dsh-ym-mindmap-root', ref: rootRef },
      h(MindMapCanvas, { React, map, workspaceId, t, uiWorkspace, sidebarRight, betterSidebar, uiConversation, sessions, sessionStatus, sessionId, onReload: () => setTick((n) => n + 1) }))
  }
}

// ── 空状态（preview 的 #emptyState）─────────────────────────────
export function EmptyStateView({ React, onCreate, onGenerate, t }) {
  const h = React.createElement
  return h('div', { className: 'mmd-empty', style: { position: 'absolute', inset: 0, zIndex: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 14, textAlign: 'center' } },
    h('div', { style: { fontSize: 44 } }, '🧭'),
    h('div', { style: { fontSize: 16, fontWeight: 700, color: 'var(--dsw-alias-label-primary)' } }, '这个工作区还没有思维导图'),
    h('div', { style: { fontSize: 12.5, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.8 }, dangerouslySetInnerHTML: { __html: '一个工作区一张图 · 存在 <code>.dsh/mindmap.md</code><br>新建后会得到一张只有中心节点「新主题」的空导图' } }),
    h('div', { style: { display: 'flex', gap: 8, marginTop: 4 } },
      h('button', { style: { background: 'var(--dsw-alias-brand-primary)', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer' }, onClick: onCreate }, '＋ 新建思维导图'),
      h('button', { style: { background: 'var(--dsw-alias-bg-overlay)', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer', color: 'var(--dsw-alias-label-primary)' }, onClick: onGenerate }, '从对话生成'),
    ),
    h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', opacity: 0.7 } }, '也可以直接问 AI：「帮我画一张思维导图」'),
  )
}

// ── 画布（preview 的 .canvas + .canvastop）──────────────────────
export function MindMapCanvas({ React, map, workspaceId, t, uiWorkspace, sidebarRight, betterSidebar, uiConversation, sessions, sessionStatus, sessionId, onReload }) {
  const h = React.createElement
  const canvasRef = React.useRef(null)
  const worldRef = React.useRef(null)

  const [tree, setTree] = React.useState(map?.tree ?? null)
  const [pos, setPos] = React.useState({})
  const [edges, setEdges] = React.useState([])
  const [selected, setSelected] = React.useState(null)
  const [ctx, setCtx] = React.useState(null)   // {id,x,y}
  const [zoom, setZoom] = React.useState({ scale: 1, tx: 0, ty: 0 })
  const [docModal, setDocModal] = React.useState(null)  // {path, content, mode}
  const [fileModal, setFileModal] = React.useState(null) // {path, loading, data|error}（图片/Excel/PDF/Word 预览）
  const [sessModal, setSessModal] = React.useState(null) // {sessionId, loading, data|error}
  const [renaming, setRenaming] = React.useState(null)  // {id, value}
  const [panel, setPanel] = React.useState(null)       // {type:'doc'|'sess', nodeId}
  const [aiBusy, setAiBusy] = React.useState(false)
  const [aiError, setAiError] = React.useState('')
  const [mergeDialog, setMergeDialog] = React.useState(null)   // { mapId } | null（子导图重新拼接确认）
  const [mergeBusy, setMergeBusy] = React.useState(false)
  const [mergeError, setMergeError] = React.useState('')
  const [missing, setMissing] = React.useState(null)   // {nodeId, path}
  const [notice, setNotice] = React.useState('')
  const [exportState, setExportState] = React.useState(null) // {pct, text, error}
  const [pathStack, setPathStack] = React.useState([]) // [{mapId, title}]
  const [liveSessions, setLiveSessions] = React.useState(map?.sessions ?? [])
  const [activity, setActivity] = React.useState({})
  const dragRef = React.useRef(null)
  const saveTimer = React.useRef(null)
  const renameInputRef = React.useRef(null)
  const zoomRef = React.useRef(zoom)
  zoomRef.current = zoom
  // U3：布局模式「逻辑图（右展开）| 思维导图（左右两翼）」——按工作区记在 localStorage
  const layoutKey = `dsh-ym-mindmap:layout:${workspaceId || ''}`
  const [layoutMode, setLayoutMode] = React.useState(() => { try { return localStorage.getItem(layoutKey) === 'mind' ? 'mind' : 'logic' } catch { return 'logic' } })
  const changeLayoutMode = (m) => { try { localStorage.setItem(layoutKey, m) } catch { /* ignore */ } ; setLayoutMode(m) }

  const histRef = React.useRef(null)
  if (histRef.current === null) histRef.current = createHistory(map?.tree ?? null, 50)

  React.useEffect(() => {
    histRef.current = createHistory(map?.tree ?? null, 50)
    setTree(map?.tree ?? null)
    setSelected(null); setCtx(null); setPathStack([]); setNotice('')
    setSessModal(null)
    setLiveSessions(map?.sessions ?? [])
  }, [map])

  // D-02：改名框一弹出就全选一次（只在 renaming.id 变化时做，不能在每次重渲染都 select，否则连续打字每个字都被替换）
  React.useEffect(() => {
    const el = renameInputRef.current
    if (!el || !renaming) return
    try { el.focus(); el.select() } catch { /* ignore */ }
  }, [renaming?.id])

  // ── 编辑：commit / undo / redo / 防抖 save ──────────────────
  const scheduleSave = (nextTree) => {
    clearTimeout(saveTimer.current)
    // D-06：在子导图里就带 mapId 写回 <ws>/.dsh/mindmaps/<mapId>.md；在主图里照旧写 .dsh/mindmap.md
    const mapId = pathStack.length ? pathStack[pathStack.length - 1].mapId : undefined
    saveTimer.current = setTimeout(() => { saveMap(workspaceId, nextTree, mapId).catch(() => {}) }, 300)
  }
  const commit = (next) => {
    if (!next) return
    histRef.current.push(next)
    setTree(next)
    scheduleSave(next)
  }
  const doUndo = () => { if (!histRef.current.canUndo) return; const prev = histRef.current.undo(); setTree(prev); scheduleSave(prev) }
  const doRedo = () => { if (!histRef.current.canRedo) return; const next = histRef.current.redo(); setTree(next); scheduleSave(next) }

  const pickNewNode = (before, after) => {
    const ids = new Set(flatten(before).map((x) => x.node.id))
    const hit = flatten(after).find((x) => !ids.has(x.node.id))
    return hit ? hit.node : null
  }
  const doAddChild = (id) => {
    const next = addChild(tree, id)
    commit(next)
    const created = pickNewNode(tree, next)
    if (created) { setSelected(created.id); setRenaming({ id: created.id, value: created.text }) }
  }
  const doAddSibling = (id) => {
    const next = addSibling(tree, id)
    commit(next)
    const created = pickNewNode(tree, next)
    if (created) { setSelected(created.id); setRenaming({ id: created.id, value: created.text }) }
  }
  const doAddParent = (id) => {
    const next = addParent(tree, id)
    commit(next)
    const created = pickNewNode(tree, next)
    if (created) { setSelected(created.id); setRenaming({ id: created.id, value: created.text }) }
  }
  const doRename = (id) => { const n = findNode(tree, id); if (n) setRenaming({ id, value: bareRenameText(n.text) }) }
  const applyRename = () => {
    if (!renaming) return
    const text = String(renaming.value ?? '').trim() || '未命名'
    if (text !== findNode(tree, renaming.id)?.text) commit(renameNode(tree, renaming.id, text))
    setRenaming(null)
  }
  const doRemove = (id) => { commit(removeNode(tree, id)); setSelected(null) }
  const doToggleFold = (id) => commit(toggleFold(tree, id))
  const doUnbindDoc = (id) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.docRef = null; n.markers = (n.markers ?? []).filter((m) => !/^doc:/.test(m))
    commit(next)
  }
  const doUnbindSess = (id) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.sessionRef = null; n.markers = (n.markers ?? []).filter((m) => !/^session:/.test(m))
    commit(next)
  }
  const doUnbindMap = (id) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.mapRef = null; n.markers = (n.markers ?? []).filter((m) => !/^(map:|map-summary:)/.test(m))
    commit(next)
  }
  const bindDocLocal = (nodeId, path, meta) => {
    const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
    n.docRef = { kind: 'local', path, ...(meta && meta.title ? { title: meta.title } : {}), ...(meta && meta.preview ? { preview: meta.preview } : {}) }; n.sessionRef = null; n.mapRef = null
    n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
    commit(next)
  }
  const bindDocUrl = (nodeId, url, meta) => {
    if (!isHttpUrl(url)) { setNotice('只允许 http(s) 链接'); return }
    const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
    n.docRef = { kind: 'url', url, ...(meta && meta.title ? { title: meta.title } : {}), ...(meta && meta.preview ? { preview: meta.preview } : {}) }; n.sessionRef = null; n.mapRef = null
    n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
    commit(next)
  }
  const bindSession = (nodeId, sessionId) => {
    const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
    n.sessionRef = { sessionId }; n.docRef = null; n.mapRef = null
    n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
    commit(next)
  }
  // 新建子导图：POST /map/new → 拿到 mapId → 把节点挂上 mapRef（互斥，清 docRef/sessionRef）
  const doCreateChildMap = async (nodeId) => {
    const node = findNode(tree, nodeId)
    if (!node) return
    const title = bareRenameText(node.text) || '子主题'
    try {
      const r = await createChildMap(workspaceId, title)
      if (!r || r.ok === false || !r.mapId) { setNotice('创建子导图失败：' + ((r && r.error) || '未知错误')); return }
      const next = cloneTree(tree); const n = findNode(next, nodeId); if (!n) return
      n.mapRef = { mapId: r.mapId }
      n.docRef = null; n.sessionRef = null
      n.markers = (n.markers ?? []).filter((m) => !/^(doc:|session:|map:|map-summary:)/.test(m))
      commit(next)
      setNotice(`已创建子导图「${title}」（.dsh/mindmaps/${r.mapId}.md）→ 点卡片前往`)
    } catch (e) { setNotice('创建子导图失败：' + (e && e.message ? e.message : e)) }
  }

  // ── 会话状态 / 正在做什么 ─────────────────────────────────
  const sessionSnapOf = (sessionId) => {
    const hit = (liveSessions ?? []).find((s) => s.sessionId === sessionId)
    if (!hit) return 'archived'
    // 优先用 useSessionStatus 的实时状态（/workspace 的 sessionHeader 没有 running 字段，永远是旧快照）
    let st
    try { st = sessionStatus && typeof sessionStatus.get === 'function' ? sessionStatus.get(sessionId) : undefined } catch { /* ignore */ }
    if (st) {
      if (st.running === true) return 'running'
      if (st.pendingInteraction) return 'pending'
      if (st.completionFailed) return 'error'
      if (st.running === false) return 'idle'
    }
    return sessionStateOf(hit)
  }
  const sessionTitleOf = (sessionId) => (liveSessions ?? []).find((s) => s.sessionId === sessionId)?.title ?? ''
  const openSessionById = (sessionId) => {
    if (uiWorkspace && typeof uiWorkspace.openSession === 'function') { uiWorkspace.openSession(sessionId); return }
    try { window.dispatchEvent(new CustomEvent('mmd-open-session', { detail: sessionId })) } catch { /* ignore */ }
    setNotice('没有 uiWorkspace 服务，已派发 mmd-open-session 事件')
  }
  // 点会话节点 → 弹窗看这个会话的消息
  const openSessionModal = async (sessionId) => {
    setSessModal({ sessionId, loading: true })
    try {
      const j = await loadSessionMessages(sessionId)
      if (!j || j.ok === false) setSessModal({ sessionId, error: (j && j.error) || '读取会话失败' })
      else setSessModal({ sessionId, data: j })
    } catch (e) { setSessModal({ sessionId, error: String(e) }) }
  }
  // 点会话节点 → 用 DSH 自己的会话浮窗（官方的会话界面，同一套 Chat 视图）
  // 地址是 dsh-client-ui-subagent 的 sidebar chat：dsh-resource://subagentchat/session/<sessionId>
  const openSessionFloat = (sessionId) => {
    if (sidebarRight && typeof sidebarRight.openResource === 'function') {
      try {
        const wasExpanded = typeof sidebarRight.isExpanded === 'function' ? sidebarRight.isExpanded() : undefined
        sidebarRight.openResource(`dsh-resource://subagentchat/session/${encodeURIComponent(sessionId)}`)
        // 默认浮窗很小（380×300）：找到刚开的 tab，按窗口大小把它浮出来（float(tabId, rect)）。
        let tab
        try {
          const act = typeof sidebarRight.active === 'function' ? sidebarRight.active() : undefined
          if (act && act.kind === 'subagentchat') tab = act
          if (!tab) {
            const sid = sidebarRight.mounted && typeof sidebarRight.mounted.getSnapshot === 'function' ? sidebarRight.mounted.getSnapshot() : undefined
            const tabs = sid && typeof sidebarRight.tabsIn === 'function' ? (sidebarRight.tabsIn(sid) || []) : []
            tab = tabs.filter((t) => t && t.kind === 'subagentchat').slice(-1)[0]
          }
        } catch { /* ignore */ }
        if (tab && typeof sidebarRight.float === 'function') {
          const vw = window.innerWidth || 1280
          const vh = window.innerHeight || 800
          const width = Math.min(960, Math.max(560, Math.round(vw * 0.7)))
          const height = Math.min(760, Math.max(420, Math.round(vh * 0.78)))
          sidebarRight.float(tab.id, { x: Math.round((vw - width) / 2), y: Math.round((vh - height) / 2), width, height })
        }
        // openResource 的默认宿主是停靠侧栏（会展开右栏）；浮出来之后把自动展开的那一下收回去。
        if (wasExpanded === false && typeof sidebarRight.isExpanded === 'function' && sidebarRight.isExpanded() && typeof sidebarRight.toggleExpanded === 'function') sidebarRight.toggleExpanded()
        return true
      } catch (e) { setNotice('打不开会话浮窗：' + (e && e.message ? e.message : e)) }
    }
    return false
  }

  // 点 Word / Excel / txt 节点 → DSH 文档浮窗（已定方案 B）：
  //   openResource(file 地址) 先按停靠 tab 开 → 找刚开的 tab → float(tab.id, rect) 放大到 860×640 居中。
  // 注意：`float()` 只对停靠（host==='dock'）的 tab 生效（host!=='dock' 直接 return），
  // 所以不能一开始就 destination:'float'（那样是默认 380×300 的浮窗，再 float() 是空操作）。
  // TabRecord = { id, kind, contentId, title }，没有 address —— 资源 tab 的 contentId 就是地址本身。
  // openResource 抛错 / 不可用 → 返回 false，由调用方回落自家 FilePreviewModal（兜底）。
  const openFileFloat = (path) => {
    if (!sidebarRight || typeof sidebarRight.openResource !== 'function' || !sessionId) return false
    try {
      // dsh-resource://file/session/<sessionId>/<绝对路径>（DSH 0.4 要求绝对路径）
      const workspaceRoot = String(map?.path || '').replace(/[\\/]\.dsh[\\/].*$/, '')
      const addr = sessionFileAddress(sessionId, workspaceRoot, path)
      const wasExpanded = typeof sidebarRight.isExpanded === 'function' ? sidebarRight.isExpanded() : undefined
      sidebarRight.openResource(addr)   // 停靠开（会展开右栏），随后 float 出来
      let tab
      try {
        const act = typeof sidebarRight.active === 'function' ? sidebarRight.active() : undefined
        if (act && act.contentId === addr) tab = act
        if (!tab && typeof sidebarRight.tabsIn === 'function') {
          const tabs = sidebarRight.tabsIn(sessionId) || []
          tab = tabs.filter((x) => x && x.contentId === addr).slice(-1)[0]
        }
      } catch { /* ignore */ }
      if (tab && typeof sidebarRight.float === 'function') {
        const vw = window.innerWidth || 1280
        const vh = window.innerHeight || 800
        const w = Math.min(860, Math.round(vw * 0.92))
        const h = Math.min(640, Math.round(vh * 0.88))
        sidebarRight.float(tab.id, { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), width: w, height: h })
      }
      // 跟会话浮窗一样：openResource 默认会展开右栏，浮出来之后收回去
      if (wasExpanded === false && typeof sidebarRight.isExpanded === 'function' && sidebarRight.isExpanded() && typeof sidebarRight.toggleExpanded === 'function') sidebarRight.toggleExpanded()
      return true
    } catch (e) { return false }
  }

  // 点「在线 URL」文档节点 → 右侧 Sidebar 的 DSH 内置浏览器 tab（openTab('browser', { params: { url } })）。
  // 不开新窗口；内置浏览器不可用时退回 window.open。
  const openDocUrl = (url) => {
    if (!isHttpUrl(url)) { setNotice('只允许 http(s) 链接'); return }
    if (sidebarRight && typeof sidebarRight.openTab === 'function') {
      try { sidebarRight.openTab('browser', { params: { url } }); return } catch { /* fall through */ }
    }
    window.open?.(url, '_blank', 'noopener')
  }

  // 5s 轮询：会话状态 + 正在做什么（无订阅 API → 定时器）
  React.useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const m = await loadWorkspaceMap(workspaceId)
        if (!alive || !m || m.ok === false) return
        const ss = m.sessions ?? []
        setLiveSessions(ss)
        const next = {}
        await Promise.all(ss.map(async (s) => {
          try { const r = await loadSessionActivity(s.sessionId); if (r?.ok) next[s.sessionId] = r.activity || '' } catch { /* ignore */ }
        }))
        if (alive) setActivity(next)
      } catch { /* ignore */ }
    }
    load()
    const timer = setInterval(load, 5000)
    return () => { alive = false; clearInterval(timer) }
  }, [workspaceId])

  // ── 本地文档缩略（GET /thumb）→ docRef 的 title/preview ────
  const [thumbs, setThumbs] = React.useState({})
  React.useEffect(() => {
    if (!tree) return
    const paths = [...new Set(flatten(tree).filter((x) => x.node.docRef && x.node.docRef.kind !== 'url' && fileKindOf(x.node.docRef.path) === 'md').map((x) => x.node.docRef.path))]
    if (!paths.length) return
    let alive = true
    Promise.all(paths.map((p) => fetch(`${BASE}/thumb?workspaceId=${encodeURIComponent(workspaceId)}&path=${encodeURIComponent(p)}`).then((r) => r.json()).catch(() => null)))
      .then((list) => { if (!alive) return; const m = {}; list.forEach((t, i) => { if (t && t.ok !== false) m[paths[i]] = t }); setThumbs(m) })
    return () => { alive = false }
  }, [tree, workspaceId])

  // 折叠视图（隐藏 folded 节点的 children）+ 布局
  const visibleTree = React.useMemo(() => pruneFolded(tree), [tree])
  const flat = React.useMemo(() => flatten(visibleTree), [visibleTree])

  React.useLayoutEffect(() => {
    if (!tree || !worldRef.current) return
    // U3：world 上有 zoom 缩放（transform: scale），getBoundingClientRect 量出来是「缩放后」的尺寸 →
    // 要先除回 scale 才是真实节点尺寸，否则加节点后（zoom≠1 时）重排会把布局量歪（布局乱）。
    const zs = zoomRef.current?.scale || 1
    const m = (id) => {
      const el = worldRef.current.querySelector(`[data-id="${cssEsc(id)}"]`)
      const r = el ? el.getBoundingClientRect() : { width: 0, height: 0 }
      return { w: (r.width || 10) / zs, h: (r.height || 24) / zs }
    }
    const out = computeLayout({ root: visibleTree, flat, measure: m, mode: layoutMode })
    setPos(out.pos); setEdges(out.edges)
    if (out.issues && out.issues.length) setNotice(`布局检测：${out.issues.length} 处节点间距偏小`)
  }, [tree, layoutMode])

  // 初始 fit：用 useLayoutEffect（和上面的量尺寸同一个 commit，在浏览器绘制前把 zoom 设好，避免先以 scale=1 闪一帧再缩回）
  React.useLayoutEffect(() => { if (!canvasRef.current || Object.keys(pos).length === 0) return; fitView() }, [pos])

  // 缩放常量：下限 0.1（大图 fit 后可到 0.1+）、上限 3、每次 ×1.15 或 /1.15，避免加性步长在小子处相对步长过大。
  const ZOOM_MIN = 0.1
  const ZOOM_MAX = 3
  const clampZoom = (s) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s))

  const fitView = () => {
    const cw = canvasRef.current?.clientWidth || 1200
    const ch = canvasRef.current?.clientHeight || 700
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9
    for (const { node } of flat) {
      const p = pos[node.id]; if (!p) continue
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    }
    const bw = Math.max(300, maxX - minX + 400), bh = Math.max(200, maxY - minY + 300)
    const scale = Math.min(1, clampZoom(Math.min(cw / bw, ch / bh) * 0.9))
    setZoom({ scale, tx: 0, ty: 0 })
  }

  // ── 缩放/平移 ───────────────────────────────────────────────
  const onWheel = (e) => {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15
    const s = clampZoom((zoomRef.current?.scale ?? zoom.scale) * factor)
    setZoom((z) => ({ ...z, scale: s }))
  }
  const onMouseDown = (e) => {
    if (e.target.closest('.md-node') || e.target.closest('.canvastop')) return
    dragRef.current = { x: e.clientX, y: e.clientY, tx: zoom.tx, ty: zoom.ty }
  }
  React.useEffect(() => {
    const move = (e) => { if (!dragRef.current) return; setZoom({ ...zoom, tx: dragRef.current.tx + (e.clientX - dragRef.current.x), ty: dragRef.current.ty + (e.clientY - dragRef.current.y) }) }
    const up = () => { dragRef.current = null }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  })

  // ── 点击分流 ────────────────────────────────────────────────
  const onCanvasClick = (e) => {
    const foldEl = e.target.closest && e.target.closest('[data-fold]')
    if (foldEl) { e.stopPropagation(); doToggleFold(foldEl.getAttribute('data-fold')); return }
    const plusEl = e.target.closest && e.target.closest('[data-plus]')
    if (plusEl) { e.stopPropagation(); doAddChild(plusEl.getAttribute('data-plus')); return }
    const nodeEl = e.target.closest('.md-node')
    if (!nodeEl) { setSelected(null); return }
    const id = nodeEl.getAttribute('data-id')
    const hit = e.target.closest('[data-mmd-node]')
    const n = findNode(tree, id)
    if (!n) return
    const k = kindOfNode(n)
    if (k === 'doc' && hit) {
      if (n.docRef.kind !== 'url') {
        const fk = fileKindOf(n.docRef.path)
        if (fk === 'drawio') openDrawio(n.docRef.path)
        else if (fk && fk !== 'md') openNonMdPreview(n.docRef.path)
        else openDoc(n.docRef.path, id)
      }
      else openDocUrl(n.docRef.url)
      return
    }
    if (k === 'sess' && hit) { if (!openSessionFloat(n.sessionRef.sessionId)) openSessionModal(n.sessionRef.sessionId); return }
    if (k === 'map' && hit) { gotoMap(n.mapRef.mapId); return }
    setSelected(id)
  }

  // 双击文本节点 → 出编辑框（改名弹窗）；doc/sess/map 卡片单击已分流，不接管
  const onCanvasDoubleClick = (e) => {
    if (e.target.closest && e.target.closest('[data-fold],[data-plus]')) return
    const nodeEl = e.target.closest && e.target.closest('.md-node')
    if (!nodeEl) return
    const id = nodeEl.getAttribute('data-id')
    const n = findNode(tree, id)
    if (!n) return
    const k = kindOfNode(n)
    if (k === 'doc' || k === 'sess' || k === 'map') return
    e.preventDefault(); e.stopPropagation()
    doRename(id)
  }

  const openDoc = async (path, nodeId) => {
    try {
      const r = await loadDocRaw(workspaceId, path)
      if (!r || r.ok === false || r.error) { setMissing({ nodeId: nodeId ?? null, path }); return }
      setDocModal({ path, content: r.text ?? '', mode: 'preview' })
    } catch { setMissing({ nodeId: nodeId ?? null, path }) }
  }
  // 图片 / Excel / PDF / Word → 文件预览弹窗
  const openFilePreview = async (path) => {
    setFileModal({ path, loading: true })
    try {
      const j = await loadFilePreview(workspaceId, path)
      if (!j || j.ok === false || j.error) setFileModal({ path, error: (j && j.error) || '读取失败' })
      else setFileModal({ path, data: j })
    } catch (e) { setFileModal({ path, error: String(e) }) }
  }
  // drawio 节点 → 右侧栏的 draw.io 编辑器（同 dsh-drawio：better-sidebar 的 .drawio 文件查看器）。
  // 首选 betterSidebar.openFile（会按 extension 找到我们的 viewer）；没装 better-sidebar 时退到 DSH 原生 sidebarRight.openResource。
  const openDrawio = (path) => {
    const workspaceRoot = String(map?.path || '').replace(/[\\/]\.dsh[\\/].*$/, '')
    // betterSidebar 可能是个 ref 包装（服务晚到/卸载时会被更新），解包取最新值。
    let bs = betterSidebar
    if (bs && typeof bs === 'object' && 'current' in bs) bs = bs.current
    if (!bs && typeof window !== 'undefined') bs = window.__betterSidebar
    if (bs && typeof bs.openFile === 'function') {
      try {
        bs.openFile({ sessionId: sessionId || '', ...(workspaceRoot ? { cwd: workspaceRoot } : {}) }, String(path))
        return
      } catch (e) { /* fall through */ }
    }
    // 没有 better-sidebar：走 DSH 原生右侧栏（sidebarRightTabs 会认领 *.drawio）。
    if (sidebarRight && typeof sidebarRight.openResource === 'function' && sessionId) {
      try {
        sidebarRight.openResource(sessionFileAddress(sessionId, workspaceRoot, path))
        return
      } catch (e) { /* fall through */ }
    }
    setNotice('打不开 draw.io 编辑器：请在右侧栏文件树点开 ' + String(path).split('/').pop())
  }
  // Word / Excel / txt：先走 DSH 文档浮窗（已定 B），openResource 不可用/抛错 → 回落自家 FilePreviewModal
  const openNonMdPreview = (path) => { if (openFileFloat(path)) return; openFilePreview(path) }
  // 丢失的文件 → 「＋ 新建此文件」：走 POST /docraw/new（同一个接口），成功后打开编辑页。
  // 若其实又存在了（400 文件已存在）→ 直接打开它。
  const createMissingDoc = async (m) => {
    if (!m || !m.path) return
    try {
      const fk = fileKindOf(m.path)
      const r = await newDocFile(workspaceId, m.path)
      if (r && r.ok === true) {
        setMissing(null)
        setNotice('已新建：' + (r.path || m.path))
        if (fk === 'drawio') openDrawio(r.path || m.path)
        else if (fk && fk !== 'md') openNonMdPreview(r.path || m.path)   // .xlsx→Excel 空表、.txt→文本（按后缀）
        else setDocModal({ path: r.path || m.path, content: `# ${String(m.path).split('/').pop().replace(/\.(md|markdown)$/i, '')}\n`, mode: 'edit' })
      } else if (r && /已存在/.test(String(r.error ?? ''))) {
        setMissing(null)
        if (fk === 'drawio') openDrawio(m.path)
        else if (fk && fk !== 'md') openNonMdPreview(m.path); else openDoc(m.path, m.nodeId)
      } else setNotice('新建失败：' + ((r && r.error) || '未知错误'))
    } catch (e) { setNotice('新建失败：' + (e && e.message ? e.message : e)) }
  }

  const onContextMenu = (e) => {
    const nodeEl = e.target.closest('.md-node'); if (!nodeEl) return
    e.preventDefault()
    const id = nodeEl.getAttribute('data-id')
    setSelected(id); setCtx({ id, x: e.clientX, y: e.clientY })
  }

  // ── 子导图导航 + 面包屑 ─────────────────────────────────────
  const gotoMap = async (mapId) => {
    if (!mapId) return
    if (pathStack.some((p) => p.mapId === mapId)) { setNotice('已在当前路径里，跳过（防循环）'); return }
    try {
      const r = await loadChildMap(workspaceId, mapId)
      if (!r || r.exists === false) { setNotice(`子导图不存在：${mapId}`); return }
      setPathStack([...pathStack, { mapId, title: r.tree?.text || mapId }])
      setTree(r.tree)
      histRef.current = createHistory(r.tree, 50)
      setSelected(null); setCtx(null)
    } catch { setNotice(`子导图读取失败：${mapId}`) }
  }
  const goCrumb = async (idx) => {
    if (idx < 0) { // 回根图：重新读，避免用最初 load 的旧 map.tree
      try {
        const m = await loadWorkspaceMap(workspaceId)
        const t = m?.tree ?? map?.tree ?? tree
        setPathStack([]); setTree(t); histRef.current = createHistory(t, 50); setSelected(null)
      } catch { setNotice('根图读取失败') }
      return
    }
    const target = pathStack[idx]
    if (!target) return
    try {
      const r = await loadChildMap(workspaceId, target.mapId)
      if (!r || r.exists === false) { setNotice(`子导图不存在：${target.mapId}`); return }
      setPathStack(pathStack.slice(0, idx + 1)); setTree(r.tree); histRef.current = createHistory(r.tree, 50); setSelected(null)
    } catch { setNotice('子导图读取失败') }
  }

  // U2：⟳ 重读「当前这张图」：主图和子导图走同一套就地重读（不整屏 loading、不动面包屑、不弹提示）。
  const reloadCurrent = async () => {
    try {
      if (!pathStack.length) {
        const m = await loadWorkspaceMap(workspaceId)
        if (!m || m.ok === false) { setNotice('重读失败'); return }
        setTree(m.tree ?? null); histRef.current = createHistory(m.tree ?? null, 50); setLiveSessions(m.sessions ?? [])
        setSelected(null); setCtx(null)
        return
      }
      const cur = pathStack[pathStack.length - 1]
      const r = await loadChildMap(workspaceId, cur.mapId)
      if (!r || r.exists === false) { setNotice(`子导图不存在：${cur.mapId}`); return }
      setTree(r.tree)
      histRef.current = createHistory(r.tree, 50)
      setSelected(null); setCtx(null)
    } catch { setNotice('重读失败') }
  }

  // ── 拖拽：节点换父级 / 拖 .md 文件 ─────────────────────────
  // 导出只读 HTML 工程（zip）：显示进度，成功后浏览器下载到「下载」文件夹
  // 从 uiConversation 取 ChatSnapshot（DSH ChatView 用的数据）→ 可 JSON 序列化
  const collectChatSnapshots = () => {
    const out = {}
    if (!uiConversation || typeof uiConversation.binding !== 'function') return out
    const ids = new Set()
    // 工作区的全部成员会话（含子导图里引用的）都试一遍，不只扫当前这张 tree
    for (const s of (liveSessions ?? [])) if (s && s.sessionId) ids.add(s.sessionId)
    for (const { node } of flatten(tree)) if (node.sessionRef && node.sessionRef.sessionId) ids.add(node.sessionRef.sessionId)
    for (const sid of ids) {
      try {
        const b = uiConversation.binding(sid)
        if (!b) continue
        try { if (typeof b.activate === 'function') b.activate('chat') } catch { /* ignore */ }
        const s = b.target('chat').getSnapshot()
        if (!s || !s.order) continue
        const nodes = []
        for (const k of s.order) {
          const n = s.nodes.get(k)
          if (!n || n.visibility === 'hidden') continue
          let data = null
          try { data = JSON.parse(JSON.stringify(n.data)) } catch { data = null }
          nodes.push({ key: n.key, kind: n.kind, data })
        }
        out[sid] = { order: nodes.map((n) => n.key), nodes }
      } catch { /* ignore */ }
    }
    return out
  }
  const startExport = () => {
    if (exportState && exportState.pct != null && exportState.pct < 100 && !exportState.error) return
    let p = 5
    setExportState({ pct: p, text: '打包中…' })
    const timer = setInterval(() => { p = Math.min(92, p + Math.max(1, Math.round((100 - p) * 0.06))); setExportState({ pct: p, text: '打包中…' }) }, 350)
    try {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${BASE}/export-zip?workspaceId=${encodeURIComponent(workspaceId)}`)
      xhr.setRequestHeader('content-type', 'application/json')
      xhr.responseType = 'blob'
      xhr.onprogress = (e) => { if (e.lengthComputable && e.total) { clearInterval(timer); setExportState({ pct: Math.min(95, Math.round((e.loaded / e.total) * 100)), text: '下载中…' }) } }
      xhr.onload = () => {
        clearInterval(timer)
        if (xhr.status !== 200) { setExportState({ pct: 0, error: '导出失败' }); return }
        setExportState({ pct: 98, text: '保存中…' })
        const blob = xhr.response
        const cd = xhr.getResponseHeader('content-disposition') || ''
        const m = /filename="?([^\";]+)/i.exec(cd)
        const fname = m ? decodeURIComponent(m[1]) : 'dsh-ym-mindmap-export.zip'
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a'); a.href = url; a.download = fname
        document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        setExportState({ pct: 100, text: '已导出到下载文件夹' })
        setTimeout(() => setExportState(null), 2500)
      }
      xhr.onerror = () => { clearInterval(timer); setExportState({ pct: 0, error: '导出失败' }) }
      xhr.send(JSON.stringify({ chatSnapshots: collectChatSnapshots() }))
    } catch (e) { clearInterval(timer); setExportState({ pct: 0, error: String(e) }) }
  }

  const onDragStartNode = (e, id) => {
    try { e.dataTransfer.setData('application/x-mmd-node', id); e.dataTransfer.effectAllowed = 'move' } catch { /* ignore */ }
  }
  const onDragOverNode = (e) => { e.preventDefault(); try { e.dataTransfer.dropEffect = 'move' } catch { /* ignore */ } }
  const onDropOnNode = (e, targetId) => {
    e.preventDefault(); e.stopPropagation()
    const dt = e.dataTransfer
    let dragId = ''
    try { dragId = dt?.getData?.('application/x-mmd-node') || '' } catch { /* ignore */ }
    if (dragId) { if (dragId !== targetId) commit(reparent(tree, dragId, targetId)); return }
    const file = dt?.files?.[0]
    if (file) {
      if (!/\.(md|markdown)$/i.test(file.name)) { setNotice('只支持 .md 文件'); return }
      bindDocLocal(targetId, file.name)
    }
  }

  // ── 键盘快捷键 ─────────────────────────────────────────────
  React.useEffect(() => {
    const onKey = (e) => {
      if (docModal || fileModal || sessModal || ctx || panel || renaming || missing) return
      const act = shortcutOf(e)
      if (!act) return
      if (act === 'undo') { e.preventDefault(); doUndo(); return }
      if (act === 'redo') { e.preventDefault(); doRedo(); return }
      if (!selected) return
      e.preventDefault()
      if (act === 'addChild') doAddChild(selected)
      else if (act === 'addSibling') doAddSibling(selected)
      else if (act === 'addParent') doAddParent(selected)
      else if (act === 'rename') doRename(selected)
      else if (act === 'remove') doRemove(selected)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const doSetColor = (id, color) => {
    const next = cloneTree(tree); const n = findNode(next, id); if (!n) return
    n.markers = (n.markers ?? []).filter((m) => !/^color:/.test(m))
    if (color) n.markers.push('color:' + color)
    commit(next)
  }
  // 「AI 处理此分支」：自动组提示词 → 新建会话 → 把提示词作为第一条消息发出
  const sendAiBranch = async (node, requirement, trail) => {
    if (!node || aiBusy) return
    setAiError('')
    try {
      if (!uiWorkspace || typeof uiWorkspace.connectWorkspace !== 'function') { setAiError('当前没有 uiWorkspace 服务，无法新建会话'); return }
      const prompt = buildBranchPrompt(node, requirement, { path: trail, workspaceId })
      setAiBusy(true)
      const sid = await uiWorkspace.connectWorkspace(workspaceId)
      if (typeof uiWorkspace.openSession === 'function') uiWorkspace.openSession(sid)
      const scoped = sessions && typeof sessions.scope === 'function' ? sessions.scope(sid) : undefined
      const conv = scoped && typeof scoped.get === 'function' ? scoped.get('conversation') : undefined
      if (!conv || typeof conv.send !== 'function') {
        setAiError('会话已新建，但发送提示词失败：没有 conversation 服务')
        return
      }
      await conv.send(prompt)
      setPanel(null)
      setNotice('已新建会话并发送提示词（AI 会先读取该分支）')
    } catch (e) {
      setAiError('发送失败：' + (e && e.message ? e.message : e))
    } finally {
      setAiBusy(false)
    }
  }
  // 右键节点 → 是否能「重新拼接到原导图」，返回要拼的 mapId（没有则 ''）
  //   ① 当前在子图里、右键的是子图根（id === 'root'）→ 当前子图 pathStack 栈顶 mapId
  //   ② 右键的是挂着子导图的节点（node.mapRef）→ 那个 mapId
  const mergeMapIdFor = (nodeId) => {
    const n = findNode(tree, nodeId)
    if (!n) return ''
    if (pathStack.length && n.id === 'root') return String(pathStack[pathStack.length - 1].mapId || '')
    if (n.mapRef && n.mapRef.mapId) return String(n.mapRef.mapId)
    return ''
  }
  // 执行「重新拼接到原导图」：读主图 → 把子图整棵树并到挂载节点下 → 写回主图 → 回主图视图
  const doMergeChildMap = async (mapId, mode) => {
    if (!mapId || mergeBusy) return
    setMergeError('')
    try {
      setMergeBusy(true)
      clearTimeout(saveTimer.current)   // 先停掉挂起的防抖保存，避免与合并写主图打架
      const parent = await loadWorkspaceMap(workspaceId)
      if (!parent || parent.ok === false || !parent.tree) throw new Error('读取原导图失败')
      const child = await loadChildMap(workspaceId, mapId)
      if (!child || child.exists === false || !child.tree) throw new Error('读取子导图失败')
      const merged = mergeChildMapIntoParent(parent.tree, mapId, child.tree, { mode })
      if (!merged.ok) throw new Error(merged.error === 'no-parent-node' ? '原导图里找不到挂这个子导图的节点' : merged.error)
      const saved = await saveMap(workspaceId, merged.tree)
      if (saved && saved.ok === false) throw new Error(saved.error || '写入原导图失败')
      setTree(merged.tree)
      histRef.current = createHistory(merged.tree, 50)
      setPathStack([])
      setSelected(null)
      setCtx(null)
      setMergeDialog(null)
      setNotice(`已拼接 ${merged.added} 个节点 → 原导图`)
    } catch (e) {
      setMergeError('拼接失败：' + (e && e.message ? e.message : e))
    } finally {
      setMergeBusy(false)
    }
  }
  const onMenuAction = (act, arg) => {
    if (!ctx) return
    const id = ctx.id
    const n = findNode(tree, id)
    switch (act) {
      case 'setColor': doSetColor(id, arg); break
      case 'clearColor': doSetColor(id, ''); break
      case 'addChild': doAddChild(id); break
      case 'addSibling': doAddSibling(id); break
      case 'addParent': doAddParent(id); break
      case 'rename': doRename(id); break
      case 'remove': doRemove(id); break
      case 'toggleFold': doToggleFold(id); break
      case 'bindDoc': setPanel({ type: 'doc', nodeId: id }); break
      case 'bindSess': setPanel({ type: 'sess', nodeId: id }); break
      case 'createMap': doCreateChildMap(id); break
      case 'aiBranch': setPanel({ type: 'ai', nodeId: id }); break
      case 'mergeMap': if (arg) setMergeDialog({ mapId: String(arg), mode: 'asChild', title: (pathStack.length ? tree?.text : n?.text) || '' }); break
      case 'unbindDoc': doUnbindDoc(id); break
      case 'unbindSess': doUnbindSess(id); break
      case 'unbindMap': doUnbindMap(id); break
      case 'openDoc': if (n?.docRef) { if (n.docRef.kind === 'url') openDocUrl(n.docRef.url); else { const fk = fileKindOf(n.docRef.path); if (fk === 'drawio') openDrawio(n.docRef.path); else if (fk && fk !== 'md') openNonMdPreview(n.docRef.path); else openDoc(n.docRef.path, id) } } break
      case 'openSess': if (n?.sessionRef) openSessionById(n.sessionRef.sessionId); break
      case 'goMap': if (n?.mapRef) gotoMap(n.mapRef.mapId); break
      default: break
    }
  }

  if (!tree) return null

  const crumbs = [{ title: map?.title || '工作区', idx: -1 }]
  pathStack.forEach((p, i) => crumbs.push({ title: p.title, idx: i }))
  if (!pathStack.length) crumbs.push({ title: tree?.text || '思维导图', idx: null })
  const cwdText = String(map?.path || '').replace(/[\\/]\.dsh[\\/].*$/, '')

  // 改名框定位：贴到节点旁（节点 DOM 的 getBoundingClientRect），
  // 兜底用 pos + zoom 的换算；拿不到坐标时再退回画布中央，绝不压 tab 栏（D-01）。
  const renameBoxStyle = (id) => {
    const base = { position: 'fixed', zIndex: 200 }
    let r = null
    try {
      const el = worldRef.current && worldRef.current.querySelector(`[data-id="${cssEsc(id)}"]`)
      if (el && el.getBoundingClientRect) r = el.getBoundingClientRect()
    } catch { /* ignore */ }
    if (r && (r.width || r.height)) {
      const w = window.innerWidth || 1200
      const h = window.innerHeight || 800
      return { ...base, left: Math.max(12, Math.min(w - 260, r.left + r.width / 2)) + 'px', top: Math.min(h - 56, Math.max(44, r.bottom + 6)) + 'px', transform: 'translateX(-50%)' }
    }
    const p = pos[id]
    const cr = canvasRef.current && canvasRef.current.getBoundingClientRect ? canvasRef.current.getBoundingClientRect() : null
    if (p && cr) {
      const w = window.innerWidth || 1200
      const h = window.innerHeight || 800
      return { ...base, left: Math.max(12, Math.min(w - 260, cr.left + cr.width / 2 + zoom.tx + p.x * zoom.scale)) + 'px', top: Math.min(h - 56, Math.max(44, cr.top + cr.height / 2 + zoom.ty + p.y * zoom.scale + 24)) + 'px', transform: 'translateX(-50%)' }
    }
    return { ...base, left: '50%', top: '45%', transform: 'translate(-50%,-50%)' }
  }

  return h(React.Fragment, null,
    // 顶部：面包屑 + 重读；布局切换图标在面包屑下方竖排
    h('div', { className: 'canvastop' },
      h('div', { className: 'toprow' },
        h('div', { className: 'crumb' },
          crumbs.map((c, i) => (i > 0 ? h('span', { key: `s${i}`, className: 'sep' }, '›') : null)),
          crumbs.map((c, i) => c.idx === null
            ? h('b', { key: `c${i}` }, c.title)
            : h('button', { key: `c${i}`, className: 'crumb-btn', onClick: () => goCrumb(c.idx) }, c.title)),
          h('span', { className: 'file' }, pathStack.length ? `.dsh/mindmaps/${pathStack[pathStack.length - 1].mapId}.md` : '.dsh/mindmap.md')),
        h('button', { title: '重读', onClick: reloadCurrent }, '⟳'),
        // 缩放三按钮：放在 ⟳ 旁边（原来浮在右下角会被底部提示条挡住）
        h('span', { className: 'zoomrow' },
          h('button', { title: '放大', onClick: () => setZoom((z) => ({ ...z, scale: clampZoom(z.scale * 1.15) })) }, '＋'),
          h('button', { title: '适应画布', onClick: fitView }, '⤢'),
          h('button', { title: '缩小', onClick: () => setZoom((z) => ({ ...z, scale: clampZoom(z.scale / 1.15) })) }, '－'),
          h('span', { className: 'zoomval', title: '当前缩放比例', style: { fontSize: 11, opacity: 0.7, minWidth: 36, textAlign: 'right', userSelect: 'none' } }, Math.round(zoom.scale * 100) + '%'),
        ),
      ),
      // 面包屑下方、竖排的布局切换图标：逻辑图 / 思维导图
      h('div', { className: 'layoutdock' },
        h('button', { className: 'layicon' + (layoutMode === 'logic' ? ' on' : ''), title: '逻辑图（向右展开）', onClick: () => changeLayoutMode('logic') },
          h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 },
            h('rect', { x: 1, y: 7, width: 4, height: 4, rx: 1, fill: 'currentColor', stroke: 'none' }),
            h('path', { d: 'M5 9 H9 M9 4 V14 M9 4 H12 M9 9 H12 M9 14 H12', strokeLinecap: 'round' }),
            h('rect', { x: 12, y: 2, width: 4, height: 4, rx: 1 }),
            h('rect', { x: 12, y: 7, width: 4, height: 4, rx: 1 }),
            h('rect', { x: 12, y: 12, width: 4, height: 4, rx: 1 }),
          )),
        h('button', { className: 'layicon' + (layoutMode === 'mind' ? ' on' : ''), title: '思维导图（左右两翼）', onClick: () => changeLayoutMode('mind') },
          h('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 },
            h('rect', { x: 7, y: 7, width: 4, height: 4, rx: 1, fill: 'currentColor', stroke: 'none' }),
            h('path', { d: 'M7 9 H5 M2 4 V14 M2 4 H5 M2 9 H5 M2 14 H5', strokeLinecap: 'round' }),
            h('path', { d: 'M11 9 H13 M13 4 H16 M13 9 H16 M13 14 H16 M13 4 V14', strokeLinecap: 'round' }),
          )),
      ),
    ),
    // 右上角：导出只读 HTML 工程
    h('div', { className: 'exportdock' },
      exportState
        ? h('button', { className: 'exportbtn' + (exportState.error ? ' err' : ''), disabled: exportState.pct != null && exportState.pct < 100 && !exportState.error, title: exportState.error || exportState.text },
            exportState.error ? '导出失败' : (exportState.pct >= 100 ? exportState.text : `导出中 ${exportState.pct == null ? '' : exportState.pct + '%'}`))
        : h('button', { className: 'exportbtn', onClick: startExport, title: '导出只读 HTML（zip）' }, '导出 HTML'),
    ),
    // 画布
    h('div', { className: 'canvas', ref: canvasRef, onWheel, onMouseDown, onClick: onCanvasClick, onDoubleClick: onCanvasDoubleClick, onContextMenu, style: { position: 'absolute', inset: 0 } },
      h('div', { className: 'world', ref: worldRef, style: { position: 'absolute', left: '50%', top: '50%', transformOrigin: '0 0', transform: `translate(${zoom.tx}px,${zoom.ty}px) scale(${zoom.scale})` } },
        ...edges.map((e, i) => edgeSegments(e).map((s, j) => { const st = segStyle(s); return st ? h('div', { key: `e${i}-${j}`, style: st }) : null }).flat(Infinity)),
        ...flat.map(({ node, depth }, i) => {
          const sState = node.sessionRef ? sessionSnapOf(node.sessionRef.sessionId) : undefined
          const th = node.docRef && node.docRef.kind !== 'url' && thumbs[node.docRef.path] ? thumbs[node.docRef.path] : undefined
          // U5：AI 缩略图存在 docRef.title / docRef.preview 里，优先于 /thumb 的本地缩略。
          const info = node.docRef && (th || node.docRef.title || node.docRef.preview) ? { ...(th || {}), ...(node.docRef.title ? { title: node.docRef.title } : {}), ...(node.docRef.preview ? { preview: node.docRef.preview } : {}) } : undefined
          const style = pos[node.id] ? { position: 'absolute', left: pos[node.id].x + 'px', top: pos[node.id].y + 'px', transform: 'translate(-50%,-50%)' } : {}
          const ncolor = nodeColor(node)
          if (ncolor && depth === 0) style.background = ncolor
          let html = nodeHtml(node, {
            depth,
            index: depth === 1 ? (visibleTree.children ?? []).indexOf(node) : 0,
            docInfo: info,
            sessionState: sState,
            sessionTitle: node.sessionRef ? sessionTitleOf(node.sessionRef.sessionId) : undefined,
            activity: node.sessionRef ? (activity[node.sessionRef.sessionId] || '') : undefined,
            sessionStatus: node.sessionRef && sessionStatus && typeof sessionStatus.get === 'function' ? sessionStatus.get(node.sessionRef.sessionId) : undefined,
            updatedAt: node.sessionRef ? ((liveSessions ?? []).find((s) => s.sessionId === node.sessionRef.sessionId)?.updatedAt ?? undefined) : undefined,
            cwd: cwdText,
          })
          const hasKids = isFolded(node) || (node.children ?? []).length > 0
          if (hasKids) html += `<span class="mmd-collapse${isFolded(node) ? ' in' : ''}" data-fold="${node.id}">${isFolded(node) ? '＋' : '−'}</span>`
          if (depth > 0) html += `<span class="plus" data-plus="${node.id}">＋</span>`
          return h('div', {
            key: node.id || i,
            'data-id': node.id,
            className: nodeClassOf(node, { depth, sessionState: sState }) + (selected === node.id ? ' sel' : ''),
            style,
            draggable: true,
            onDragStart: (e) => onDragStartNode(e, node.id),
            onDragOver: onDragOverNode,
            onDrop: (e) => onDropOnNode(e, node.id),
            dangerouslySetInnerHTML: { __html: html },
          })
        }),
      ),
      h('div', { className: 'hintbar' }, 'Enter 同级 · Tab 子节点 · Ctrl+Enter 父节点 · F2 改名 · Delete 删除 · 拖拽换父级 · Ctrl+Z 撤销 · 右键节点 → 菜单'),
    ),
    // 右键菜单
    ctx ? h(ContextMenuView, { React, node: findNode(tree, ctx.id), x: ctx.x, y: ctx.y, mergeMapId: mergeMapIdFor(ctx.id), onClose: () => setCtx(null), onAction: onMenuAction }) : null,
    // 文档弹窗
    docModal ? h(DocModalView, { React, workspaceId, modal: docModal, setModal: setDocModal, onSaved: () => reloadCurrent?.() }) : null,
    fileModal ? h(FilePreviewModal, { React, modal: fileModal, setModal: setFileModal }) : null,
    // 会话弹窗（点会话节点）
    sessModal ? h(SessionModalView, { React, modal: sessModal, setModal: setSessModal, sessionTitle: sessionTitleOf(sessModal.sessionId), onOpenSession: openSessionById }) : null,
    // 绑文档 / 绑会话 面板
    panel && panel.type === 'doc' ? h(BindDocPanel, { React, workspaceId, nodeId: panel.nodeId, current: findNode(tree, panel.nodeId)?.docRef ?? null, onPick: (p, meta) => { bindDocLocal(panel.nodeId, p, meta); setPanel(null) }, onPickUrl: (u, meta) => { bindDocUrl(panel.nodeId, u, meta); setPanel(null) }, onClose: () => setPanel(null) }) : null,
    panel && panel.type === 'sess' ? h(BindSessionPanel, { React, sessions: liveSessions, nodeId: panel.nodeId, onPick: (sid) => { bindSession(panel.nodeId, sid); setPanel(null) }, onClose: () => setPanel(null) }) : null,
    panel && panel.type === 'ai' ? (() => {
      const aiNode = findNode(tree, panel.nodeId)
      if (!aiNode) return null
      const trail = (() => { // 根 → 该节点的标题链
        const out = []
        const seek = (n, acc) => {
          const here = [...acc, bareRenameText(n.text) || '未命名']
          if (n.id === aiNode.id) { out.push(...here); return true }
          for (const c of n.children ?? []) if (seek(c, here)) return true
          return false
        }
        seek(tree, [])
        return out
      })()
      return h(AiBranchDialog, {
        React, node: aiNode,
        branchCount: countSubtree(aiNode),
        pathTitles: trail,
        busy: aiBusy,
        error: aiError,
        onClose: () => { if (!aiBusy) { setPanel(null); setAiError('') } },
        onSend: (requirement) => sendAiBranch(aiNode, requirement, trail),
      })
    })() : null,
    // 子导图重新拼接确认弹窗
    mergeDialog ? h(MergeChildMapDialog, {
      React,
      childTitle: mergeDialog.title || '',
      mode: mergeDialog.mode || 'asChild',
      setMode: (mode) => setMergeDialog((d) => (d ? { ...d, mode } : d)),
      busy: mergeBusy,
      error: mergeError,
      onClose: () => { if (!mergeBusy) { setMergeDialog(null); setMergeError('') } },
      onMerge: (mode) => doMergeChildMap(mergeDialog.mapId, mode),
    }) : null,
    // 改名输入
    renaming ? h('div', { className: 'mmd-rename', style: renameBoxStyle(renaming.id) },
      h('input', {
        autoFocus: true,
        value: renaming.value,
        onChange: (e) => setRenaming({ ...renaming, value: e.target.value }),
        onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); applyRename() } else if (e.key === 'Escape') setRenaming(null) },
        // D-02：一弹出就全选（useEffect 里按 renaming.id 只 select 一次；不要用每次渲染新建的 ref 回调，否则每次打字都会重选）
        ref: renameInputRef,
        onFocus: (e) => { try { e.target.select() } catch { /* ignore */ } },
      }),
      h('button', { onClick: applyRename }, '确定'),
      h('button', { onClick: () => setRenaming(null) }, '取消'),
    ) : null,
    // 本地文档丢失提示
    missing ? h('div', { className: 'mmd-missing', style: { position: 'fixed', left: '50%', top: 40, transform: 'translateX(-50%)', zIndex: 210, display: 'flex', gap: 8, alignItems: 'center', background: 'var(--dsw-alias-bg-overlay)', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)' } },
      h('span', null, `文件丢失：${missing.path}，是否解除绑定？`),
      h('button', { className: 'mmd-missing-new', onClick: () => createMissingDoc(missing) }, '＋ 新建此文件'),
      h('button', { onClick: () => { if (missing.nodeId) doUnbindDoc(missing.nodeId); setMissing(null) } }, '解除绑定'),
      h('button', { onClick: () => setMissing(null) }, '取消'),
    ) : null,
    notice ? h('div', { className: 'mmd-toast', style: { position: 'fixed', left: '50%', bottom: 54, transform: 'translateX(-50%)', zIndex: 210, background: 'var(--dsw-alias-bg-overlay)', padding: '6px 12px', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)' }, onClick: () => setNotice('') }, notice) : null,
  )

  function kindOfNode(n) {
    if (n?.docRef) return 'doc'
    if (n?.sessionRef) return 'sess'
    if (n?.mapRef) return 'map'
    return 'plain'
  }
}

function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&') }

// ── 右键菜单（preview 的 #ctxmenu）────────────────────────────
export function ContextMenuView({ React, node, x, y, onClose, onAction, mergeMapId }) {
  const h = React.createElement
  const [sub, setSub] = React.useState('')   // '' | 'palette'（二级菜单：节点主题色）
  const menuRef = React.useRef(null)
  const [pos, setPos] = React.useState({ left: x, top: y })
  const [placed, setPlaced] = React.useState(false)
  // 打开时一次性预判：按「当前菜单高度 + 展开色板的预留高度」算位置（不随内容变化重算）。
  // 底部放不下就往上翻；视口太矮则贴底留 8px。
  const MENU_FULL_BUDGET = 118   // 主题色展开后新增的高度预算（标题+色块两行+清除）
  const measure = () => {
    const el = menuRef.current
    if (!el) return
    const vw = window.innerWidth || 1200
    const vh = window.innerHeight || 800
    const mw = el.offsetWidth || 276
    const mh = (el.offsetHeight || 0) + MENU_FULL_BUDGET
    const left = Math.max(8, Math.min(x, vw - mw - 8))
    let top = y
    if (top + mh > vh - 8) top = Math.max(8, vh - mh - 8)
    setPos((p) => (p.left === left && p.top === top ? p : { left, top }))
    setPlaced(true)
  }
  React.useLayoutEffect(() => { measure() }, [])
  // D-05：菜单要能关掉 —— 点菜单外 / 按 Esc 都关闭（此前只能点菜单项）。
  React.useEffect(() => {
    const onDown = (e) => { if (!(e.target.closest && e.target.closest('.ctxmenu'))) onClose?.() }
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true) }
  }, [])
  if (!node) return null
  const k = node?.docRef ? 'doc' : node?.sessionRef ? 'sess' : node?.mapRef ? 'map' : 'plain'
  const folded = isFolded(node)
  const colored = !!nodeColor(node)
  const docIsMd = k === 'doc' && ((fileKindOf(node.docRef.path) || 'md') === 'md') && node.docRef.kind !== 'url'
  const docIsUrl = k === 'doc' && node.docRef.kind === 'url'
  const openLabel = k === 'doc'
    ? (docIsUrl ? '在右侧浏览器打开' : (docIsMd ? '打开（预览 / 编辑）' : '预览文件'))
    : k === 'sess' ? '打开会话' : k === 'map' ? '前往该思维导图' : ''
  const openAct = k === 'doc' ? 'openDoc' : k === 'sess' ? 'openSess' : k === 'map' ? 'goMap' : ''

  // 菜单结构：顶部（特殊节点才有的“打开/前往”）→ 编辑 → 挂载 → 节点（主题色）→ 删除。
  // 每组是一串行：{ act, icon, label, kbd?, sub?, disabled?, danger?, accent? }
  const topRow = openAct ? [{ act: openAct, icon: k === 'doc' ? '👁' : k === 'sess' ? '↪' : '↗', label: openLabel, accent: true }] : null
  const editRows = [
    { act: 'rename', icon: '✎', label: '改名', kbd: 'F2' },
    { act: 'addChild', icon: '＋', label: '子节点', kbd: 'Tab' },
    { act: 'addSibling', icon: '＋', label: '同级', kbd: 'Enter' },
    { act: 'addParent', icon: '↥', label: '父节点', kbd: 'Ctrl+↵' },
    { act: 'toggleFold', icon: folded ? '＋' : '−', label: folded ? '展开' : '折叠' },
  ]
  const mountRows = [
    { act: 'bindDoc', icon: '📄', label: '挂文件…', disabled: k !== 'plain', note: k === 'doc' ? '已绑定' : k !== 'plain' ? '互斥' : '' },
    { act: 'bindSess', icon: '👤', label: '绑会话…', disabled: k !== 'plain', note: k === 'sess' ? '已绑定' : k !== 'plain' ? '互斥' : '' },
    { act: 'createMap', icon: '🧭', label: '新建子导图' },
  ]
  const unbindRow = k === 'doc' ? { act: 'unbindDoc', icon: '🔗', label: '解绑文档', danger: true }
    : k === 'sess' ? { act: 'unbindSess', icon: '🔗', label: '解绑会话', danger: true }
    : k === 'map' ? { act: 'unbindMap', icon: '🔗', label: '解绑子导图', danger: true } : null
  // 已绑定节点专用的一行（替换原来的「挂文件/绑会话」组）：
  //   · 解绑：挂文件/绑会话/子导图三类节点都有（重排菜单时漏渲染，这里补回）
  //   · 更换文档：在线 URL 或本地非 md 文件（图片/Excel/PDF/Word…）可用；
  //     本地 md 笔记请用顶部「打开（预览 / 编辑）」改正文
  const docReplaceRow = k === 'doc' && (docIsUrl || !docIsMd)
    ? [{ act: 'bindDoc', icon: '↻', label: '更换文档…', accent: true }] : []
  const unbindRows = unbindRow ? [unbindRow, ...docReplaceRow] : []
  const nodeRows = [
    { act: '__palette', icon: '🎨', label: '节点主题色' },
  ]
  // 「AI 处理此分支」只对**普通文本节点**且**非根节点**开放：
  //   文档 / 会话 / 子导图节点各有自己的入口（打开 / 前往）；根节点 = 整图，走「从对话生成」。
  const aiAllowed = k === 'plain' && node.id !== 'root'
  const aiRows = aiAllowed ? [{ act: 'aiBranch', icon: '✦', label: 'AI 处理此分支…', ai: true }] : []
  // 「重新拼接到原导图」：① 子图里右键子图根（id 为 root 且当前在子图里）② 主图里右键子导图节点
  const canMerge = !!mergeMapId
  const mergeRow = canMerge ? [{ act: 'mergeMap', icon: '⤵', label: '重新拼接到原导图', accent: true }] : []
  const dangerRow = { act: 'remove', icon: '🗑', label: '删除节点', kbd: 'Del', danger: true }

  const onClick = (e) => {
    const c = e.target.closest && e.target.closest('button[data-color]')
    if (c) { onAction('setColor', c.getAttribute('data-color')); onClose(); return }
    const b = e.target.closest && e.target.closest('button[data-act]')
    if (!b) return
    const act = b.getAttribute('data-act')
    if (act === '__palette') { setSub(sub === 'palette' ? '' : 'palette'); return }
    onAction(b.getAttribute('data-act'))
    onClose()
  }

  const rowEl = (r, i) => {
    const cls = 'mi' + (r.danger ? ' danger' : '') + (r.accent ? ' accent' : '') + (r.ai ? ' ai' : '') + (r.disabled ? ' disabled' : '')
    return h('button', { key: r.act + i, type: 'button', role: 'menuitem', className: cls, 'data-act': r.disabled ? undefined : r.act, disabled: !!r.disabled },
      h('span', { className: 'ic' }, r.icon),
      h('span', { className: 'lb' }, r.label),
      r.note ? h('span', { className: 'kb' }, r.note) : (r.kbd ? h('span', { className: 'kb' }, r.kbd) : null),
      r.sub ? h('span', { className: 'arrow' }, '▸') : null,
    )
  }
  // 横排小按钮（图标在上、文字在下）：编辑 / 挂载 / 交给 AI / 节点 都用它
  const tileEl = (r) => h('button', {
    key: r.act, type: 'button',
    className: 'mtile' + (r.danger ? ' danger' : '') + (r.accent ? ' accent' : '') + (r.ai ? ' ai' : '') + (r.disabled ? ' disabled' : '') + (r.on ? ' on' : ''),
    'data-act': r.disabled ? undefined : r.act,
    disabled: !!r.disabled,
    title: r.note ? `${r.label}（${r.note}）` : (r.kbd ? `${r.label} ${r.kbd}` : r.label),
  },
    h('span', { className: 'ti' }, r.icon),
    h('span', { className: 'tl' }, r.label),
    r.note ? h('span', { className: 'tn' }, r.note) : null,
  )
  // 节点主题色：点击后在菜单内（下方）展开色板，不走右侧浮层子菜单
  const paletteEl = sub === 'palette' ? h('div', { className: 'ctxpalette', key: 'palette' },
    h('div', { className: 'smh' }, '选一个节点主题色'),
    h('div', { key: 'pw', className: 'ctxswatch' },
      ['#e64553', '#fe640b', '#df8e1d', '#40a02b', '#209fb5', '#1e66f5', '#8839ef', '#ea76cb', '#dd7878', '#7287fd'].map((col) =>
        h('button', { key: col, type: 'button', 'data-color': col, title: col, className: 'ctxcolor', 'aria-label': col, style: { background: col } })),
    ),
    colored ? h('button', { key: 'pb', type: 'button', className: 'mi danger', 'data-act': 'clearColor' },
      h('span', { className: 'ic' }, '🚫'), h('span', { className: 'lb' }, '清除主题色')) : null,
  ) : null

  return h('div', { ref: menuRef, className: 'ctxmenu show', role: 'menu', style: { position: 'fixed', left: pos.left + 'px', top: pos.top + 'px', visibility: placed ? 'visible' : 'hidden' }, onClick },
    h('div', { className: 'ctxhead' },
      h('span', { className: 'dot' }),
      h('span', { className: 'nm' }, bareRenameText(node.text) || '未命名'),
    ),
    topRow ? h('div', { className: 'ctxgroup' },
      h('div', { className: 'sep' }),
      ...topRow.map(rowEl),
    ) : null,
    canMerge ? h('div', { className: 'ctxgroup' },
      h('div', { className: 'sep' }),
      ...mergeRow.map(rowEl),
    ) : null,
    h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '编辑'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '编辑动作' }, ...editRows.map(tileEl))),
    // 挂载组：普通节点 → 挂文件 / 绑会话 / 新建子导图；已绑定节点 → 解绑（+ 在线/非 md 文档的「更换文档…」）
    (unbindRows.length
      ? h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '挂载'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '挂载' }, ...unbindRows.map(rowEl)))
      : h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '挂载'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '挂载' }, ...mountRows.map(tileEl)))),
    aiAllowed ? h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '交给 AI'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '交给 AI' }, ...aiRows.map(tileEl))) : null,
    h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), h('div', { className: 'mh' }, '节点'), h('div', { className: 'mmenu-row', role: 'group', 'aria-label': '节点' }, ...nodeRows.map(tileEl))),
    paletteEl,
    h('div', { className: 'ctxgroup' }, h('div', { className: 'sep' }), rowEl(dangerRow, 0)),
  )
}

// ── 挂文件面板（U5：两列 tab「本地文件 / 在线 URL」+ AI 缩略图 + loading）───────
// 本地文件 = 可折叠目录树 + 搜索（命中自动展开祖先）+ 新建 md 文件 / 新建文件夹。
// current（可选）= 该节点当前绑定的 docRef（更换文档时用于「回填」原 URL / 原标题 / 原预览）。
//   · 当前是本地文件 → 默认停在「本地文件」tab，并预选原路径、回填原标题/预览（不自动重读，避免覆盖手工改的内容）
//   · 当前是在线 URL → 默认停在「在线 URL」tab，并回填原 URL、原标题、原预览
// 标题与缩略图预览（summary）都可人工改后再保存；AI 可用 mindmap_doc_update_meta 改同样的字段。
export function BindDocPanel({ React, workspaceId, nodeId, current, onPick, onPickUrl, onClose }) {
  const h = React.createElement
  const cur = current && typeof current === 'object' ? current : null
  const curIsUrl = !!cur && cur.kind === 'url'
  const [tab, setTab] = React.useState(curIsUrl ? 'url' : 'local')
  const [entries, setEntries] = React.useState(null)
  const [dirs, setDirs] = React.useState([])
  const [q, setQ] = React.useState('')
  const [expanded, setExpanded] = React.useState({})     // { path: true } 展开着的目录（默认全部折叠）
  const [url, setUrl] = React.useState(curIsUrl ? String(cur.url || '') : '')
  const [picked, setPicked] = React.useState(!curIsUrl && cur?.path ? String(cur.path) : '')
  const [loading, setLoading] = React.useState(false)
  const [summary, setSummary] = React.useState(null)   // {title, summary, via}
  const [title, setTitle] = React.useState(cur && cur.title ? String(cur.title) : '')
  const [pvw, setPvw] = React.useState(cur && cur.preview ? String(cur.preview) : '')
  const [error, setError] = React.useState('')
  const [newOpen, setNewOpen] = React.useState('')      // '' | 'file' | 'folder' | 'menu'
  const [newKind, setNewKind] = React.useState('md')   // 'md' | 'word' | 'excel' | 'text'
  const [newPath, setNewPath] = React.useState('')
  const [newErr, setNewErr] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  // 新建文件 4 种类型（草图 §2 类型选择 popover）
  const NEW_KINDS = [
    { id: 'md', ico: '📄', name: 'Markdown 文档', desc: '默认，弹编辑页', ext: '.md' },
    { id: 'word', ico: '📝', name: 'Word 文档', desc: '建空文档', ext: '.docx' },
    { id: 'excel', ico: '📊', name: 'Excel 表格', desc: '建空工作簿', ext: '.xlsx' },
    { id: 'drawio', ico: '🧭', name: 'Draw.io 图表', desc: '建空图，点开在右侧画布编辑', ext: '.drawio' },
    { id: 'text', ico: '📃', name: '纯文本 txt', desc: '', ext: '.txt' },
  ]
  const kindInfo = NEW_KINDS.find((k) => k.id === newKind) || NEW_KINDS[0]

  const load = () => {
    let alive = true
    fetch(`${BASE}/list?workspaceId=${encodeURIComponent(workspaceId)}`).then((r) => r.json())
      .then((j) => { if (alive) { setEntries(j.entries ?? []); setDirs(j.dirs ?? []) } })
      .catch(() => { if (alive) { setEntries([]); setDirs([]) } })
    return () => { alive = false }
  }
  React.useEffect(load, [workspaceId])

  const read = async (payload) => {
    setLoading(true); setSummary(null); setError('')
    try {
      const r = await fetch(`${BASE}/doc-summary`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, ...payload }) })
      const j = await r.json()
      if (!j || j.ok === false) { setError(j?.error || '读取失败'); return }
      setSummary({ title: j.title || '', summary: j.summary || '', via: j.via || '' })
      // AI / 本地兜底读出来的标题与预览 → 填进输入框，可再人工改
      setTitle(j.title || '')
      setPvw(j.summary || '')
    } catch (e) { setError(String(e)) } finally { setLoading(false) }
  }
  const pickLocal = (p) => { setPicked(p); read({ path: p }) }
  const readUrl = () => { const u = url.trim(); if (!u) return; setPicked(''); read({ url: u }) }
  // 更换文档（回填了原 URL/原路径）时：没重新读也能保存（只改标题/预览的人）；新挂时必须先读取一次。
  const hasTarget = tab === 'local' ? !!picked : isHttpUrl(url.trim())
  // 「目标没变」才能用已保存的标题/预览直接保存；换了文件或 URL → 必须先「读取文档」重新生成缩略图。
  const sameTarget = !!cur && (cur.kind === 'url'
    ? (tab === 'url' && isHttpUrl(url.trim()) && String(cur.url || '').trim() === url.trim())
    : (tab === 'local' && !!picked && String(cur.path || '') === picked))
  const canSave = !!hasTarget && !loading && (!!summary || sameTarget)
  const saveLabel = cur ? '保存更改' : '保存并挂到节点'
  const save = () => {
    if (!canSave) return
    const meta = { title: title.trim(), preview: pvw.trim() }
    if (tab === 'local' && picked) onPick(picked, meta)
    else if (tab === 'url') onPickUrl(url.trim(), meta)
  }
  // 切 tab：清掉上一 tab 的「读取结果」，但标题/预览输入框保留（更换文档时回填的原标题/原预览不丢）
  const switchTab = (id) => { if (id !== tab) { setTab(id); setSummary(null); setError('') } }
  const tabBtn = (id, label) => h('button', { key: id, className: 'bp-tab' + (tab === id ? ' on' : ''), onClick: () => switchTab(id) }, label)
  const toggleDir = (path) => setExpanded((e) => { const n = { ...e }; if (n[path]) delete n[path]; else n[path] = true; return n })

  // 新建文件（4 类型）/ 新建文件夹：成功后重新拉树，新文件自动读到缩略图（待保存）。
  const createNew = async () => {
    const raw = newPath.trim()
    if (!raw || busy) return
    setBusy(true); setNewErr('')
    try {
      const mode = newOpen  // 'file' | 'folder'
      const body = mode === 'file' ? { workspaceId, path: raw, kind: newKind } : { workspaceId, path: raw }
      const r = await fetch(`${BASE}/${mode === 'folder' ? 'folder/new' : 'docraw/new'}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json()
      if (!j || j.ok === false) { setNewErr(j?.error || '新建失败'); return }
      setNewOpen(''); setNewPath(''); setNewErr('')
      load()                                   // 重新拉树
      if (mode === 'file') pickLocal(j.path)   // 新文件选中 → 读缩略图 → 「保存并挂到节点」
    } catch (e) { setNewErr(String(e)) } finally { setBusy(false) }
  }
  // 点「＋ 新建文件」→ 开/关类型选择 popover；选一种 → 进入输入行
  const pickNewKind = (id) => { setNewKind(id); setNewOpen('file'); setNewErr(''); setNewPath('') }

  // q 非空：只显示路径命中的文件，祖先目录强制展开（不理会 collapsed）。
  const ql = q.trim().toLowerCase()
  const matches = (path) => !ql || path.toLowerCase().includes(ql)
  const highlight = (name, path) => {
    if (!ql) return name
    const i = path.toLowerCase().indexOf(ql)
    if (i < 0) return name
    const off = path.length - name.length
    const s = Math.max(0, i - off), e = Math.min(name.length, i - off + ql.length)
    if (e <= s) return name
    return [name.slice(0, s), h('b', { key: 'hl', style: { color: 'var(--dsw-alias-brand-primary)' } }, name.slice(s, e)), name.slice(e)]
  }
  // 目录树 → 扁平行 [{type:'dir'|'file', depth, name, path, count, open}]
  const rows = []
  const hasMatchIn = (d) => (d.files ?? []).some((f) => matches(f.path)) || (d.children ?? []).some((c) => hasMatchIn(c))
  const walk = (d, depth) => {
    const hasMatch = ql ? hasMatchIn(d) : true
    if (ql && !hasMatch) return
    const open = ql ? true : !!expanded[d.path]
    rows.push({ type: 'dir', depth, name: d.name, path: d.path, count: d.count ?? 0, open })
    if (!open) return
    for (const c of d.children ?? []) walk(c, depth + 1)
    for (const f of d.files ?? []) { if (matches(f.path)) rows.push({ type: 'file', depth: depth + 1, name: f.name, path: f.path }) }
  }
  for (const d of dirs ?? []) walk(d, 0)
  const rootFiles = (entries ?? []).filter((e) => !String(e.path).includes('/') && matches(e.path))
  const totalFiles = (entries ?? []).filter((e) => matches(e.path)).length
  const totalDirs = (() => { let n = 0; const cnt = (ds) => { for (const d of ds ?? []) { n += 1; cnt(d.children) } }; cnt(dirs); return n })()

  return h('div', { className: 'mmd-bindpanel', 'data-mmd-panel': 'doc' },
    h('div', { className: 'bp-hdr' }, cur ? '更换文档' : '挂文件'),
    h('div', { className: 'bp-tabs' }, tabBtn('local', '本地文件'), tabBtn('url', '在线 URL')),
    // 中段全部装进可滚动容器：内容再长也只滚中段，底部「取消/挂载」始终可见
    h('div', { className: 'bp-scroll' },
    tab === 'local'
      ? h('div', { className: 'bp-zone' },
          h('input', { className: 'bp-input', placeholder: '搜索当前工作区的文件…', value: q, onChange: (e) => setQ(e.target.value) }),
          h('div', { className: 'bp-toolbar' },
            h('button', { className: 'bp-tbtn' + ((newOpen === 'file' || newOpen === 'menu') ? ' on' : ''), onClick: () => { const n = newOpen === 'menu' ? '' : 'menu'; setNewOpen(n); setNewErr(''); setNewPath('') } }, '＋ 新建文件 ▾'),
            h('button', { className: 'bp-tbtn' + (newOpen === 'folder' ? ' on' : ''), onClick: () => { setNewOpen(newOpen === 'folder' ? '' : 'folder'); setNewErr(''); setNewPath('') } }, '＋ 新建文件夹')),
          newOpen === 'menu' ? h('div', { className: 'bp-typemenu' },
            h('div', { className: 'bp-tm-h' }, '新建哪种文件？'),
            NEW_KINDS.map((k) => h('button', { key: k.id, className: 'bp-tm-row', onClick: () => pickNewKind(k.id) },
              h('span', { className: 'bp-tm-ico' }, k.ico),
              h('span', { className: 'bp-tm-t' }, k.name,
                k.desc ? h('span', { className: 'bp-tm-d' }, ' · ' + k.desc) : null),
              h('span', { className: 'bp-tm-ext' }, k.ext))))
            : null,
          newOpen === 'file' || newOpen === 'folder' ? h('div', null,
            newOpen === 'file'
              ? h('div', { className: 'bp-hint' }, '新建' + kindInfo.name + ' · 相对路径（如 notes/周报）')
              : null,
            h('div', { className: 'bp-inline-new' },
              newOpen === 'file' ? h('span', { className: 'bp-tm-ico' }, kindInfo.ico) : null,
              h('input', { className: 'bp-input', autoFocus: true, placeholder: newOpen === 'folder' ? '新文件夹名（可带相对路径），如 notes/2026-12' : '相对路径，如 notes/周报', value: newPath, onChange: (e) => setNewPath(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') createNew() } }),
              h('button', { className: 'bp-btn primary', onClick: createNew, disabled: busy || !newPath.trim() }, newOpen === 'folder' ? '创建' : '创建并挂上')),
            newOpen === 'file' ? h('div', { className: 'bp-hint' }, '📁 会自动建：' + (newPath.includes('/') ? newPath.slice(0, newPath.lastIndexOf('/')) + '/' : '（当前目录）') + '　｜　后缀省略 → 自动补 ' + kindInfo.ext) : null,
            newErr ? h('div', { className: 'bp-hint err' }, '新建失败：' + newErr) : null) : null,
          h('div', { className: 'bp-tree' },
            entries === null ? h('div', { className: 'bp-empty' }, '加载中…') : null,
            rows.map((r) => r.type === 'dir'
              ? h('div', { key: 'd:' + r.path, className: 'bp-trow bp-tdir', style: { paddingLeft: 6 + r.depth * 16 }, onClick: () => toggleDir(r.path), title: r.path },
                  h('span', { className: 'bp-tw' }, r.open ? '▾' : '▸'),
                  h('span', { className: 'bp-ico' }, '📁'),
                  h('span', { className: 'bp-nm' }, r.name),
                  h('span', { className: 'bp-cnt' }, String(r.count)))
              : h('button', { key: 'f:' + r.path, className: 'bp-trow bp-tfile' + (picked === r.path ? ' on' : ''), style: { paddingLeft: 6 + r.depth * 16 + 14 }, onClick: () => pickLocal(r.path), title: r.path },
                  h('span', { className: 'bp-tw' }), h('span', { className: 'bp-ico' }, '📄'), h('span', { className: 'bp-nm' }, highlight(r.name, r.path)))),
            rows.length === 0 && rootFiles.length === 0 && entries !== null
              ? h('div', { className: 'bp-empty' }, ql ? '没有匹配的文件' : '这个工作区还没有文件，可以点「＋ 新建文件」')
              : null,
            rootFiles.map((e) => h('button', { key: 'f:' + e.path, className: 'bp-trow bp-tfile' + (picked === e.path ? ' on' : ''), style: { paddingLeft: 20 }, onClick: () => pickLocal(e.path), title: e.path },
              h('span', { className: 'bp-tw' }), h('span', { className: 'bp-ico' }, '📄'), h('span', { className: 'bp-nm' }, highlight(e.name, e.path))))),
          h('div', { className: 'bp-treefoot' }, ql ? `命中 ${totalFiles} 个文件` : `共 ${totalFiles} 个文件 · ${totalDirs} 个文件夹`))
      : h('div', { className: 'bp-zone' },
          h('textarea', { className: 'bp-input', placeholder: 'https://…', value: url, onChange: (e) => { setUrl(e.target.value); setSummary(null); setError('') }, rows: 2 }),
          h('div', { className: 'bp-foot', style: { padding: 0 } }, h('button', { className: 'bp-btn', onClick: readUrl, disabled: loading || !url.trim() || !isHttpUrl(url.trim()), title: isHttpUrl(url.trim()) ? '读取该网址并生成缩略图' : '只允许 http(s) 链接' }, '读取文档 →'))),
    loading ? h('div', { className: 'bp-loading' }, '正在读取文档并生成 AI 缩略图…') : null,
    error ? h('div', { className: 'bp-loading', style: { color: 'var(--dsw-alias-state-error-primary)' } }, '读取失败：' + error) : null,
    // 标题 + 缩略图预览：人工可改；读取文档 → AI 生成后自动回填，也可由 AI 工具（mindmap_doc_update_meta）改同样的字段
    h('div', { className: 'bp-card bp-meta-card', 'data-mmd-meta': 'doc' },
      h('div', { className: 'bp-ct' }, '节点卡片' + (summary ? (summary.via === 'local' ? '（本地兜底）' : '（AI 生成）') : (cur ? '（沿用已保存的标题 / 预览）' : ''))),
      h('div', { className: 'bp-meta-row' },
        h('label', { className: 'bp-meta-lbl' }, '标题'),
        h('input', { className: 'bp-input bp-meta-input', 'data-mm-input': 'doc-title', placeholder: summary?.title || '标题（留空则用文件名）', value: title, onChange: (e) => setTitle(e.target.value), spellCheck: false }),
      ),
      h('div', { className: 'bp-meta-row' },
        h('label', { className: 'bp-meta-lbl' }, '缩略图预览'),
        h('textarea', { className: 'bp-input bp-meta-input', 'data-mm-input': 'doc-preview', placeholder: summary?.summary || '给节点卡片的一句预览（留空则用正文前两行）', value: pvw, onChange: (e) => setPvw(e.target.value), rows: 2, spellCheck: false }),
      ),
    )),
    h('div', { className: 'bp-foot' },
      h('button', { className: 'bp-btn', onClick: onClose }, '取消'),
      h('button', { className: 'bp-btn primary', onClick: save, disabled: !canSave }, saveLabel)),
  )
}

// ── 绑会话面板（U6：只列本工作区 + 显示会话标题，不显示 id）────────────
export function BindSessionPanel({ React, sessions, nodeId, onPick, onClose }) {
  const h = React.createElement
  const list = sessions ?? []
  const stateText = (s) => (s.running ? '运行中' : s.pending ? '等你确认' : s.lastAgentError ? '出错' : '空闲')
  const stateCls = (s) => (s.running ? 'running' : s.pending ? 'waiting' : s.lastAgentError ? 'error' : '')
  return h('div', { className: 'mmd-bindpanel', 'data-mmd-panel': 'sess' },
    h('div', { className: 'bp-hdr' }, '绑会话 · 当前工作区'),
    h('div', { className: 'bp-list' },
      list.length
        ? list.map((s) => h('button', { key: s.sessionId, className: 'bp-row', onClick: () => onPick(s.sessionId), title: s.sessionId },
            h('span', { className: 'bp-title' }, h('span', { className: 'bp-dot ' + stateCls(s) }), s.title || '未命名会话'),
            h('span', { className: 'bp-sub' }, stateText(s))))
        : h('div', { className: 'bp-empty' }, '当前工作区没有可选会话')),
    h('div', { className: 'bp-foot' }, h('button', { className: 'bp-btn', onClick: onClose }, '取消')),
  )
}

// ── AI 处理此分支（弹窗：节点名 + 「你想让 AI 做什么？」 + 取消 / 发给 AI）────
// 提示词只含节点身份 + 用户要求 + 约束；分支内容由 AI 自己用 mindmap_read 读。
export function AiBranchDialog({ React, node, branchCount, pathTitles, busy, error, onSend, onClose }) {
  const h = React.createElement
  const [text, setText] = React.useState('')
  const taRef = React.useRef(null)
  const name = bareRenameText(node?.text) || '未命名节点'
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.() }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy])
  React.useEffect(() => { try { taRef.current && taRef.current.focus() } catch { /* ignore */ } }, [])
  const canSend = !!text.trim() && !busy
  const send = () => { if (canSend) onSend(text.trim()) }
  return h('div', { className: 'mmd-bindpanel mmd-aidialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'AI 处理此分支' },
    h('div', { className: 'bp-hdr' }, '✦ AI 处理此分支'),
    h('div', { className: 'bp-ai-node' },
      h('span', { className: 'bp-ai-nm' }, '节点：', h('b', null, name)),
      h('span', { className: 'bp-ai-count' }, `分支 ${branchCount} 个节点`),
    ),
    h('div', { className: 'bp-ai-body' },
      h('label', { className: 'bp-ai-label' }, '你想让 AI 做什么？'),
      h('textarea', {
        ref: taRef,
        className: 'bp-input bp-ai-input',
        rows: 4,
        placeholder: '例：按这些节点补一份实施方案，别改我原来的标题；或：把这几个分支合并成一个更清晰的分类',
        value: text,
        disabled: busy,
        onChange: (e) => setText(e.target.value),
        onKeyDown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send() } },
      }),
      h('div', { className: 'bp-hint' }, '必填。AI 会先读取这个节点下面所有节点，再结合你的要求执行。'),
      error ? h('div', { className: 'bp-hint bp-hint-err' }, error) : null,
    ),
    h('div', { className: 'bp-foot' },
      h('button', { className: 'bp-btn', onClick: onClose, disabled: busy }, '取消'),
      h('button', { className: 'bp-btn primary', onClick: send, disabled: !canSend }, busy ? '正在发送…' : '发给 AI'),
    ),
  )
}

// ── 子导图「重新拼接到原导图」确认弹窗 ─────────────────────────
export function MergeChildMapDialog({ React, childTitle, mode, setMode, busy, error, onMerge, onClose }) {
  const h = React.createElement
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.() }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy])
  const radio = (id, text) => h('label', { key: id, className: 'bp-mg-radio' + (mode === id ? ' on' : '') },
    h('input', { type: 'radio', name: 'merge-mode', checked: mode === id, disabled: busy, onChange: () => setMode(id) }),
    h('span', null, text),
  )
  return h('div', { className: 'mmd-bindpanel mmd-mgdialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '重新拼接到原导图' },
    h('div', { className: 'bp-hdr' }, '⤵ 重新拼接到原导图'),
    h('div', { className: 'bp-mg-body' },
      h('div', { className: 'bp-mg-note' }, '把子导图 ', h('b', null, `「${childTitle || '子导图'}」`), ' 合并回原导图（挂载它的节点下）。'),
      h('div', { className: 'bp-mg-label' }, '合并方式'),
      radio('asChild', '子图根 → 作为挂载节点的子节点挂上去（保留中心主题层级）'),
      radio('replace', '子图根替换挂载节点（用子图根的标题和子节点）'),
      h('div', { className: 'bp-hint' }, '子图文件 .dsh/mindmaps/ 仍保留（不删）；合并后挂载节点变回普通节点，内容展开在原导图里。'),
      error ? h('div', { className: 'bp-hint bp-hint-err' }, error) : null,
    ),
    h('div', { className: 'bp-foot' },
      h('button', { className: 'bp-btn', onClick: onClose, disabled: busy }, '取消'),
      h('button', { className: 'bp-btn primary', onClick: () => onMerge(mode), disabled: busy }, busy ? '正在拼接…' : '合并到原导图'),
    ),
  )
}

// ── 文档查看 / 编辑（全屏文档页：像 DSH 的文档预览，盖住顶部 tab 栏）──────────
export function DocModalView({ React, workspaceId, modal, setModal, onSaved }) {
  const h = React.createElement
  const [content, setContent] = React.useState(modal.content)
  const [dirty, setDirty] = React.useState(false)
  const mode = modal.mode
  // Esc 关闭（此前只能点 ✕）
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setModal(null) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const name = String(modal.path).split('/').pop()
  const dir = String(modal.path).slice(0, Math.max(0, String(modal.path).length - name.length)).replace(/\/$/, '')
  const page = h('div', { className: 'mmd-docpage', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, name,
        dir ? h('span', { className: 'mmd-docpage-path' }, dir + '/') : null),
      h('span', { className: 'grow' }),
      h('div', { className: 'segtabs' },
        h('button', { className: mode === 'preview' ? 'on' : '', onClick: () => setModal({ ...modal, mode: 'preview' }) }, '预览'),
        h('button', { className: mode === 'edit' ? 'on' : '', onClick: () => setModal({ ...modal, mode: 'edit' }) }, '编辑'),
      ),
      mode === 'edit' ? h('button', { className: 'primary', onClick: async () => { await saveDocRaw(workspaceId, modal.path, content); setModal(null); onSaved?.() } }, '保存') : null,
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: () => setModal(null) }, '✕'),
    ),
    h('div', { className: 'mmd-docpage-body' },
      mode === 'preview'
        ? h('div', { className: 'mmd-docpage-prose', dangerouslySetInnerHTML: { __html: mdRender(content) } })
        : h('textarea', { className: 'mmd-docpage-input', value: content, onChange: (e) => { setContent(e.target.value); setDirty(true) }, spellCheck: false })),
    h('div', { className: 'mmd-docpage-foot' }, h('span', { className: 'mmd-docpage-path' }, modal.path), h('span', null, content.length + ' 字')),
  )
  // portal 到 document.body：跳出 .dsh-ym-mindmap-root 的 isolation 栈上下文，才能盖住顶部 tab 栏。
  try { return typeof document !== 'undefined' && createPortal ? createPortal(page, document.body) : page } catch { return page }
}

// ── 会话弹窗：看这个会话的消息（点会话节点打开；「↪ 打开会话」切到会话）────────
export function SessionModalView({ React, modal, setModal, sessionTitle, onOpenSession }) {
  const h = React.createElement
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setModal(null) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const data = modal.data
  const msgs = data && Array.isArray(data.messages) ? data.messages : []
  const roleLabel = (m) => m.role === 'user' ? '你' : m.role === 'assistant' ? 'AI' : m.role === 'tool-call' ? ('🛠 ' + (m.name || 'tool')) : '↳ 工具结果'
  const page = h('div', { className: 'mmd-docpage mmd-sesspage', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, sessionTitle || modal.sessionId || '会话'),
      h('span', { className: 'grow' }),
      h('button', { onClick: () => onOpenSession?.(modal.sessionId) }, '↪ 打开会话'),
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: () => setModal(null) }, '✕'),
    ),
    h('div', { className: 'mmd-docpage-body mmd-sessbody' },
      modal.loading ? h('div', { className: 'mmd-loading' }, '读取会话中…') : null,
      modal.error ? h('div', { className: 'mmd-loading' }, '读取会话失败：' + modal.error) : null,
      !modal.loading && !modal.error
        ? (msgs.length
            ? h('div', { className: 'mmd-sesslist' }, msgs.map((m, i) => h('div', { key: i, className: 'mmd-msg mmd-msg-' + m.role },
                h('div', { className: 'mmd-msg-role' }, roleLabel(m)),
                h('div', { className: 'mmd-msg-text' }, m.text && m.text.length ? m.text : '（空）'))))
            : h('div', { className: 'mmd-loading' }, '这个会话没有可显示的消息'))
        : null,
    ),
    h('div', { className: 'mmd-docpage-foot' },
      h('span', { className: 'mmd-docpage-path' }, modal.sessionId || ''),
      h('span', null, data ? `${msgs.length} / ${data.total ?? msgs.length} 条` : '')),
  )
  try { return typeof document !== 'undefined' && createPortal ? createPortal(page, document.body) : page } catch { return page }
}

// ── 文件预览弹窗（图片 / Excel / PDF / Word）──────────────
export function FilePreviewModal({ React, modal, setModal }) {
  const h = React.createElement
  React.useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setModal(null) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const d = modal.data || {}
  const kind = d.kind || fileKindOf(modal.path)
  const name = String(modal.path || '').split(/[\\/]/).pop()
  let body = null
  if (modal.loading) body = h('div', { className: 'mmd-loading' }, '读取中…')
  else if (modal.error) body = h('div', { className: 'mmd-loading' }, '预览失败：' + modal.error)
  else if (kind === 'image') body = h('img', { className: 'mmd-file-img', src: d.src, alt: name })
  else if (kind === 'pdf') body = h('iframe', { className: 'mmd-file-pdf', src: d.src, title: name })
  else if (kind === 'excel') body = h('div', { className: 'mmd-file-xls' },
    ...(d.sheets || []).map((sh, si) => h('div', { key: si, className: 'mmd-xls-sheet' },
      h('div', { className: 'mmd-xls-tab' }, sh.name || ('Sheet' + (si + 1))),
      h('table', { className: 'mmd-xtable' }, h('tbody', null,
        (sh.rows || []).map((row, ri) => h('tr', { key: ri }, (row || []).map((c, ci) => h('td', { key: ci }, String(c ?? ''))))))),
    )))
  else if (kind === 'word') body = h('div', { className: 'mmd-file-word' },
    ...(d.blocks || []).map((b, i) => b.type === 'table'
      ? h('table', { key: i, className: 'mmd-xtable' }, h('tbody', null, (b.rows || []).map((row, ri) => h('tr', { key: ri }, (row || []).map((c, ci) => h('td', { key: ci }, String(c ?? '')))))))
      : h('p', { key: i, className: 'mmd-word-p' }, b.text)))
  else if (kind === 'text') body = h('div', null,
    d.truncated ? h('div', { className: 'mmd-file-text notice' }, '文本超过 200KB，已截断显示前 200KB（共 ' + (d.bytes ?? 0) + ' 字节）') : null,
    h('pre', { className: 'mmd-file-text' }, String(d.text ?? '')))
  else body = h('div', { className: 'mmd-loading' }, '不支持预览的格式')
  const page = h('div', { className: 'mmd-docpage mmd-filepage', role: 'dialog', 'aria-modal': 'true' },
    h('div', { className: 'mmd-docpage-hdr' },
      h('div', { className: 'mmd-docpage-title' }, name),
      h('span', { className: 'grow' }),
      h('button', { className: 'mmd-docpage-close', title: '关闭 (Esc)', onClick: () => setModal(null) }, '✕'),
    ),
    h('div', { className: 'mmd-docpage-body mmd-filebody' }, body),
    h('div', { className: 'mmd-docpage-foot' }, h('span', { className: 'mmd-docpage-path' }, modal.path),
      h('span', null, kind === 'text' ? ('共 ' + String(d.text ?? '').length + ' 字') : (FILE_KIND_LABEL[kind] || ''))),
  )
  try { return typeof document !== 'undefined' && createPortal ? createPortal(page, document.body) : page } catch { return page }
}

export default createMindMapView
