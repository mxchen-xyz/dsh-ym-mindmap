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

const CSV_PY = `
import sys, json, csv
rows = []
with open(sys.argv[1], newline='', encoding='utf-8-sig', errors='replace') as f:
    for i, row in enumerate(csv.reader(f)):
        if i >= 120: break
        rows.append(row[:30])
print(json.dumps({'ok': True, 'sheets': [{'name': 'CSV', 'rows': rows}]}, ensure_ascii=False))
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
  // Windows 上 Python 的 stdout 默认是 GBK（locale）→ JSON 的中文变乱码；强制 UTF-8
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
  const r = spawnSync(pythonCommand(), ['-c', script, file], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 30000, env })
  if (r.status !== 0) throw new Error(String(r.stderr || r.error || 'python failed').slice(0, 300))
  const out = String(r.stdout || '').trim()
  return JSON.parse(out)
}

export function excelPreview(absPath) {
  // .csv 不能用 openpyxl 读（会抛「File is not a zip file」）→ 走 csv 模块
  if (/\.csv$/i.test(String(absPath))) return runPy(CSV_PY, absPath)
  return runPy(EXCEL_PY, absPath)
}
export function wordPreview(absPath) { return runPy(WORD_PY, absPath) }

// ── 新建空白 Word / Excel（python-docx / openpyxl 生成最小可用文件）──────────
const NEW_BLANK_WORD_PY = `
import sys
import docx
d = docx.Document()
d.add_paragraph('新建文档')
d.save(sys.argv[1])
print('ok')
`
const NEW_BLANK_XLSX_PY = `
import sys
import openpyxl
wb = openpyxl.Workbook()
ws = wb.active
ws.title = 'Sheet1'
ws['A1'] = '新建表格'
wb.save(sys.argv[1])
print('ok')
`

/** 本机 Python 是否可用（有 openpyxl + docx）。不可用返回 false。 */
export function pythonAvailable() {
  const c = pythonCommand()
  try {
    const r = spawnSync(c, ['-c', 'import openpyxl, docx'], { timeout: 10000 })
    return r.status === 0
  } catch { return false }
}

/**
 * 按扩展名生成最小空白 Office 文件：.docx → python-docx（一个段落「新建文档」）；
 * .xlsx → openpyxl（1 个 Sheet「Sheet1」带占位文字）。失败抛错（含「本机 Python 不可用」）。
 */
export function newBlankOffice(absPath, ext) {
  const e = String(ext || '').toLowerCase()
  const script = e === '.docx' ? NEW_BLANK_WORD_PY : e === '.xlsx' ? NEW_BLANK_XLSX_PY : null
  if (!script) throw new Error('不支持的 Office 后缀：' + ext)
  if (!pythonAvailable()) throw new Error('本机 Python 不可用，暂时建不了 Word/Excel')
  const r = spawnSync(pythonCommand(), ['-c', script, absPath], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 30000 })
  if (r.status !== 0) throw new Error('本机 Python 不可用，暂时建不了 Word/Excel：' + String(r.stderr || r.error || '').slice(0, 200))
}
