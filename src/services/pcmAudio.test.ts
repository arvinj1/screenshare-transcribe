import { describe, expect, it } from 'vitest'
import { StreamingResampler, concatFloat32, mixToMono, padToLength, resampleLinear, rms, sliceTail } from './pcmAudio'

describe('pcmAudio', () => {
  it('mixes stereo frames down to mono', () => {
    const left = new Float32Array([1, 0.5, -1])
    const right = new Float32Array([0, 0.5, 1])
    expect(Array.from(mixToMono([left, right]))).toEqual([0.5, 0.5, 0])
  })

  it('resamples 48 kHz audio to 16 kHz', () => {
    const input = new Float32Array(4800) // 100 ms at 48 kHz
    for (let i = 0; i < input.length; i++) input[i] = i / input.length
    const output = resampleLinear(input, 48_000, 16_000)
    expect(output.length).toBe(1600)
    expect(output[0]).toBeCloseTo(0, 5)
    expect(output[output.length - 1]).toBeGreaterThan(0.9)
  })

  it('returns the same buffer when rates already match', () => {
    const input = new Float32Array([0.1, 0.2])
    expect(resampleLinear(input, 16_000, 16_000)).toBe(input)
  })

  it('measures RMS and concatenates chunks', () => {
    expect(rms(new Float32Array([1, -1, 1, -1]))).toBeCloseTo(1)
    const joined = concatFloat32([new Float32Array([1, 2]), new Float32Array([3])])
    expect(Array.from(joined)).toEqual([1, 2, 3])
  })

  it('keeps a 16 kHz sample count when resampling 128-sample frames', () => {
    const resampler = new StreamingResampler(48_000, 16_000)
    let produced = 0
    const frames = (48_000 * 10) / 128
    for (let i = 0; i < frames; i++) {
      produced += resampler.push(new Float32Array(128)).length
    }
    expect(produced).toBeGreaterThan(159_900)
    expect(produced).toBeLessThan(160_100)
  })

  it('pads short clips and keeps a tail for overlap', () => {
    const padded = padToLength(new Float32Array([0.5, 0.25]), 4)
    expect(Array.from(padded)).toEqual([0.5, 0.25, 0, 0])
    expect(Array.from(sliceTail(new Float32Array([1, 2, 3, 4]), 2))).toEqual([3, 4])
  })
})
