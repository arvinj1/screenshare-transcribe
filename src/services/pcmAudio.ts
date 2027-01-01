/** PCM helpers for Whisper: mix to mono, resample to 16 kHz, measure loudness. */

export const WHISPER_SAMPLE_RATE = 16_000

export function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0)
  if (channels.length === 1) return channels[0]
  const length = channels[0].length
  const mixed = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    let sum = 0
    for (const channel of channels) sum += channel[i] ?? 0
    mixed[i] = sum / channels.length
  }
  return mixed
}

/** Linear resample. Whisper expects 16 kHz mono; browsers usually capture at 44.1 or 48 kHz. */
export function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (input.length === 0) return input
  if (fromRate === toRate) return input
  if (fromRate <= 0 || toRate <= 0) {
    throw new Error('Sample rates must be positive')
  }
  const ratio = fromRate / toRate
  const outLength = Math.max(1, Math.round(input.length / ratio))
  const output = new Float32Array(outLength)
  const last = input.length - 1
  for (let i = 0; i < outLength; i++) {
    const src = i * ratio
    const left = Math.min(last, Math.floor(src))
    const right = Math.min(last, left + 1)
    const frac = src - left
    output[i] = input[left] * (1 - frac) + input[right] * frac
  }
  return output
}

/**
 * Resamples a live stream without resetting phase on every worklet frame.
 * Rounding each 128-sample frame on its own drifts the 16 kHz clock.
 */
export class StreamingResampler {
  private readonly ratio: number
  private readonly passthrough: boolean
  private phase = 0
  private previous = 0
  private hasPrevious = false

  constructor(fromRate: number, toRate: number) {
    if (fromRate <= 0 || toRate <= 0) {
      throw new Error('Sample rates must be positive')
    }
    this.ratio = fromRate / toRate
    this.passthrough = fromRate === toRate
  }

  push(input: Float32Array): Float32Array {
    if (input.length === 0) return input
    if (this.passthrough) return input

    const output: number[] = []
    // phase is the next output position, measured in input samples from the
    // start of this frame. Negative phase interpolates from the previous frame.
    while (this.phase < input.length) {
      const leftIndex = Math.floor(this.phase)
      const frac = this.phase - leftIndex
      const left = leftIndex < 0 ? (this.hasPrevious ? this.previous : input[0]) : input[leftIndex]
      const rightIndex = leftIndex + 1
      if (rightIndex >= input.length) break
      const right = rightIndex < 0 ? left : input[rightIndex]
      output.push(left * (1 - frac) + right * frac)
      this.phase += this.ratio
    }
    this.phase -= input.length
    this.previous = input[input.length - 1]
    this.hasPrevious = true
    return Float32Array.from(output)
  }
}

export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]
    sum += v * v
  }
  return Math.sqrt(sum / samples.length)
}

export function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0
  for (const chunk of chunks) total += chunk.length
  const out = new Float32Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

export function padToLength(samples: Float32Array, minLength: number): Float32Array {
  if (samples.length >= minLength) return samples
  const padded = new Float32Array(minLength)
  padded.set(samples)
  return padded
}

export function sliceTail(samples: Float32Array, count: number): Float32Array {
  if (count <= 0 || samples.length === 0) return new Float32Array(0)
  if (count >= samples.length) return samples.slice()
  return samples.slice(samples.length - count)
}
