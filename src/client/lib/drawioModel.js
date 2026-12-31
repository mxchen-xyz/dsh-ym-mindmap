/**
 * dsh-ym-mindmap — 内置 drawio 解析/序列化（纯函数，不依赖任何第三方插件）。
 *
 * 只处理 drawio 的标准 mxGraphModel：
 *   <mxfile><diagram name="…"><mxGraphModel pageWidth="…"><root>
 *     <mxCell id vertex="1" value style parent><mxGeometry x y width height/></mxCell>
 *     <mxCell id edge="1" source target value style parent><mxGeometry relative="1"><Array as="points"><mxPoint x y/></Array></mxGeometry></mxCell>
 *   </root></mxGraphModel></diagram></mxfile>
 *
 * 目标：把「一张 .drawio」读成 { page, nodes, edges } 好让画布自己渲染；把画布改过的节点坐标写回原 XML
 * 的 mxGeometry（其余标签/样式/未知单元尽量原样保留）。
 */

export const DRAWIO_NS = /\.drawio$/i

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" }
/** 解 XML 实体（含十进制/十六进制数字实体）。 */
export function decodeEnt(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    const k = e.toLowerCase()
    if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16) || 63)
    if (k.startsWith('#')) return String.fromCodePoint(parseInt(k.slice(1), 10) || 63)
    return ENT[k] ?? m
  })
}
export function escapeXml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** 一段 HTML（drawio 的 html=1 标签常带 <br><b>…）→ 纯文本，供卡片渲染。 */
export function drawioLabelText(value) {
  return decodeEnt(String(value ?? ''))
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|center)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[ \t]+\n/g, '\n').trim()
}

/** style 串 "rounded=1;arcSize=20;fillColor=#dae8fc;" → { rounded:'1', … } */
export function parseStyle(style) {
  const out = {}
  for (const part of String(style ?? '').split(';')) {
    const p = part.trim()
    if (!p) continue
    const i = p.indexOf('=')
    if (i < 0) out[p] = '1'
    else out[p.slice(0, i).trim()] = p.slice(i + 1).trim()
  }
  return out
}

function attr(tag, name) {
  const m = new RegExp('\\b' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(tag)
  return m ? decodeEnt(m[1] ?? m[2] ?? '') : undefined
}

/** 从 drawio 文本解析出页面（支持 .drawio / 裸 mxGraphModel / <diagram> 包裹）。 */
export function parseDrawio(text) {
  const src = String(text ?? '')
  const pages = []
  // 每一页：<diagram ...>…</diagram>；没有则整个文本当作一页
  let parts = []
  const dre = /<diagram\b([^>]*)>([\s\S]*?)<\/diagram>/gi
  let m
  while ((m = dre.exec(src))) {
    const inner = m[2]
    // 某些 draw.io 版本把 mxGraphModel deflate+base64 藏在文本里（纯 base64 无 '<'）→ 不解析，标记为 compressed
    if (/</.test(inner)) parts.push({ name: attr('<x ' + m[1] + '>', 'name') || 'Page-1', body: inner })
    else parts.push({ name: attr('<x ' + m[1] + '>', 'name') || 'Page-1', body: inner, compressed: true })
  }
  if (!parts.length) parts = [{ name: 'Page-1', body: src }]

  for (const part of parts) {
    const page = { name: part.name, compressed: !!part.compressed, pageWidth: 0, pageHeight: 0, nodes: [], edges: [] }
    const gm = /<mxGraphModel\b([^>]*)>/.exec(part.body)
    if (gm) {
      page.pageWidth = Number(attr(gm[0], 'pageWidth')) || 0
      page.pageHeight = Number(attr(gm[0], 'pageHeight')) || 0
    }
    // 只扫 mxCell 的开标签（非自闭），再配 <mxGeometry>
    const cre = /<mxCell\b([^>]*?)(\/>|>[\s\S]*?<\/mxCell>)/gi
    let c
    while ((c = cre.exec(part.body))) {
      const head = c[1]
      const body = c[2]
      const id = attr(head, 'id')
      if (id === undefined) continue
      const value = attr(head, 'value') ?? ''
      const style = attr(head, 'style') ?? ''
      const vertex = attr(head, 'vertex') === '1'
      const edge = attr(head, 'edge') === '1'
      const parent = attr(head, 'parent') ?? ''
      if (vertex) {
        const g = /<mxGeometry\b[^>]*?\/?>/i.exec(body)
        const geo = g ? g[0] : ''
        const n = {
          id, value, style, parent,
          x: Number(attr(geo, 'x')) || 0, y: Number(attr(geo, 'y')) || 0,
          w: Number(attr(geo, 'width')) || 0, h: Number(attr(geo, 'height')) || 0,
          geoTag: geo,
        }
        page.nodes.push(n)
      } else if (edge) {
        const source = attr(head, 'source') || ''
        const target = attr(head, 'target') || ''
        const g = /<mxGeometry\b[\s\S]*?<\/mxGeometry>|<mxGeometry\b[^>]*\/>/i.exec(body)
        const pts = []
        if (g) {
          const pre = /<Array\b[^>]*as="points"[\s\S]*?<\/Array>/i.exec(g[0])
          if (pre) {
            const pr = /<mxPoint\b[^>]*\/>/gi
            let p
            while ((p = pr.exec(pre[0]))) pts.push({ x: Number(attr(p[0], 'x')) || 0, y: Number(attr(p[0], 'y')) || 0 })
          }
        }
        page.edges.push({ id, value, style, parent, source, target, points: pts })
      }
    }
    pages.push(page)
  }
  return pages
}

/** 画布改过：把每个节点 {id,x,y,w,h} 的新几何写回原文的 mxGeometry（只动匹配 <mxCell id="…"> 里那一处）。 */
export function writeDrawioGeometry(text, updates) {
  let out = String(text ?? '')
  for (const u of updates ?? []) {
    if (!u || !u.id) continue
    // 定位 <mxCell id="X" ...> … </mxCell> 或自闭合
    const re = new RegExp('(<mxCell\\b[^>]*\\bid\\s*=\\s*(?:"' + escRe(u.id) + '"|\'' + escRe(u.id) + '\')[^>]*?(?:/>|>[\\s\\S]*?</mxCell>))')
    out = out.replace(re, (cell) => {
      if (!/<mxGeometry\b/i.test(cell)) return cell
      return cell.replace(/<mxGeometry\b[^>]*?(?:\/>|>)/i, (g) => {
        let tag = g.endsWith('/>') ? g.slice(0, -2) + '/>' : g
        if (u.x !== undefined) tag = setAttr(tag, 'x', String(u.x))
        if (u.y !== undefined) tag = setAttr(tag, 'y', String(u.y))
        if (u.w !== undefined) tag = setAttr(tag, 'width', String(u.w))
        if (u.h !== undefined) tag = setAttr(tag, 'height', String(u.h))
        return tag
      })
    })
  }
  return out
}
function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
function setAttr(tag, name, val) {
  const re = new RegExp('\\b' + name + '\\s*=\\s*"[^"]*"')
  if (re.test(tag)) return tag.replace(re, name + '="' + escapeXml(val) + '"')
  return tag.replace(/\/>$/, ' ' + name + '="' + escapeXml(val) + '"/>').replace(/(<mxGeometry\b[^>]*?)(>)$/, '$1 ' + name + '="' + escapeXml(val) + '">')
}

/** 新建一张最小空白图。 */
export function blankDrawioXml(name = 'diagram') {
  return '<mxfile host="dsh-ym-mindmap"><diagram id="page-1" name="' + escapeXml(name) + '"><mxGraphModel dx="860" dy="560" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>\n'
}

/** 给画布渲染用的根：只保留能画的主页节点/边（排除 root 的两个系统 cell）。 */
export function drawioPageSummary(page) {
  const nodes = (page?.nodes ?? []).filter((n) => n.id !== '0' && n.id !== '1')
  const edges = (page?.edges ?? []).filter((e) => e.id !== '0' && e.id !== '1')
  return { name: page?.name || 'Page-1', pageWidth: page?.pageWidth || 0, pageHeight: page?.pageHeight || 0, nodes, edges, compressed: !!page?.compressed }
}
