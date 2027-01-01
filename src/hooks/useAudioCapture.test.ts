/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { AudioSegment } from '../types'
import { useAudioCapture } from './useAudioCapture'

class FakeRecognition {
  continuous = false
  interimResults = false
  lang = ''
  onresult: ((event: { resultIndex: number; results: Array<{ isFinal: boolean; 0: { transcript: string; confidence: number } }> }) => void) | null = null
  onerror: ((event: { error: string; message: string }) => void) | null = null
  onend: (() => void) | null = null
  start() {}
  stop() {}
  abort() {}
}

let recognition: FakeRecognition | null = null

describe('useAudioCapture', () => {
  beforeEach(() => {
    recognition = null
    vi.stubGlobal('SpeechRecognition', class extends FakeRecognition {
      constructor() {
        super()
        recognition = this
      }
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('stamps a mic line when speech starts, not when the final result arrives', () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    const lines: AudioSegment[] = []
    const { result } = renderHook(() => useAudioCapture())

    act(() => {
      result.current.startAudio(segment => lines.push(segment))
    })

    act(() => {
      recognition?.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: false, 0: { transcript: 'the price', confidence: 0.9 } }],
      })
    })

    vi.setSystemTime(14_000)
    act(() => {
      recognition?.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: 'the price is twelve dollars', confidence: 0.9 } }],
      })
    })

    const finalLine = lines.find(line => line.isFinal)
    expect(finalLine?.timestamp).toBe(10_000)
    expect(finalLine?.text).toBe('the price is twelve dollars')
  })
})
