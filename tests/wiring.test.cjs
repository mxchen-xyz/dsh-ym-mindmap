// tests/wiring.test.cjs —— 接线冒烟：MindMapView 是 preview 移植版（自绘画布），不是空架子
const assert = require('node:assert')
const path = require('node:path')
const fs = require('node:fs')

const root = path.join(__dirname, '..')
const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
const model = fs.readFileSync(path.join(root, 'src', 'client', 'lib', 'mindmapModel.js'), 'utf8')
const layout = fs.readFileSync(path.join(root, 'src', 'client', 'lib', 'layout.js'), 'utf8')
const css = fs.readFileSync(path.join(root, 'src', 'client', 'styles', 'preview-port.css'), 'utf8')

// preview 移植的关键接线
assert.ok(view.includes("from '../lib/mindmapModel.js'"), 'MindMapView 应引入 mindmapModel（nodeHtml）')
assert.ok(view.includes("from '../lib/layout.js'"), 'MindMapView 应引入 layout（computeLayout）')
assert.ok(view.includes('computeLayout('), 'MindMapView 应调用 computeLayout')
assert.ok(view.includes('edgeSegments('), 'MindMapView 应画连线')
assert.ok(view.includes('nodeHtml('), 'MindMapView 应渲染节点 HTML')
assert.ok(view.includes('EmptyStateView'), 'MindMapView 应有空状态组件')
assert.ok(view.includes('ContextMenuView'), 'MindMapView 应有右键菜单')
assert.ok(view.includes('DocModalView'), 'MindMapView 应有文档弹窗')
assert.ok(view.includes('useLayoutEffect'), '布局要用 useLayoutEffect 量 DOM')
assert.ok(view.includes('workspaceIdFromSnapshot('), '从 useWorkspaces 快照推 workspaceId')
assert.ok(view.includes('.catch('), 'loadWorkspaceMap 应有 catch')

// 编辑接线（缺口收敛）：treeOps / history / shortcuts / sessionState
assert.ok(view.includes("from '../lib/treeOps.js'"), 'MindMapView 应引入 treeOps')
assert.ok(view.includes("from '../lib/history.js'"), 'MindMapView 应引入 history')
assert.ok(view.includes("from '../lib/shortcuts.js'"), 'MindMapView 应引入 shortcuts')
assert.ok(view.includes("from '../lib/sessionState.js'"), 'MindMapView 应引入 sessionState')
assert.ok(view.includes('shortcutOf('), '键盘快捷键应接 shortcutOf')
assert.ok(view.includes('reparent('), '拖拽换父级应接 reparent')
assert.ok(view.includes('toggleFold('), '折叠应接 toggleFold')
assert.ok(view.includes('loadChildMap('), '子导图应接 loadChildMap')
assert.ok(view.includes('openSession'), '会话卡片应接 uiWorkspace.openSession')
assert.ok(view.includes('loadSessionActivity('), '应调 /session-activity')
assert.ok(view.includes('bindSession('), '应能绑会话')

// 回归：client/index.js 的 apply 不能直接读未声明的 ctx 服务（cordis 4.2 会 throw → occupant 消失）
const indexSrc = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8')
assert.equal(/ctx\.uiWorkspace/.test(indexSrc), false, '不能直接读 ctx.uiWorkspace（要用 ctx.get()）')
assert.ok(indexSrc.includes("ctx.get('uiWorkspace')"), '应通过 ctx.get 读可选服务 uiWorkspace')
const injectMatch = indexSrc.match(/const inject\s*=\s*\[([^\]]*)\]/)
assert.ok(injectMatch, 'index.js 应有 inject 数组')
const declared = injectMatch[1].split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean)
const ctxAccess = [...indexSrc.matchAll(/ctx\.(\w+)/g)].map((m) => m[1]).filter((n) => !['get', 'effect', 'slots', 'locale', 'inject'].includes(n))
for (const name of new Set(ctxAccess)) assert.ok(declared.includes(name), `ctx.${name} 必须声明在 inject 里`)


// preview-port.css 有画布与卡片样式
assert.ok(css.includes('.md-node') && css.includes('.md-node.docnode') && css.includes('.md-node.mapnode'), 'preview css 应包含节点样式')
assert.ok(model.includes('PALETTE') && model.includes('kindOf'), 'model 有 kindOf/PALETTE')
assert.ok(layout.includes('layoutSide') || layout.includes('place('), 'layout 有 place')

console.log('wiring.test.cjs OK')
