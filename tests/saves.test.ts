import { expect, it, vi } from 'vitest'
import { createSaveQueue } from '../src/lib/saves'
import type { Change } from '../src/lib/model'

const first: Change = { type: 'skill-level', skillId: 'cooking', level: 5 }
const second: Change = { type: 'skill-level', skillId: 'cooking', level: 10 }
const last: Change = { ...first, level: 5 }

it('preserves write order across rapid increases and decreases', async () => {
  const report = vi.fn()
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  const save = vi.fn().mockImplementationOnce(() => gate).mockResolvedValue(undefined)
  const queue = createSaveQueue(save, report)
  queue.enqueue(first)
  queue.enqueue(second)
  queue.enqueue(last)
  expect(save).toHaveBeenCalledExactlyOnceWith(first)
  expect(report).toHaveBeenLastCalledWith({ state: 'saving' })
  release()
  await vi.waitFor(() => expect(report).toHaveBeenLastCalledWith({ state: 'saved' }))
  expect(save.mock.calls).toEqual([[first], [second], [last]])
})

it('retries the failed change and retains later changes without repeating committed writes', async () => {
  const error = new Error('write interrupted')
  const save = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(error).mockResolvedValue(undefined)
  const report = vi.fn()
  const queue = createSaveQueue(save, report)
  queue.enqueue(first)
  queue.enqueue(second)
  await vi.waitFor(() => expect(report).toHaveBeenLastCalledWith({ state: 'error', error }))
  queue.enqueue(last)
  expect(save.mock.calls).toEqual([[first], [second]])
  queue.retry()
  await vi.waitFor(() => expect(report).toHaveBeenLastCalledWith({ state: 'saved' }))
  expect(save.mock.calls).toEqual([[first], [second], [second], [last]])
})
