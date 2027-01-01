import { describe, expect, it } from 'vitest'
import { WhisperClient, type WhisperWorkerLike } from './whisperClient'

class FakeWorker implements WhisperWorkerLike {
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  posted: unknown[] = []
  terminated = false
  private listeners = new Set<(event: MessageEvent) => void>()

  postMessage(message: unknown): void {
    this.posted.push(message)
  }

  terminate(): void {
    this.terminated = true
  }

  addEventListener(_type: 'message', listener: (event: MessageEvent) => void): void {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'message', listener: (event: MessageEvent) => void): void {
    this.listeners.delete(listener)
  }

  emit(data: unknown): void {
    const event = { data } as MessageEvent
    for (const listener of this.listeners) listener(event)
    this.onmessage?.(event)
  }

  crash(): void {
    this.onerror?.({} as ErrorEvent)
  }
}

describe('WhisperClient', () => {
  it('rejects load and lets a retry start a new worker after a crash', async () => {
    const workers: FakeWorker[] = []
    const client = new WhisperClient(() => {
      const worker = new FakeWorker()
      workers.push(worker)
      return worker
    })

    const first = client.load()
    expect(workers).toHaveLength(1)
    workers[0].crash()
    await expect(first).rejects.toThrow(/crashed/)
    expect(client.getStatus()).toBe('error')
    expect(workers[0].terminated).toBe(true)

    const retry = client.load()
    expect(workers).toHaveLength(2)
    expect(workers[1].posted).toEqual([{ type: 'load' }])
    workers[1].crash()
    await expect(retry).rejects.toThrow(/crashed/)
  })

  it('rejects a pending transcription when the worker crashes', async () => {
    const worker = new FakeWorker()
    const client = new WhisperClient(() => worker)
    const loading = client.load()
    worker.emit({ type: 'ready', device: 'wasm' })
    await loading

    const pending = client.transcribe(new Float32Array(16))
    await Promise.resolve()
    worker.crash()
    await expect(pending).rejects.toThrow(/crashed|not available/)
  })
})
