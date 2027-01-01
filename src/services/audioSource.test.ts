import { describe, expect, it } from 'vitest'
import {
  displayMediaOptions,
  isAudioSource,
  missingDisplayAudioMessage,
  needsDisplayAudio,
  needsMic,
  shouldRetryDisplayMediaWithoutAudio,
  streamHasAudio,
} from './audioSource'

describe('audioSource', () => {
  it('accepts only the three speech sources', () => {
    expect(isAudioSource('mic')).toBe(true)
    expect(isAudioSource('tab')).toBe(true)
    expect(isAudioSource('both')).toBe(true)
    expect(isAudioSource('speakers')).toBe(false)
  })

  it('maps sources onto mic and display-audio capture', () => {
    expect(needsMic('mic')).toBe(true)
    expect(needsMic('tab')).toBe(false)
    expect(needsMic('both')).toBe(true)
    expect(needsDisplayAudio('mic')).toBe(false)
    expect(needsDisplayAudio('tab')).toBe(true)
    expect(needsDisplayAudio('both')).toBe(true)
  })

  it('requests display audio only when tab capture is on', () => {
    expect(displayMediaOptions(false).audio).toBe(false)
    const withAudio = displayMediaOptions(true)
    expect(withAudio.audio).toMatchObject({ suppressLocalAudioPlayback: false })
  })

  it('detects a live audio track on the share stream', () => {
    const live = { readyState: 'live' } as MediaStreamTrack
    const ended = { readyState: 'ended' } as MediaStreamTrack
    expect(streamHasAudio({ getAudioTracks: () => [live] } as unknown as MediaStream)).toBe(true)
    expect(streamHasAudio({ getAudioTracks: () => [ended] } as unknown as MediaStream)).toBe(false)
    expect(streamHasAudio({ getAudioTracks: () => [] } as unknown as MediaStream)).toBe(false)
  })

  it('retries video-only capture only for audio constraint failures', () => {
    expect(shouldRetryDisplayMediaWithoutAudio(Object.assign(new Error('no'), { name: 'NotSupportedError' }))).toBe(true)
    expect(shouldRetryDisplayMediaWithoutAudio(Object.assign(new Error('bad'), { name: 'OverconstrainedError' }))).toBe(true)
    expect(shouldRetryDisplayMediaWithoutAudio(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))).toBe(false)
    expect(shouldRetryDisplayMediaWithoutAudio(Object.assign(new Error('cancel'), { name: 'AbortError' }))).toBe(false)
  })

  it('explains a share with no audio differently for tab-only and both', () => {
    expect(missingDisplayAudioMessage('tab')).toMatch(/Also share tab audio/)
    expect(missingDisplayAudioMessage('both')).toMatch(/microphone/)
  })
})
