/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { AudioSegment } from '../types'

const transcribe = vi.fn()
const load = vi.fn()
const dispose = vi.fn()

vi.mock('../services/whisperClient', () => ({
  getWhisperClient: () => ({
    load,
    transcribe,
    getStatus: () => 'ready',
    getProgress: () => 100,
    getProgressFile: () => null,
    subscribe: () => () => {},
  }),
  disposeWhisperClient: () => dispose(),
  waitForQueue: async (queue: Promise<void>) => queue,
}))

import { useTabAudioCapture } from './useTabAudioCapture'

const worklets: FakeNode[] = []

class FakePort {
  onmessage: ((event: MessageEvent<Float32Array>) => void) | null = null
  close() {}
}

class FakeNode {
  port = new FakePort()
  constructor() {
    worklets.push(this)
  }
  connect() { return this }
  disconnect() {}
}

class FakeAudioContext {
  state = 'running'
  sampleRate = 16_000
  audioWorklet = { addModule: async () => {} }
  destination = {}
  createMediaStreamSource() { return new FakeNode() }
  createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} } }
  async resume() {}
  async close() { this.state = 'closed' }
}

function audioStream(): MediaStream {
  const track = { readyState: 'live', stop() {} }
  return {
    getAudioTracks: () => [track],
  } as unknown as MediaStream
}

function speak(node: FakeNode, ms: number): void {
  const samples = Math.round((ms / 1000) * 16_000)
  const frame = new Float32Array(128)
  for (let i = 0; i < frame.length; i++) frame[i] = 0.2
  for (let sent = 0; sent < samples; sent += 128) {
    node.port.onmessage?.({ data: frame } as MessageEvent<Float32Array>)
  }
  const silence = new Float32Array(128)
  for (let sent = 0; sent < 16_000; sent += 128) {
    node.port.onmessage?.({ data: silence } as MessageEvent<Float32Array>)
  }
}

describe('useTabAudioCapture', () => {
  beforeEach(() => {
    worklets.length = 0
    transcribe.mockReset()
    load.mockReset()
    dispose.mockReset()
    load.mockResolvedValue(undefined)
    transcribe.mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
      return { text: 'session speech', chunks: [{ text: 'session speech', timestamp: [0, 1] }] }
    })
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.stubGlobal('AudioWorkletNode', FakeNode)
  })

  it('does not let a late stop clear the next session or deliver the previous line to it', async () => {
    const { result } = renderHook(() => useTabAudioCapture())
    const first: string[] = []
    const second: string[] = []

    await act(async () => {
      await result.current.startTabAudio(audioStream(), segment => first.push(segment.text))
    })
    const firstWorklet = worklets[worklets.length - 1]
    speak(firstWorklet, 1500)

    await act(async () => {
      const stopping = result.current.stopTabAudio()
      await result.current.startTabAudio(audioStream(), segment => second.push(segment.text))
      await stopping
    })

    expect(first).toContain('session speech')
    expect(second).toEqual([])

    const secondWorklet = worklets[worklets.length - 1]
    transcribe.mockImplementation(async () => ({
      text: 'second session',
      chunks: [{ text: 'second session', timestamp: [0, 1] }],
    }))
    speak(secondWorklet, 1500)
    await act(async () => {
      await result.current.stopTabAudio()
    })
    expect(second).toContain('second session')
  })

  it('emits a transcript line and disposes the worker when the session stops', async () => {
    const lines: AudioSegment[] = []
    const { result } = renderHook(() => useTabAudioCapture())

    await act(async () => {
      await result.current.startTabAudio(audioStream(), segment => lines.push(segment))
    })
    expect(result.current.isListening).toBe(true)

    speak(worklets[worklets.length - 1], 1500)
    await act(async () => {
      await result.current.stopTabAudio()
    })

    expect(lines.some(line => line.text === 'session speech' && line.source === 'tab')).toBe(true)
    expect(dispose).toHaveBeenCalled()
  })
})
