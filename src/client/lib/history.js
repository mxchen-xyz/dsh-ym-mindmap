/**
 * dsh-ym-mindmap — 画布编辑的撤销 / 重做快照栈（纯函数式小对象，可单测）。
 *
 * createHistory(initial, max=50) → { current, canUndo, canRedo, push(next), undo(), redo(), size() }
 * 快照 = 整棵树（不可变树由 treeOps 产出，直接存引用即可）。
 */
export function createHistory(initial, max = 50) {
  let stack = [initial]
  let index = 0
  return {
    get current() { return stack[index] },
    get canUndo() { return index > 0 },
    get canRedo() { return index < stack.length - 1 },
    /** 推进一步（新快照）；会把 redo 栈截断。超过 max 丢最老的一步。 */
    push(next) {
      if (next === stack[index]) return
      stack = stack.slice(0, index + 1)
      stack.push(next)
      if (stack.length > max) stack.shift()
      index = stack.length - 1
    },
    undo() { if (index > 0) index -= 1; return stack[index] },
    redo() { if (index < stack.length - 1) index += 1; return stack[index] },
    size() { return stack.length },
  }
}
