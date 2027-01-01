import { describe, expect, it } from 'vitest'
import { SpeechChunker } from './speechChunker'

function tone(samples: number, amplitude = 0.2): Float32Array {
  const frame = new Float32Array(samples)
  for (let i = 0; i < samples; i++) frame[i] = Math.sin(i / 8) * amplitude
  return frame
}

function silence(samples: number): Float32Array {
  return new Float32Array(samples)
}

describe('SpeechChunker', () => {
  it('ignores leading silence and emits after speech plus a pause', () => {
    let now = 1_000
    const chunker = new SpeechChunker({
      sampleRate: 16_000,
      silenceMs: 200,
      minChunkMs: 300,
      maxChunkMs: 5_000,
      now: () => now,
    })

    expect(chunker.push(silence(1600))).toEqual([])

    now = 2_000
    expect(chunker.push(tone(8000))).toEqual([]) // 500 ms of speech
    const emitted = chunker.push(silence(4000)) // 250 ms pause
    expect(emitted).toHaveLength(1)
    expect(emitted[0].startedAt).toBeLessThanOrEqual(2_000)
    expect(emitted[0].samples.length).toBeGreaterThan(8000)
    expect(emitted[0].rms).toBeGreaterThan(0.05)
  })

  it('force-cuts a long utterance without repeating samples in the next chunk', () => {
    const chunker = new SpeechChunker({
      sampleRate: 16_000,
      maxChunkMs: 500,
      overlapMs: 0,
      minChunkMs: 200,
      silenceMs: 400,
    })

    const ramp = (start: number, count: number) => {
      const frame = new Float32Array(count)
      for (let i = 0; i < count; i++) frame[i] = 0.2 + ((start + i) % 50) / 1000
      return frame
    }

    const first = chunker.push(ramp(0, 8000)) // 500 ms
    expect(first).toHaveLength(1)
    const second = chunker.push(ramp(8000, 8000))
    expect(second).toHaveLength(1)
    // A kept tail would make the next chunk start with the previous chunk's last sample.
    expect(second[0].samples[0]).toBe(ramp(8000, 1)[0])
    expect(second[0].samples[0]).not.toBe(first[0].samples[first[0].samples.length - 1])
  })

  it('flushes leftover speech when the session stops', () => {
    const chunker = new SpeechChunker({ sampleRate: 16_000, minChunkMs: 200 })
    chunker.push(tone(4800))
    const leftover = chunker.flush()
    expect(leftover).not.toBeNull()
    expect(leftover?.samples.length).toBe(4800)
    expect(chunker.flush()).toBeNull()
  })
})
