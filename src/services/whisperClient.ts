/** Main-thread client for the Whisper worker. */

export interface WhisperChunk {
  text: string
  timestamp: [number, number]
}

export interface WhisperResult {
  text: string
  chunks: WhisperChunk[]
}

export type WhisperStatus = 'idle' | 'loading' | 'ready' | 'error'

type Pending = {
  resolve: (result: WhisperResult) => void
  reject: (error: Error) => void
}

export class WhisperClient {
  private worker: Worker | null = null
  private pending = new Map<string, Pending>()
  private loadPromise: Promise<void> | null = null
  private status: WhisperStatus = 'idle'
  private progress = 0
  private device: 'webgpu' | 'wasm' | null = null
  private error: string | null = null
  private listeners = new Set<() => void>()

  getStatus(): WhisperStatus {
    return this.status
  }

  getProgress(): number {
    return this.progress
  }

  getDevice(): 'webgpu' | 'wasm' | null {
    return this.device
  }

  getError(): string | null {
    return this.error
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  load(): Promise<void> {
    if (this.status === 'ready') return Promise.resolve()
    if (this.loadPromise) return this.loadPromise

    this.ensureWorker()
    this.status = 'loading'
    this.error = null
    this.emit()

    this.loadPromise = new Promise<void>((resolve, reject) => {
      const worker = this.worker
      if (!worker) {
        reject(new Error('Could not start the speech worker'))
        return
      }

      const onMessage = (event: MessageEvent) => {
        const data = event.data as { type: string; progress?: number; device?: 'webgpu' | 'wasm'; message?: string }
        if (data.type === 'progress' && typeof data.progress === 'number') {
          this.progress = data.progress
          this.emit()
        } else if (data.type === 'ready') {
          worker.removeEventListener('message', onMessage)
          this.status = 'ready'
          this.progress = 100
          this.device = data.device ?? null
          this.emit()
          resolve()
        } else if (data.type === 'error') {
          worker.removeEventListener('message', onMessage)
          this.status = 'error'
          this.error = data.message ?? 'Failed to load the speech model'
          this.loadPromise = null
          this.emit()
          reject(new Error(this.error))
        }
      }

      worker.addEventListener('message', onMessage)
      worker.postMessage({ type: 'load' })
    })

    return this.loadPromise
  }

  async transcribe(audio: Float32Array): Promise<WhisperResult> {
    await this.load()
    const worker = this.worker
    if (!worker) throw new Error('Speech worker is not available')

    const id = crypto.randomUUID()
    const copy = audio.slice()
    return new Promise<WhisperResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      worker.postMessage({ type: 'transcribe', id, audio: copy }, [copy.buffer])
    })
  }

  dispose(): void {
    for (const pending of this.pending.values()) {
      pending.reject(new Error('Transcription cancelled'))
    }
    this.pending.clear()
    this.worker?.terminate()
    this.worker = null
    this.loadPromise = null
    this.status = 'idle'
    this.progress = 0
    this.device = null
  }

  private ensureWorker(): void {
    if (this.worker) return
    this.worker = new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        type: string
        id?: string
        text?: string
        chunks?: WhisperChunk[]
        message?: string
      }
      if (data.type === 'result' && data.id) {
        const pending = this.pending.get(data.id)
        this.pending.delete(data.id)
        pending?.resolve({ text: data.text ?? '', chunks: data.chunks ?? [] })
      } else if (data.type === 'result-error' && data.id) {
        const pending = this.pending.get(data.id)
        this.pending.delete(data.id)
        pending?.reject(new Error(data.message ?? 'Transcription failed'))
      }
    }
    this.worker.onerror = () => {
      this.status = 'error'
      this.error = 'The speech worker crashed'
      this.emit()
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}

let shared: WhisperClient | null = null

export function getWhisperClient(): WhisperClient {
  if (!shared) shared = new WhisperClient()
  return shared
}
