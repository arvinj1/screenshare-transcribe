/**
 * Turns a live 16 kHz PCM stream into Whisper-sized utterances.
 *
 * Speech is detected by RMS. A chunk is emitted after a short silence, or when
 * it hits the max length so a long talk still produces timely segments.
 */

import { concatFloat32, rms, sliceTail } from './pcmAudio'

export interface SpeechChunk {
  samples: Float32Array
  /** Epoch ms when the first sample of this chunk was captured */
  startedAt: number
  endedAt: number
  rms: number
}

export interface SpeechChunkerOptions {
  sampleRate?: number
  speechRms?: number
  silenceMs?: number
  minChunkMs?: number
  maxChunkMs?: number
  overlapMs?: number
  now?: () => number
}

const DEFAULTS = {
  sampleRate: 16_000,
  speechRms: 0.012,
  silenceMs: 700,
  minChunkMs: 1_200,
  maxChunkMs: 8_000,
  // No overlap: a kept tail was transcribed again and repeated words in the transcript.
  overlapMs: 0,
}

export class SpeechChunker {
  private readonly sampleRate: number
  private readonly speechRms: number
  private readonly silenceSamples: number
  private readonly minChunkSamples: number
  private readonly maxChunkSamples: number
  private readonly overlapSamples: number
  private readonly now: () => number

  private pending: Float32Array[] = []
  private pendingSamples = 0
  private speaking = false
  private silenceRun = 0
  private chunkStartedAt: number | null = null

  constructor(options: SpeechChunkerOptions = {}) {
    this.sampleRate = options.sampleRate ?? DEFAULTS.sampleRate
    this.speechRms = options.speechRms ?? DEFAULTS.speechRms
    this.silenceSamples = msToSamples(options.silenceMs ?? DEFAULTS.silenceMs, this.sampleRate)
    this.minChunkSamples = msToSamples(options.minChunkMs ?? DEFAULTS.minChunkMs, this.sampleRate)
    this.maxChunkSamples = msToSamples(options.maxChunkMs ?? DEFAULTS.maxChunkMs, this.sampleRate)
    this.overlapSamples = msToSamples(options.overlapMs ?? DEFAULTS.overlapMs, this.sampleRate, 0)
    this.now = options.now ?? Date.now
  }

  push(frame: Float32Array): SpeechChunk[] {
    if (frame.length === 0) return []
    const level = rms(frame)
    const voiced = level >= this.speechRms

    if (!this.speaking && !voiced) {
      return []
    }

    if (this.chunkStartedAt === null) {
      this.chunkStartedAt = this.now() - samplesToMs(frame.length, this.sampleRate)
    }

    this.pending.push(frame)
    this.pendingSamples += frame.length

    if (voiced) {
      this.speaking = true
      this.silenceRun = 0
    } else if (this.speaking) {
      this.silenceRun += frame.length
    }

    const emitted: SpeechChunk[] = []
    if (this.speaking && this.silenceRun >= this.silenceSamples && this.pendingSamples >= this.minChunkSamples) {
      const chunk = this.takeChunk(false)
      if (chunk) emitted.push(chunk)
    } else if (this.pendingSamples >= this.maxChunkSamples) {
      const chunk = this.takeChunk(true)
      if (chunk) emitted.push(chunk)
    }
    return emitted
  }

  /** Emit whatever speech is still buffered, e.g. when the session stops. */
  flush(): SpeechChunk | null {
    if (!this.speaking || this.pendingSamples === 0) {
      this.reset()
      return null
    }
    return this.takeChunk(false)
  }

  reset(): void {
    this.pending = []
    this.pendingSamples = 0
    this.speaking = false
    this.silenceRun = 0
    this.chunkStartedAt = null
  }

  private takeChunk(keepOverlap: boolean): SpeechChunk | null {
    const samples = concatFloat32(this.pending)
    const startedAt = this.chunkStartedAt ?? this.now()
    const endedAt = startedAt + samplesToMs(samples.length, this.sampleRate)
    const level = rms(samples)

    if (keepOverlap && this.overlapSamples > 0 && samples.length > this.overlapSamples) {
      const tail = sliceTail(samples, this.overlapSamples)
      this.pending = [tail]
      this.pendingSamples = tail.length
      this.speaking = true
      this.silenceRun = 0
      this.chunkStartedAt = endedAt - samplesToMs(tail.length, this.sampleRate)
    } else {
      this.reset()
    }

    if (level < this.speechRms * 0.6) return null
    return { samples, startedAt, endedAt, rms: level }
  }
}

function msToSamples(ms: number, sampleRate: number, minimum = 1): number {
  if (ms <= 0) return 0
  return Math.max(minimum, Math.round((ms / 1000) * sampleRate))
}

function samplesToMs(samples: number, sampleRate: number): number {
  return (samples / sampleRate) * 1000
}
