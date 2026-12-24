/** dsh-ym-mindmap — 节点可挂的文件类型（按扩展名）。 */
export const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|svg)$/i
export const EXCEL_EXT = /\.(xlsx|xls|csv)$/i
export const PDF_EXT = /\.pdf$/i
export const WORD_EXT = /\.(docx|doc)$/i

/** @returns {'image'|'excel'|'pdf'|'word'|'md'|''} */
export function fileKindOf(path) {
  const s = String(path ?? '')
  if (/\.(md|markdown)$/i.test(s)) return 'md'
  if (IMAGE_EXT.test(s)) return 'image'
  if (EXCEL_EXT.test(s)) return 'excel'
  if (PDF_EXT.test(s)) return 'pdf'
  if (WORD_EXT.test(s)) return 'word'
  return ''
}

export const FILE_KIND_LABEL = { image: '图片', excel: 'Excel', pdf: 'PDF', word: 'Word', md: 'MD' }
export const FILE_KIND_ICON = { image: '🖼️', excel: '📊', pdf: '📕', word: '📝', md: '📄' }
