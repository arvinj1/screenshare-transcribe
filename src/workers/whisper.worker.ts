/**
 * On-device Whisper transcription. Runs off the UI thread so model download
 * and inference don't freeze slide OCR.
 */

import { pipeline, env, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = true

const MODEL_ID = 'onnx-community/whisper-base.en'

type InMessage =
  | { type: 'load' }
  | { type: 'transcribe'; id: string; audio: Float32Array }

type Device = 'webgpu' | 'wasm'

let transcriber: AutomaticSpeechRecognitionPipeline | null = null
let loading: Promise<void> | null = null
let device: Device = 'wasm'

function post(message: unknown): void {
  ;(self as unknown as { postMessage: (data: unknown) => void }).postMessage(message)
}

async function pickDevice(): Promise<Device> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu
  if (!gpu) return 'wasm'
  try {
    const adapter = await gpu.requestAdapter()
    return adapter ? 'webgpu' : 'wasm'
  } catch {
    return 'wasm'
  }
}

function postProgress(progress: number, file?: string): void {
  post({ type: 'progress', progress, file })
}

async function loadOn(target: Device): Promise<AutomaticSpeechRecognitionPipeline> {
  return pipeline('automatic-speech-recognition', MODEL_ID, {
    device: target,
    progress_callback: (event: { status?: string; progress?: number; file?: string }) => {
      if (typeof event.progress === 'number') {
        postProgress(Math.max(0, Math.min(100, event.progress)), event.file)
      }
    },
  }) as Promise<AutomaticSpeechRecognitionPipeline>
}

async function ensureLoaded(): Promise<void> {
  if (transcriber) return
  if (loading) return loading

  loading = (async () => {
    const preferred = await pickDevice()
    try {
      transcriber = await loadOn(preferred)
      device = preferred
    } catch (err) {
      if (preferred === 'webgpu') {
        transcriber = await loadOn('wasm')
        device = 'wasm'
      } else {
        throw err
      }
    }
    // Warm the graph so the first real chunk is faster.
    try {
      await transcriber(new Float32Array(16_000), { language: 'english', task: 'transcribe' })
    } catch {
      // Warm-up is optional
    }
    post({ type: 'ready', device, model: MODEL_ID })
  })()

  try {
    await loading
  } catch (err) {
    loading = null
    transcriber = null
    const message = err instanceof Error ? err.message : 'Failed to load the speech model'
    post({ type: 'error', message })
    throw err
  }
}

self.addEventListener('message', (event: MessageEvent<InMessage>) => {
  void (async () => {
    const data = event.data
    if (data.type === 'load') {
      try {
        await ensureLoaded()
      } catch {
        // Error already posted
      }
      return
    }

    if (data.type === 'transcribe') {
      try {
        await ensureLoaded()
        if (!transcriber) throw new Error('Speech model is not ready')
        const output = await transcriber(data.audio, {
          language: 'english',
          task: 'transcribe',
          return_timestamps: true,
        })
        const result = output as { text?: string; chunks?: { text: string; timestamp: [number, number] }[] }
        post({
          type: 'result',
          id: data.id,
          text: (result.text ?? '').trim(),
          chunks: result.chunks ?? [],
        })
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Transcription failed'
        post({ type: 'result-error', id: data.id, message })
      }
    }
  })()
})
