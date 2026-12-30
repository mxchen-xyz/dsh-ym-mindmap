/**
 * dsh-ym-mindmap — build.mjs
 *
 * 产出 lib/client.js：`window.__ModuleLoader__.load({ id, factory })` 形态的客户端 bundle。
 * 做法：把 src/client/** + src/shared/** + locale 的模块放进一张小模块表（CJS 风格），
 * 并把 mind-elixir dist（ESM）改写成 CJS 内联进来（DSH client bundle 不能运行期 import npm）。
 *
 * 用法：node build.mjs
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const PLUGIN_ID = 'dsh-ym-mindmap-dev'
const outFile = join(root, 'lib', 'client.js')

const meJsPath = join(root, 'node_modules', 'mind-elixir', 'dist', 'MindElixir.js')
const meCssPath = join(root, 'node_modules', 'mind-elixir', 'dist', 'MindElixir.css')
for (const p of [meJsPath, meCssPath]) {
  if (!existsSync(p)) throw new Error(`missing input: ${p} — run npm install mind-elixir first`)
}

// ---- gather client modules -------------------------------------------------
const modules = {}

function esmToCjs(source) {
  let out = source
  // 1) collect exported names from `export const|let|var|function|class|async function X`
  const namedExports = []
  out = out.replace(/^export\s+(?:const|let|var|function|class|async\s+function)\s+(\w+)/gm,
    (m, name) => { namedExports.push(name); return m.replace(/^export\s+/, '') })
  out = out.replace(/^export\s+default\s+([\s\S]*?)\s*;?\s*$/gm, 'module.exports.default = $1;')
  // 2) imports → require
  out = out.replace(/^import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"]\s*;?$/gm,
    (m, name, spec) => `const ${name} = require(${JSON.stringify(spec)})`)
  out = out.replace(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]\s*;?$/gm,
    (m, names, spec) => `const {${names.replace(/\s+as\s+/g, ': ')}} = require(${JSON.stringify(spec)})`)
  out = out.replace(/^import\s+(\w+)\s+from\s+['"]([^'"]+)['"]\s*;?$/gm,
    (m, name, spec) => `const ${name} = require(${JSON.stringify(spec)})`)
  // 3) export { a, b as c } → exports.c = a
  out = out.replace(/^export\s+\{([^}]+)\}\s*;?\s*$/gm, (m, names) =>
    names.split(',').map((s) => s.trim()).filter(Boolean)
      .map((s) => { const [a, b] = s.split(/\s+as\s+/); return b ? `exports.${b} = ${a}` : `exports.${a} = ${a}` }).join('; '))
  // 4) append explicit export assignments for the named declarations
  if (namedExports.length) {
    out += '\n' + namedExports.map((n) => `exports.${n} = ${n};`).join('\n') + '\n'
  }
  return out
}

function collect(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collect(full)
    else if (/\.(js|jsx)$/.test(entry.name)) {
      const id = relative(root, full).split('\\').join('/')
      modules[id] = esmToCjs(readFileSync(full, 'utf8'))
    }
  }
}
collect(join(root, 'src', 'client'))
collect(join(root, 'src', 'shared'))

for (const lang of ['zh', 'en']) {
  const p = join(root, 'locale', `${lang}.json`)
  modules[`locale/${lang}.json`] = `module.exports = ${readFileSync(p, 'utf8')};`
}

// CSS 文本作为模块（client/index.js 注入 <style data-plugin="dsh-ym-mindmap">）
for (const name of readdirSync(join(root, 'src', 'client', 'styles'))) {
  if (name.endsWith('.css')) {
    modules[`src/client/styles/${name}`] = `module.exports = ${JSON.stringify(readFileSync(join(root, 'src', 'client', 'styles', name), 'utf8'))};`
  }
}

// ---- inline mind-elixir (ESM → CJS) ---------------------------------------
const meJs = readFileSync(meJsPath, 'utf8')
const meCss = readFileSync(meCssPath, 'utf8')
const exportRe = /export\s*\{([\s\S]*?)\};/
const exportMatch = meJs.match(exportRe)
if (!exportMatch) throw new Error('MindElixir dist: no export statement found')
const specList = exportMatch[1].split(',').map((s) => s.trim()).filter(Boolean)
  .map((spec) => {
    const m = spec.match(/^(\w+)\s+as\s+(\w+)$/)
    if (!m) throw new Error(`unexpected export spec: ${spec}`)
    return `${JSON.stringify(m[2])}: ${m[1]}`
  }).join(', ')
const meCjs = meJs.replace(exportRe, `module.exports = { ${specList} };`)

// ---- assemble factory body -------------------------------------------------
const defs = Object.entries(modules)
  .map(([id, code]) => `__CODE__[${JSON.stringify(id)}] = function (module, exports, require) {\n${code}\n};`)
  .join('\n')

const factoryBody = `
var __CODE__ = {};
var __MODS = {};
${defs}

// mind-elixir kernel 内联（ESM 已改 CJS）
__CODE__['mind-elixir'] = function (module, exports) {
${meCjs}
};

function __resolve(from, spec) {
  var stack = from.split('/').slice(0, -1);
  spec.split('/').forEach(function (s) { if (s === '.' || s === '') return; if (s === '..') stack.pop(); else stack.push(s); });
  var joined = stack.join('/');
  var candidates = [joined, joined + '.js', joined + '.jsx', joined + '/index.js'];
  for (var c = 0; c < candidates.length; c++) if (__CODE__[candidates[c]]) return candidates[c];
  return joined;
}
function __load(id) {
  if (__MODS[id]) return __MODS[id].exports;
  if (!__CODE__[id]) throw new Error('module not found: ' + id);
  var module = { exports: {} };
  __MODS[id] = module;
  var req = function (spec) {
    if (spec === 'react' || spec === 'react-dom') return require(spec);
    return __load(__resolve(id, spec));
  };
  __CODE__[id](module, module.exports, req);
  return module.exports;
}

window.__DSH_MINDE_MINDELIXIR__ = (function () { var m = __load('mind-elixir'); return m.default || m; })();
(function () { try { Object.assign(window.__DSH_MINDE_MINDELIXIR__, __load('mind-elixir')); } catch (e) {} })();

(function () {
  if (typeof document === 'undefined') return;
  var tagId = ${JSON.stringify(PLUGIN_ID + '/MindElixir.css')};
  if (document.querySelector('style[data-plugin-css="' + tagId + '"]')) return;
  var tag = document.createElement('style');
  tag.dataset.plugin = ${JSON.stringify(PLUGIN_ID)};
  tag.dataset.pluginCss = tagId;
  tag.textContent = ${JSON.stringify(meCss)};
  document.head.appendChild(tag);
})();

module.exports = __load('src/client/index.js');
`

const bundle = `window.__ModuleLoader__.load({
  id: ${JSON.stringify(PLUGIN_ID)},
  factory: function (require) {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
${factoryBody}
    return module.exports;
  }
});
`

mkdirSync(dirname(outFile), { recursive: true })
writeFileSync(outFile, bundle, 'utf8')
console.log(`built ${outFile} (${bundle.length} bytes)`)
