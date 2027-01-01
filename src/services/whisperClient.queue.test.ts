import { describe, expect, it, vi } from 'vitest'
import { waitForQueue } from './whisperClient'

describe('waitForQueue', () => {
  it('keeps waiting past 12 seconds until a slow model download finishes', async () => {
    vi.useFakeTimers()
    let finished = false
    const queue = new Promise<void>(resolve => {
      setTimeout(() => {
        finished = true
        resolve()
      }, 12_500)
    })

    const waiting = waitForQueue(queue)
    await vi.advanceTimersByTimeAsync(12_000)
    expect(finished).toBe(false)

    await vi.advanceTimersByTimeAsync(500)
    await waiting
    expect(finished).toBe(true)
    vi.useRealTimers()
  })
})
