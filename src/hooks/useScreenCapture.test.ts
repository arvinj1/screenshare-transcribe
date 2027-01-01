/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useScreenCapture } from './useScreenCapture'

function fakeStream(): MediaStream {
  const video = { onended: null, stop() {}, readyState: 'live' }
  return {
    getVideoTracks: () => [video],
    getAudioTracks: () => [],
    getTracks: () => [video],
  } as unknown as MediaStream
}

describe('useScreenCapture', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('does not reopen the share picker when the user cancels tab-audio sharing', async () => {
    const getDisplayMedia = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }))
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getDisplayMedia },
    })

    const { result } = renderHook(() => useScreenCapture())
    await act(async () => {
      await result.current.startCapture({ captureAudio: true })
    })

    expect(getDisplayMedia).toHaveBeenCalledTimes(1)
    expect(result.current.error).toMatch(/denied/i)
    expect(result.current.isSharing).toBe(false)
  })

  it('retries video-only capture when the browser rejects the audio constraint', async () => {
    const getDisplayMedia = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('audio unsupported'), { name: 'NotSupportedError' }))
      .mockResolvedValueOnce(fakeStream())
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getDisplayMedia },
    })

    const { result } = renderHook(() => useScreenCapture())
    await act(async () => {
      await result.current.startCapture({ captureAudio: true })
    })

    expect(getDisplayMedia).toHaveBeenCalledTimes(2)
    expect(result.current.isSharing).toBe(true)
  })
})
