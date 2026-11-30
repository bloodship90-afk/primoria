import type { Change } from './model'

export type SaveStatus =
  | { state: 'idle' | 'saving' | 'saved' }
  | { state: 'error'; error: unknown }

export function createSaveQueue(
  save: (change: Change) => Promise<void>,
  report: (status: SaveStatus) => void,
) {
  const pending: Change[] = []
  let running = false
  let blocked = false
  let disposed = false

  async function flush() {
    if (running || blocked || disposed || pending.length === 0) return
    running = true
    report({ state: 'saving' })
    try {
      while (pending.length && !disposed) {
        await save(pending[0])
        pending.shift()
      }
      if (!disposed) report({ state: 'saved' })
    } catch (error) {
      blocked = true
      if (!disposed) report({ state: 'error', error })
    } finally {
      running = false
    }
  }

  return {
    enqueue(change: Change) {
      if (disposed) return
      pending.push(change)
      void flush()
    },
    retry() {
      blocked = false
      void flush()
    },
    dispose() { disposed = true },
  }
}
