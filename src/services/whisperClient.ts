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

export interface WhisperWorkerLike {
  postMessage: (message: unknown, transfer?: Transferable[]) => void
  terminate: () => void
  addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void
  removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void
  onmessage: ((event: MessageEvent) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
}

type Pending = {
  resolve: (result: WhisperResult) => void
  reject: (error: Error) => void
}

type ProgressEvent = {
  type: string
  progress?: number
  loaded?: number
  total?: number
  file?: string
  device?: 'webgpu' | 'wasm'
  message?: string
}

const STOP_WAIT_MS = 180_000

export class WhisperClient {
  private worker: WhisperWorkerLike | null = null
  private pending = new Map<string, Pending>()
  private loadPromise: Promise<void> | null = null
  private loadReject: ((error: Error) => void) | null = null
  private status: WhisperStatus = 'idle'
  private progress = 0
  private progressFile: string | null = null
  private fileBytes = new Map<string, { loaded: number; total: number }>()
  private device: 'webgpu' | 'wasm' | null = null
  private error: string | null = null
  private listeners = new Set<() => void>()
  private readonly createWorker: () => WhisperWorkerLike

  constructor(createWorker: () => WhisperWorkerLike = defaultWorker) {
    this.createWorker = createWorker
  }

  getStatus(): WhisperStatus {
    return this.status
  }

  getProgress(): number {
    return this.progress
  }

  getProgressFile(): string | null {
    return this.progressFile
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
    this.fileBytes.clear()
    this.emit()

    this.loadPromise = new Promise<void>((resolve, reject) => {
      const worker = this.worker
      if (!worker) {
        reject(new Error('Could not start the speech worker'))
        return
      }
      this.loadReject = reject

      const onMessage = (event: MessageEvent) => {
        const data = event.data as ProgressEvent
        if (data.type === 'progress') {
          this.noteProgress(data)
        } else if (data.type === 'ready') {
          worker.removeEventListener('message', onMessage)
          this.loadReject = null
          this.status = 'ready'
          this.progress = 100
          this.progressFile = null
          this.device = data.device ?? null
          this.emit()
          resolve()
        } else if (data.type === 'error') {
          worker.removeEventListener('message', onMessage)
          this.fail(data.message ?? 'Failed to load the speech model')
        }
      }

      worker.addEventListener('message', onMessage)
      worker.postMessage({ type: 'load' })
    })

    return this.loadPromise
  }

  async transcribe(audio: Float32Array): Promise<WhisperResult> {
    await this.load()
    if (this.status === 'error') throw new Error(this.error ?? 'The speech worker crashed')
    const worker = this.worker
    if (!worker) throw new Error(this.error ?? 'Speech worker is not available')

    const id = crypto.randomUUID()
    const copy = audio.slice()
    return new Promise<WhisperResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      worker.postMessage({ type: 'transcribe', id, audio: copy }, [copy.buffer])
    })
  }

  dispose(): void {
    this.fail('Transcription cancelled', false)
    this.worker?.terminate()
    this.worker = null
    this.status = 'idle'
    this.progress = 0
    this.progressFile = null
    this.device = null
    this.error = null
    this.emit()
  }

  private noteProgress(data: ProgressEvent): void {
    if (data.file && typeof data.loaded === 'number' && typeof data.total === 'number' && data.total > 0) {
      this.fileBytes.set(data.file, { loaded: data.loaded, total: data.total })
      let loaded = 0
      let total = 0
      for (const file of this.fileBytes.values()) {
        loaded += file.loaded
        total += file.total
      }
      this.progress = total > 0 ? Math.max(0, Math.min(100, (loaded / total) * 100)) : this.progress
    } else if (typeof data.progress === 'number' && this.fileBytes.size === 0) {
      // Fall back to the current file only until byte totals arrive.
      this.progress = Math.max(this.progress, Math.max(0, Math.min(100, data.progress)))
    }
    if (data.file) this.progressFile = data.file
    this.emit()
  }

  private fail(message: string, markError = true): void {
    const error = new Error(message)
    this.loadReject?.(error)
    this.loadReject = null
    this.loadPromise = null
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
    if (markError) {
      this.status = 'error'
      this.error = message
    }
    this.worker?.terminate()
    this.worker = null
    this.emit()
  }

  private ensureWorker(): void {
    if (this.worker) return
    this.worker = this.createWorker()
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
      this.fail('The speech worker crashed')
    }
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}

function defaultWorker(): WhisperWorkerLike {
  const worker = new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), { type: 'module' })
  return {
    postMessage: (message, transfer) => worker.postMessage(message, transfer ?? []),
    terminate: () => worker.terminate(),
    addEventListener: (type, listener) => worker.addEventListener(type, listener),
    removeEventListener: (type, listener) => worker.removeEventListener(type, listener),
    get onmessage() { return worker.onmessage },
    set onmessage(handler) { worker.onmessage = handler },
    get onerror() { return worker.onerror },
    set onerror(handler) { worker.onerror = handler },
  }
}

let shared: WhisperClient | null = null

export function getWhisperClient(): WhisperClient {
  if (!shared) shared = new WhisperClient()
  return shared
}

export function disposeWhisperClient(): void {
  shared?.dispose()
}

export function waitForQueue(queue: Promise<void>, timeoutMs = STOP_WAIT_MS): Promise<void> {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, timeoutMs)
    void queue.finally(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}
