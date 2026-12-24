/**
 * dsh-ym-mindmap — Office 文件预览（Excel / Word）：调本机 Python 的 openpyxl / python-docx 转成 JSON。
 * 找不到 Python 或解析失败返回 { ok:false, error }，由路由返回给前端提示。
 */
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const EXCEL_PY = `
import sys, json
import openpyxl
wb = openpyxl.load_workbook(sys.argv[1], data_only=True, read_only=True)
sheets = []
for ws in wb.worksheets[:4]:
    rows = []
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i >= 120: break
        rows.append(['' if c is None else str(c) for c in row[:30]])
    sheets.append({'name': ws.title, 'rows': rows})
print(json.dumps({'ok': True, 'sheets': sheets}, ensure_ascii=False))
`

const WORD_PY = `
import sys, json
import docx
d = docx.Document(sys.argv[1])
blocks = []
for p in d.paragraphs[:400]:
    t = p.text.strip()
    if not t: continue
    try: st = (p.style.name or '') if p.style else ''
    except Exception: st = ''
    blocks.append({'type': 'p', 'text': t, 'style': st})
for tb in d.tables[:20]:
    blocks.append({'type': 'table', 'rows': [[c.text for c in r.cells][:30] for r in tb.rows[:120]]})
print(json.dumps({'ok': True, 'blocks': blocks}, ensure_ascii=False))
`

let cachedPython
function pythonCommand() {
  if (cachedPython) return cachedPython
  const home = process.env.USERPROFILE || process.env.HOME || ''
  const candidates = [process.env.DSH_PYTHON, 'python', 'python3', home ? join(home, '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe') : ''].filter(Boolean)
  for (const c of candidates) {
    try {
      const r = spawnSync(c, ['-c', 'import openpyxl, docx'], { timeout: 10000 })
      if (r.status === 0) { cachedPython = c; return c }
    } catch { /* next */ }
  }
  cachedPython = 'python'
  return cachedPython
}

function runPy(script, file) {
  const r = spawnSync(pythonCommand(), ['-c', script, file], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 30000 })
  if (r.status !== 0) throw new Error(String(r.stderr || r.error || 'python failed').slice(0, 300))
  const out = String(r.stdout || '').trim()
  return JSON.parse(out)
}

export function excelPreview(absPath) { return runPy(EXCEL_PY, absPath) }
export function wordPreview(absPath) { return runPy(WORD_PY, absPath) }
