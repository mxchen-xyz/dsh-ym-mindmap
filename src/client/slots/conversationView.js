/**
 * dsh-ym-mindmap — 主入口（conversation.view slot）。
 *
 *   ctx.slots.inject('conversation.view', () =>
 *     ctx.slots.register({ name:'conversation.view', id:'mindmap', order:5, label: ()=>t('view.tab') }, MindMapView))
 *
 * id 'mindmap' / order 5 → 排在 chat(0) 之后、workflow-lite(20) 之前 → 「对话」右边第一个。
 */
import { VIEW_SLOT } from '../../shared/constants.js'

export const slotId = VIEW_SLOT.id
export const slotOrder = VIEW_SLOT.order
export const slotName = VIEW_SLOT.name

/** 注册参数（label 是函数 → 跟着 locale 切）。 */
export function registration(t) {
  return {
    name: VIEW_SLOT.name,
    id: VIEW_SLOT.id,
    order: VIEW_SLOT.order,
    label: () => (typeof t === 'function' ? t('view.tab') : '思维导图'),
  }
}

export function registerConversationView(ctx, t, MindMapView) {
  return ctx.slots.inject(VIEW_SLOT.name, () => ctx.slots.register(registration(t), MindMapView))
}

export default registerConversationView
