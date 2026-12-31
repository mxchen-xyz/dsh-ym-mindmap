#!/usr/bin/env node
// tests/drawio-native.test.cjs — 原生右侧栏降级通道（没有 dsh-better-sidebar 时）的接线与地址解析
const assert = require('node:assert')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')

;(async () => {
  const root = path.join(__dirname, '..')
  const addr = await import(pathToFileURL(path.join(root, 'src', 'client', 'lib', 'drawioAddress.js')).href)

  // 地址解析：session 范围（相对路径）
  const a = addr.parseDrawioAddress('dsh-resource://file/session/s1/diagrams/flow.drawio', '')
  assert.deepEqual(a, { scope: 'session', sessionId: 's1', path: 'diagrams/flow.drawio' })
  // 中文路径要 decode
  const b = addr.parseDrawioAddress('dsh-resource://file/session/s1/' + encodeURIComponent('diagrams') + '/' + encodeURIComponent('示例-审批流程.drawio'), '')
  assert.equal(b.path, 'diagrams/示例-审批流程.drawio')
  assert.equal(b.sessionId, 's1')
  // 非 drawio 不认
  assert.equal(addr.parseDrawioAddress('dsh-resource://file/session/s1/a.md', 's1'), null)
  assert.equal(addr.parseDrawioAddress('dsh-resource://file/session/s1', 's1'), null)
  // absolute 范围：Windows 路径 + fallbackSession
  const c = addr.parseDrawioAddress('dsh-resource://file/absolute/C:/work/demo.drawio', 's9')
  assert.deepEqual(c, { scope: 'absolute', sessionId: 's9', path: 'C:/work/demo.drawio' })
  // UNC/POSIX 保留前导斜线
  const d = addr.parseDrawioAddress('dsh-resource://file/absolute//home/me/x.drawio', '')
  assert.equal(d.path, '/home/me/x.drawio')

  // relativeToWorkspace
  assert.equal(addr.relativeToWorkspace('C:/work/diagrams/a.drawio', 'C:\\work'), 'diagrams/a.drawio')
  assert.equal(addr.relativeToWorkspace('C:/work/diagrams/a.drawio', 'c:/WORK'), 'diagrams/a.drawio', 'Windows 路径大小写不敏感')
  assert.equal(addr.relativeToWorkspace('C:/other/a.drawio', 'C:/work'), null, '工作区外返回 null')
  assert.equal(addr.relativeToWorkspace('/home/u/a.drawio', '/home/u'), 'a.drawio')

  // 文件名（tab 标题）
  assert.equal(addr.fileNameOfAddress('dsh-resource://file/session/s1/diagrams/' + encodeURIComponent('示例-审批流程.drawio')), '示例-审批流程.drawio')
  assert.equal(addr.fileNameOfAddress(''), 'Draw.io')

  // sessionResourceAddress（节点点击生成）
  assert.equal(addr.sessionResourceAddress('s1', 'diagrams/示例-审批流程.drawio'), 'dsh-resource://file/session/s1/diagrams/' + encodeURIComponent('示例-审批流程.drawio'))

  // 接线：index.js 双通道；有 betterSidebar 用 registerFileViewer，否则注册原生 sidebarRightTabs
  const idx = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8')
  assert.ok(idx.includes('registerNativeDrawioTab'), 'index.js 引入原生降级通道')
  assert.ok(idx.includes('ctx.inject(') && idx.includes("['betterSidebar']"), '通过 ctx.inject 等待 betterSidebar 服务（晚装/卸载自动切换）')
  assert.ok(idx.includes('registerFileViewer(createDiagramViewerDescriptor'), 'better-sidebar 通道：注册 .drawio 文件查看器')
  const native = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'DrawioNativeTab.jsx'), 'utf8')
  assert.ok(native.includes('ctx.sidebarRightTabs.register('), '原生通道：注册 sidebarRightTabs 的 drawio tab 类型')
  assert.ok(native.includes('sidebar.right.pane.tab') && native.includes('sidebar.right.pane.tab.title'), '原生通道：注册 tab body + title 两个 slot')
  assert.ok(native.includes('dsh-resource://file/**/*.drawio'), '原生通道：整地址 glob 优先于 better-sidebar 的宽 glob')
  assert.ok(native.includes('DiagramViewer'), '原生通道复用同一个离线画布组件')
  const view = fs.readFileSync(path.join(root, 'src', 'client', 'components', 'MindMapView.jsx'), 'utf8')
  assert.ok(view.includes('bs.openFile'), 'better-sidebar 在：节点点击用 betterSidebar.openFile')
  assert.ok(view.includes('sidebarRight.openResource'), 'better-sidebar 不在：节点点击降级为原生 openResource')

  // 行为：registerNativeDrawioTab 注册内容 & disposer 全部调用
  let disposed = 0
  const registered = { tabs: [], slots: [] }
  const fakeCtx = {
    sidebarRightTabs: { register: (def) => { registered.tabs.push(def); return () => { disposed++ } } },
    slots: { inject: (name, cb) => { const d = cb(); registered.slots.push({ name, d }); return () => { disposed++ } }, register: (meta, comp) => { return () => { disposed++ } } },
  }
  // 通过 VM 加载 DrawioNativeTab（避免直接 import JSX）
  const src = native
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]\s*;?$/gm, (m, names, spec) => `const {${names}} = __imports[${JSON.stringify(spec)}]`)
    .replace(/^export\s+const\s+(\w+)\s*=\s*(.+)$/gm, 'const $1 = $2')
    .replace(/^export\s+function\s+(\w+)/gm, 'function $1')
    .replace(/^export\s+\{([^}]+)\}\s*;?$/gm, (m, names) => names.split(',').map((s) => s.trim()).filter(Boolean).map((n) => `exports.${n} = ${n};`).join(' '))
  const vm = require('node:vm')
  const mod = { exports: {} }
  const sandbox = {
    exports: mod.exports, module: mod, console,
    __imports: {
      './DrawioFileViewer.jsx': { DiagramViewer: 'DiagramViewer', RUNTIME_URL: 'runtime' },
      '../lib/drawioAddress.js': addr,
    },
  }
  vm.createContext(sandbox)
  vm.runInContext(src, sandbox)
  for (const k of ['registerNativeDrawioTab', 'nativeTabDefinition', 'NativeDrawioTabBody', 'NativeDrawioTabTitle', 'NATIVE_TAB_ID', 'NATIVE_TAB_KIND']) {
    assert.ok(k in sandbox.exports, 'DrawioNativeTab 导出 ' + k)
  }
  const nativeExports = sandbox.exports
  // eslint-disable-next-line no-void
  void 0
  const disposeNative = nativeExports.registerNativeDrawioTab(fakeCtx, {})
  assert.equal(registered.tabs.length, 1, '注册 1 个 sidebarRightTabs 类型')
  const def = registered.tabs[0]
  assert.equal(def.kind, 'drawio')
  assert.equal(def.priority, 'extension')
  assert.deepEqual(def.patterns, ['dsh-resource://file/**/*.drawio', '*.drawio'])
  assert.equal(def.title('dsh-resource://file/session/s1/' + encodeURIComponent('a.drawio')), 'a.drawio')
  assert.equal(registered.slots.length, 2, '注册 2 个 slot')

  // NativeDrawioTabBody：无地址时提示，不崩
  function fakeReact() {}
  fakeReact.createElement = (type, props, ...children) => ({ type, props: props || {}, children })
  fakeReact.useMemo = (fn) => fn()
  fakeReact.useRef = (v) => ({ current: v })
  fakeReact.useState = (v) => [v, () => {}]
  fakeReact.useEffect = () => {}
  fakeReact.useCallback = (fn) => fn
  const bad = nativeExports.NativeDrawioTabBody({ React: fakeReact, sessionId: 's1', useTabInfo: () => ({ tab: { navigation: { address: 'dsh-resource://file/session/s1/a.md' } } }) })
  assert.ok(String(bad.type) === 'div', '非 drawio 地址给出提示面板')

  disposeNative()
  assert.ok(disposed >= 2, 'disposer 释放注册')
  console.log('drawio-native.test.cjs OK')
})().catch((e) => { console.error(e); process.exit(1) })
