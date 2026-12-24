/**
 * dsh-ym-mindmap — 会话状态判定（4 态 + 已归档）。
 *
 * 数据源：/workspace 的 sessions（{sessionId,title,running,blank,...}）
 * + 可选 lastAgentError / pending（awaiting 交互）。
 */
export const STATE_META = {
  running: { key: 'running', label: '运行中', dot: 'green', mark: '🟢' },
  pending: { key: 'pending', label: '等你确认', dot: 'yellow', mark: '🟡' },
  idle: { key: 'idle', label: '空闲', dot: 'gray', mark: '⚪' },
  error: { key: 'error', label: '出错', dot: 'red', mark: '🔴' },
  archived: { key: 'archived', label: '已归档', dot: 'faded', mark: '◻︎' },
}

/** 会话快照 → 状态名。 */
export function stateOf(snap = {}) {
  if (!snap) return 'archived'
  if (snap.inWorkspace === false) return 'archived'
  if (snap.lastAgentError) return 'error'
  if (snap.running === true) return 'running'
  if ((snap.pending ?? snap.pendingInteractions ?? 0) > 0) return 'pending'
  return 'idle'
}

export function stateLabel(state) {
  return (STATE_META[state] ?? STATE_META.idle).label
}

/** 状态 → nodeClassOf 用的短点（g/y/i/r）。 */
export function stateDot(state) {
  return { running: 'g', pending: 'y', idle: 'i', error: 'r', archived: 'a' }[state] ?? 'i'
}
