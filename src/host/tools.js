/**
 * dsh-ym-mindmap — 模型侧工具（ctx.tools.register(...)）。
 *
 * mindmap_doc_list / mindmap_doc_bind / mindmap_doc_unbind
 * mindmap_session_bind / mindmap_session_unbind
 * mindmap_read / mindmap_save
 *
 * 与 UI 共用同一套 Host 方法（同一操作只实现一份）。
 * DSH 的工具定义要求：parameters 是 JSON Schema（type:'object'），且必须声明 output { schema, render }。
 */
import { findNode, renderMarkdown, parseMarkdown } from './markdown.js'
import { memberSessions, readWorkspaceMap, writeWorkspaceMap, workspaceDir, getWorkspace } from './workspace.js'
import { listDocs, readDocRaw, saveDocRaw } from './docs.js'
import { readChildMap, writeChildMap, createChildMap } from './maps.js'
import { addChild, addSibling, addParent, renameNode, removeNode, reparent, toggleFold, cloneTree } from '../client/lib/treeOps.js'
import { TOOL_PREFIX } from '../shared/constants.js'

/** 去掉节点 markers 里的 ref 记号（doc:/session:/map:/map-summary:），保留其它（fold/left/…）。 */
export function stripRefMarkers(node) {
  const m = (node.markers ?? []).filter((x) => !/^(doc:|session:|map:|map-summary:)/.test(String(x)))
  node.markers = m
  return node
}

/**
 * 绑定：在导图里找到节点 → 写 docRef / sessionRef / mapRef 记号 → 写回。
 * 返回 { ok, path, nodeId }。
 */
export async function bindDocTree(workspace, { nodeId, docPath, url, title, preview }) {
  const map = await readWorkspaceMap(workspace)
  if (!map.exists) throw new Error('mindmap not found')
  const node = findNode(map.tree, nodeId)
  if (!node) throw new Error('node not found')
  stripRefMarkers(node)
  const meta = {}
  if (typeof title === 'string' && title.trim()) meta.title = title.trim()
  if (typeof preview === 'string' && preview.trim()) meta.preview = preview.trim()
  if (docPath) node.docRef = { kind: 'local', path: String(docPath), ...meta }
  else if (url) node.docRef = { kind: 'url', url: String(url), ...meta }
  node.sessionRef = null
  node.mapRef = null
  await writeWorkspaceMap(workspace, renderMarkdown(map.tree))
  return { ok: true, path: map.path, nodeId }
}

export async function bindSessionTree(workspace, { nodeId, sessionId }) {
  const map = await readWorkspaceMap(workspace)
  if (!map.exists) throw new Error('mindmap not found')
  const node = findNode(map.tree, nodeId)
  if (!node) throw new Error('node not found')
  stripRefMarkers(node)
  node.sessionRef = { sessionId: String(sessionId) }
  node.docRef = null
  node.mapRef = null
  await writeWorkspaceMap(workspace, renderMarkdown(map.tree))
  return { ok: true, path: map.path, nodeId }
}

export async function unbindTreeNode(workspace, { nodeId }) {
  const map = await readWorkspaceMap(workspace)
  if (!map.exists) throw new Error('mindmap not found')
  const node = findNode(map.tree, nodeId)
  if (!node) throw new Error('node not found')
  stripRefMarkers(node)
  node.docRef = null
  node.sessionRef = null
  node.mapRef = null
  await writeWorkspaceMap(workspace, renderMarkdown(map.tree))
  return { ok: true, path: map.path, nodeId }
}

/** 给节点挂子导图（写 mapRef → %%map:<mapId>%% 记号）。 */
export async function bindMapTree(workspace, { nodeId, mapId, title, preview }) {
  const map = await readWorkspaceMap(workspace)
  if (!map.exists) throw new Error('mindmap not found')
  const node = findNode(map.tree, nodeId)
  if (!node) throw new Error('node not found')
  stripRefMarkers(node)
  const ref = { mapId: String(mapId) }
  // 子导图卡片的「标题 / 缩略图预览」也可手改或由 AI 改：title → mapRef.title（缺省 ≡ 子图根节点文字），summary → mapRef.summary
  if (typeof title === 'string' && title.trim()) ref.title = title.trim()
  if (typeof preview === 'string' && preview.trim()) ref.summary = preview.trim()
  node.mapRef = ref
  node.docRef = null
  node.sessionRef = null
  await writeWorkspaceMap(workspace, renderMarkdown(map.tree))
  return { ok: true, path: map.path, nodeId }
}

/**
 * 只改已绑定节点的「标题 / 缩略图预览」（不动绑定目标本身）：
 *   · 文档节点 docRef.title / docRef.preview（两种 kind 都行；空串 = 清掉改过的值，回到默认）
 *   · 子导图节点 mapRef.title / mapRef.summary（空串 = 清掉，title 缺省退回子图根节点文字）
 * 节点没绑定文档/子导图 → 报错，让模型先 bind。
 */
export async function updateNodeMetaTree(workspace, { nodeId, title, preview }) {
  const map = await readWorkspaceMap(workspace)
  if (!map.exists) throw new Error('mindmap not found')
  const node = findNode(map.tree, nodeId)
  if (!node) throw new Error('node not found')
  // 旧的 doc-title / doc-preview 记号也挂在 node.markers 上；先清掉，再按 docRef 的新值由 renderMarkdown 重建，
  // 否则清空后旧记号会原样写回、从 md 重新解析时又「复活」。
  const drop = (re) => { node.markers = (node.markers ?? []).filter((m) => !re.test(String(m))) }
  const applyMeta = (target, name, titleMarker, previewMarker) => {
    if (typeof title === 'string') {
      drop(titleMarker)
      const t = title.trim()
      if (t) target.title = t; else delete target.title
    }
    if (typeof preview === 'string') {
      drop(previewMarker)
      const p = preview.trim()
      if (p) target[name] = p; else delete target[name]
    }
  }
  if (node.docRef) {
    applyMeta(node.docRef, 'preview', /^doc-title:/, /^doc-preview:/)
  } else if (node.mapRef) {
    applyMeta(node.mapRef, 'summary', /^map-title:/, /^map-summary:/)
  } else {
    throw new Error('node has no doc or map binding: ' + nodeId)
  }
  await writeWorkspaceMap(workspace, renderMarkdown(map.tree))
  return {
    ok: true, path: map.path, nodeId,
    title: node.docRef ? (node.docRef.title ?? '') : (node.mapRef.title ?? ''),
    preview: node.docRef ? (node.docRef.preview ?? '') : (node.mapRef.summary ?? ''),
  }
}

function idsOf(tree) { const s = new Set(); const w = (n) => { if (!n) return; s.add(n.id); (n.children || []).forEach(w) }; w(tree); return s }

const wsParam = { type: 'string', description: '工作区 id。**可省略**：不传时按当前会话的 cwd 自动对到工作区（ctx.workspaceRegistry）；显式传时原样生效。' }
const nodeIdParam = { type: 'string', description: '节点 id（导图树上节点的 id）' }

/** cwd 比较：Windows 不分大小写、容忍末尾反斜杠 / 正斜杠混写。 */
function samePath(a, b) {
  const norm = (s) => String(s ?? '').replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase()
  return !!a && !!b && norm(a) === norm(b)
}

/**
 * 找「这次调用」的工作区。
 *   1) 显式传了 workspaceId → ctx.workspaceRegistry.get(它)；
 *   2) 没传 → 用调用会话的 cwd（exec.agent.session.header.cwd）对 workspaceRegistry.list() 的 path；
 *   3) 都不行 → 抛一句带候选列表的错（让模型能自己改）。
 */
export function resolveWorkspace(ctx, workspaceId, exec) {
  const reg = ctx.workspaceRegistry
  const explicit = typeof workspaceId === 'string' ? workspaceId.trim() : ''
  if (explicit) {
    const hit = getWorkspace(ctx, explicit)
    if (hit) return hit
    throw new Error(`workspace not found: ${explicit}（要工作区 id，不是路径；可省略不传，会自动按会话 cwd 解析）`)
  }
  const cwd = exec?.agent?.session?.header?.cwd
  const all = reg?.list?.() ?? []
  if (cwd) {
    const dirOf = (w) => { try { return workspaceDir(ctx, w) } catch { return '' } }
    const hit = all.find((w) => samePath(dirOf(w), cwd))
    if (hit) return getWorkspace(ctx, hit.id) ?? hit
  }
  const candidates = all.slice(0, 20).map((w) => `${w.id} ${w.title ?? ''}`).join('; ')
  throw new Error(`workspace not resolved: 未传 workspaceId，会话 cwd 也没对上（cwd=${cwd ?? '无'}）。可选：${candidates || '（workspaceRegistry 为空）'}`)
}

/** 稳定输出 schema：绑定类工具统一返回 { ok, path, nodeId }。 */
const BIND_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: true,
    properties: { ok: { type: 'boolean' }, path: { type: 'string' }, nodeId: { type: 'string' } },
    required: ['ok'],
  },
  render: (_args, value) => [{ type: 'text', text: `done: ${JSON.stringify(value)}` }],
}

/** 造出全部工具定义（ctx 依赖注入）。 */
export function createTools(ctx) {
  const wsOf = (workspaceId, exec) => resolveWorkspace(ctx, workspaceId, exec)
  const defs = [
    {
      name: 'mindmap_doc_list',
      description: '列工作区里的 .md 文档（返回 path 列表），用于给节点挂文档。根目录过满时可传 dir 缩到某个子目录。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, dir: { type: 'string', description: '相对工作区的子目录，缺省为根' } } },
      output: {
        schema: { type: 'object', additionalProperties: true, properties: { entries: { type: 'array' } }, required: ['entries'] },
        render: (_a, v) => {
          const list = v.entries ?? []
          const shown = list.slice(0, 200).map((e) => (typeof e === 'string' ? e : (e.path ?? e.name ?? JSON.stringify(e))))
          const more = list.length > shown.length ? `\n…还有 ${list.length - shown.length} 个` : ''
          return [{ type: 'text', text: (shown.length ? shown.join('\n') : '（这个工作区没有 .md 文档）') + more + `\n\n共 ${list.length} 个文档` }]
        },
      },
      execute: async ({ workspaceId, dir }, exec) => {
        const all = await listDocs(wsOf(workspaceId, exec), dir ?? '')
        // 工具只列 .md/.markdown（挂文档是给 md 用的）；浅层排前面，别让大目录把额度吃光。
        const md = all.filter((e) => /\.(md|markdown)$/i.test(String(e.name ?? e.path ?? '')))
        md.sort((a, b) => String(a.path ?? '').split('/').length - String(b.path ?? '').split('/').length)
        return { entries: md }
      },
    },
    {
      name: 'mindmap_session_list',
      description: '列工作区的成员会话（sessionId + 标题 + archived 是否已归档），用于给节点绑会话。只想绑未归档的，就筛 archived=false。',
      parameters: { type: 'object', properties: { workspaceId: wsParam } },
      output: {
        schema: { type: 'object', additionalProperties: true, properties: { sessions: { type: 'array' } }, required: ['sessions'] },
        render: (_a, v) => {
          const list = v.sessions ?? []
          if (!list.length) return [{ type: 'text', text: '（这个工作区没有会话）' }]
          const lines = list.map((s) => `${s.archived ? '[已归档]' : '[未归档]'} ${s.sessionId} | ${s.title ?? ''}`)
          const arch = list.filter((s) => s.archived).length
          return [{ type: 'text', text: lines.join('\n') + `\n\n共 ${list.length} 个会话（未归档 ${list.length - arch} / 已归档 ${arch}）` }]
        },
      },
      execute: async ({ workspaceId }, exec) => {
        const ws = wsOf(workspaceId, exec)
        const archived = new Set(Array.isArray(ctx.workspaceRegistry?.archivedSessionIds) ? ctx.workspaceRegistry.archivedSessionIds : [])
        const sessions = memberSessions(ctx, ws).map((s) => ({ ...s, archived: archived.has(s.sessionId) }))
        return { sessions }
      },
    },
    {
      name: 'mindmap_doc_bind',
      description: '给节点挂文档（写 docRef → %%doc:…%% 记号）；已绑定的节点再调用 = 更换文档。path 为本地文件相对路径，url 为在线地址（http/https）。可选 title / preview：自定义节点卡片的标题与缩略图预览文案（不传则用文件名 / 正文前两行 / 地址）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam, path: { type: 'string' }, url: { type: 'string' }, title: { type: 'string', description: '节点卡片的标题（可选）' }, preview: { type: 'string', description: '节点卡片的缩略图预览文案（可选，一两行）' } }, required: ['nodeId'] },
      output: BIND_OUTPUT,
      execute: async (a, exec) => bindDocTree(wsOf(a.workspaceId, exec), { nodeId: a.nodeId, docPath: a.path, url: a.url, title: a.title, preview: a.preview }),
    },
    {
      name: 'mindmap_doc_update_meta',
      description: '改写已绑定节点（文档节点或子导图节点）的标题与缩略图预览，不动绑定目标本身。传 title / preview（可只传一个；空串 = 清掉改过的值回到默认）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam, title: { type: 'string', description: '节点卡片标题（空串=清掉自定义标题）' }, preview: { type: 'string', description: '节点卡片缩略图预览文案（空串=清掉自定义预览）' } }, required: ['nodeId'] },
      output: BIND_OUTPUT,
      execute: async (a, exec) => updateNodeMetaTree(wsOf(a.workspaceId, exec), { nodeId: a.nodeId, title: a.title, preview: a.preview }),
    },
    {
      name: 'mindmap_doc_unbind',
      description: '解绑节点的文档（去掉 docRef 记号）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam }, required: ['nodeId'] },
      output: BIND_OUTPUT,
      execute: async (a, exec) => unbindTreeNode(wsOf(a.workspaceId, exec), { nodeId: a.nodeId }),
    },
    {
      name: 'mindmap_session_bind',
      description: '给节点绑会话（写 %%session:<sessionId>%% 记号）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam, sessionId: { type: 'string' } }, required: ['nodeId', 'sessionId'] },
      output: BIND_OUTPUT,
      execute: async (a, exec) => bindSessionTree(wsOf(a.workspaceId, exec), a),
    },
    {
      name: 'mindmap_session_unbind',
      description: '解绑节点的会话（去掉 %%session:%% 记号）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam }, required: ['nodeId'] },
      output: BIND_OUTPUT,
      execute: async (a, exec) => unbindTreeNode(wsOf(a.workspaceId, exec), { nodeId: a.nodeId }),
    },
    {
      name: 'mindmap_read',
      description: '读工作区导图（markdown + tree）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam } },
      output: {
        schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, exists: { type: 'boolean' }, markdown: { type: 'string' }, tree: { oneOf: [{ type: 'object' }, { type: 'null' }] } }, required: ['ok'] },
        render: (_a, v) => [{ type: 'text', text: v.exists ? String(v.markdown ?? '') : '这个工作区还没有思维导图' }],
      },
      execute: async (a, exec) => { const m = await readWorkspaceMap(wsOf(a.workspaceId, exec)); return { ok: true, exists: m.exists, markdown: m.exists ? m.text : '', tree: m.exists ? m.tree : null } },
    },
    {
      name: 'mindmap_save',
      description: '写工作区导图（传 markdown 或 tree）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, markdown: { type: 'string' }, tree: { type: 'object' } } },
      output: {
        schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, path: { type: 'string' }, bytes: { type: 'integer' } }, required: ['ok'] },
        render: (_a, v) => [{ type: 'text', text: `saved ${v.path ?? ''} (${v.bytes ?? 0} B)` }],
      },
      execute: async (a, exec) => { const ws = wsOf(a.workspaceId, exec); const md = typeof a.markdown === 'string' ? a.markdown : renderMarkdown(a.tree); const out = await writeWorkspaceMap(ws, md); return { ok: true, ...out } },
    },
    {
      name: 'mindmap_map_read',
      description: '读子导图（.dsh/mindmaps/<mapId>.md → markdown + tree）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, mapId: { type: 'string' } }, required: ['mapId'] },
      output: {
        schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, exists: { type: 'boolean' }, markdown: { type: 'string' }, tree: { oneOf: [{ type: 'object' }, { type: 'null' }] } }, required: ['ok'] },
        render: (_a, v) => [{ type: 'text', text: v.exists ? String(v.markdown ?? '') : '这个子导图不存在' }],
      },
      execute: async (a, exec) => { const r = await readChildMap(wsOf(a.workspaceId, exec), String(a.mapId ?? '')); return { ok: true, exists: r.exists, markdown: r.exists ? r.text : '', tree: r.exists ? r.tree : null, mapId: String(a.mapId ?? '') } },
    },
    {
      name: 'mindmap_map_save',
      description: '写子导图（.dsh/mindmaps/<mapId>.md；传 markdown 或 tree）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, mapId: { type: 'string' }, markdown: { type: 'string' }, tree: { type: 'object' } }, required: ['mapId'] },
      output: { schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, path: { type: 'string' }, bytes: { type: 'integer' } }, required: ['ok'] }, render: (_a, v) => [{ type: 'text', text: `saved ${v.path ?? ''} (${v.bytes ?? 0} B)` }] },
      execute: async (a, exec) => { const ws = wsOf(a.workspaceId, exec); const md = typeof a.markdown === 'string' ? a.markdown : renderMarkdown(a.tree); const out = await writeChildMap(ws, String(a.mapId ?? ''), md); return { ok: true, ...out, mapId: String(a.mapId ?? '') } },
    },
    {
      name: 'mindmap_map_bind',
      description: '给节点挂子导图（写 mapRef → %%map:<mapId>%% 记号）。可选 title / preview：自定义子导图卡片的标题与缩略图预览（preview → mapRef.summary）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam, mapId: { type: 'string' }, title: { type: 'string' }, preview: { type: 'string' } }, required: ['nodeId', 'mapId'] },
      output: BIND_OUTPUT,
      execute: async (a, exec) => bindMapTree(wsOf(a.workspaceId, exec), { nodeId: a.nodeId, mapId: a.mapId, title: a.title, preview: a.preview }),
    },
    {
      name: 'mindmap_map_create',
      description: '新建一张子导图（.dsh/mindmaps/<mapId>.md，只有中心节点）并挂到节点上。传 nodeId 时顺手 bind；title 缺省用节点文字。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam, title: { type: 'string' }, mapId: { type: 'string' } }, required: ['nodeId'] },
      output: {
        schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, mapId: { type: 'string' }, path: { type: 'string' }, nodeId: { type: 'string' } }, required: ['ok'] },
        render: (_a, v) => [{ type: 'text', text: `created submap ${v.mapId ?? ''} → ${v.path ?? ''}（已挂到节点 ${v.nodeId ?? ''}）` }],
      },
      execute: async (a, exec) => {
        const ws = wsOf(a.workspaceId, exec)
        const map = await readWorkspaceMap(ws)
        if (!map.exists) throw new Error('mindmap not found')
        const node = findNode(map.tree, a.nodeId)
        if (!node) throw new Error('node not found')
        const out = await createChildMap(ws, { mapId: a.mapId, title: a.title || node.text || '子主题' })
        stripRefMarkers(node)
        node.mapRef = { mapId: out.mapId }
        node.docRef = null
        node.sessionRef = null
        await writeWorkspaceMap(ws, renderMarkdown(map.tree))
        return { ok: true, mapId: out.mapId, path: out.path, nodeId: a.nodeId }
      },
    },
    {
      name: 'mindmap_map_unbind',
      description: '解绑节点的子导图（去掉 mapRef 记号）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, nodeId: nodeIdParam }, required: ['nodeId'] },
      output: BIND_OUTPUT,
      execute: async (a, exec) => unbindTreeNode(wsOf(a.workspaceId, exec), { nodeId: a.nodeId }),
    },
    {
      name: 'mindmap_doc_read',
      description: '读本地 md 文档正文（docraw，给后续改稿用）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, path: { type: 'string' } }, required: ['path'] },
      output: { schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, path: { type: 'string' }, text: { type: 'string' } }, required: ['ok'] }, render: (_a, v) => [{ type: 'text', text: String(v.text ?? '') }] },
      execute: async (a, exec) => { const d = await readDocRaw(wsOf(a.workspaceId, exec), String(a.path ?? '')); return { ok: true, ...d } },
    },
    {
      name: 'mindmap_doc_save',
      description: '写本地 md 文档正文（docraw/save）。',
      parameters: { type: 'object', properties: { workspaceId: wsParam, path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
      output: { schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, path: { type: 'string' } }, required: ['ok'] }, render: (_a, v) => [{ type: 'text', text: `saved ${v.path ?? ''}` }] },
      execute: async (a, exec) => { const out = await saveDocRaw(wsOf(a.workspaceId, exec), String(a.path ?? ''), String(a.content ?? '')); return { ok: true, ...out } },
    },
    {
      name: 'mindmap_node',
      description: '节点级原子操作（不用整树重写）：action=addChild/addSibling/addParent/rename/remove/move/fold/color。add* 用 parentId 或 nodeId + text；move 用 nodeId + targetId；fold 用 nodeId + folded；color 用 nodeId + color（空串=清除）。',
      parameters: {
        type: 'object',
        properties: {
          workspaceId: wsParam,
          action: { type: 'string', enum: ['addChild', 'addSibling', 'addParent', 'rename', 'remove', 'move', 'fold', 'color'] },
          nodeId: nodeIdParam,
          parentId: { type: 'string' },
          targetId: { type: 'string' },
          text: { type: 'string' },
          folded: { type: 'boolean' },
          color: { type: 'string' },
        },
        required: ['action'],
      },
      output: BIND_OUTPUT,
      execute: async (a, exec) => {
        const ws = wsOf(a.workspaceId, exec)
        const m = await readWorkspaceMap(ws)
        if (!m.exists) throw new Error('mindmap not found')
        let tree = m.tree
        let nodeId = a.nodeId
        const act = String(a.action || '')
        if (act === 'addChild') { if (!a.parentId) throw new Error('parentId required'); const before = idsOf(tree); tree = addChild(tree, a.parentId, a.text || '新节点'); nodeId = [...idsOf(tree)].find((id) => !before.has(id)) }
        else if (act === 'addSibling') { const before = idsOf(tree); tree = addSibling(tree, a.nodeId, a.text || '新节点'); nodeId = [...idsOf(tree)].find((id) => !before.has(id)) }
        else if (act === 'addParent') { const before = idsOf(tree); tree = addParent(tree, a.nodeId, a.text || '新节点'); nodeId = [...idsOf(tree)].find((id) => !before.has(id)) }
        else if (act === 'rename') { if (typeof a.text !== 'string' || !a.text.trim()) throw new Error('text required'); tree = renameNode(tree, a.nodeId, a.text) }
        else if (act === 'remove') { if (a.nodeId === tree.id) throw new Error('cannot remove root'); tree = removeNode(tree, a.nodeId) }
        else if (act === 'move') { if (!a.targetId) throw new Error('targetId required'); tree = reparent(tree, a.nodeId, a.targetId) }
        else if (act === 'fold') { const nd = findNode(tree, a.nodeId); if (!nd) throw new Error('node not found'); const cur = (nd.markers || []).includes('fold'); if (!!a.folded !== cur) tree = toggleFold(tree, a.nodeId) }
        else if (act === 'color') { const nt = cloneTree(tree); const nd = findNode(nt, a.nodeId); if (!nd) throw new Error('node not found'); nd.markers = (nd.markers || []).filter((x) => !/^color:/.test(String(x))); if (a.color) nd.markers.push('color:' + a.color); tree = nt }
        else throw new Error('unknown action: ' + act)
        await writeWorkspaceMap(ws, renderMarkdown(tree))
        return { ok: true, path: m.path, nodeId: nodeId || a.nodeId, action: act }
      },
    },
  ]
  // dev 身份：工具名加 TOOL_PREFIX，避免与正式包同名注册冲突（TOOL_PREFIX 在 main 上不存在 → 保持原名）。
  return TOOL_PREFIX ? defs.map((d) => ({ ...d, name: d.name.replace(/^mindmap_/, TOOL_PREFIX) })) : defs
}

export { parseMarkdown }
