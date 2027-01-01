import { describe, expect, it } from 'vitest'
import type { AudioSegment } from '../types'
import { cleanTranscriptText, finalTranscript, isDuplicateAcrossSources, isLikelySilenceHallucination, sortSegmentsByTime } from './transcriptText'

function segment(partial: Partial<AudioSegment> & Pick<AudioSegment, 'id' | 'timestamp' | 'text'>): AudioSegment {
  return { isFinal: true, confidence: 0, ...partial }
}

describe('transcriptText', () => {
  it('collapses whitespace', () => {
    expect(cleanTranscriptText('  hello   world \n')).toBe('hello world')
  })

  it('drops Whisper silence hallucinations on quiet chunks only', () => {
    expect(isLikelySilenceHallucination('Thank you.', 0.001)).toBe(true)
    expect(isLikelySilenceHallucination('[BLANK_AUDIO]', 0.001)).toBe(true)
    expect(isLikelySilenceHallucination('Thank you.', 0.08)).toBe(false)
    expect(isLikelySilenceHallucination('Welcome to the lecture.', 0.001)).toBe(false)
  })

  it('builds a time-ordered transcript from mixed mic and tab segments', () => {
    const segments = [
      segment({ id: 'b', timestamp: 200, text: 'tab line', source: 'tab' }),
      segment({ id: 'a', timestamp: 100, text: 'mic line', source: 'mic' }),
      segment({ id: 'c', timestamp: 300, text: 'draft', isFinal: false }),
    ]
    expect(sortSegmentsByTime(segments).map(s => s.id)).toEqual(['a', 'b', 'c'])
    expect(finalTranscript(segments)).toBe('mic line tab line')
  })

  it('drops a Both-mode line when the other source already heard the same sentence', () => {
    const existing = [segment({ id: 't', timestamp: 1000, text: 'Welcome to the lecture.', source: 'tab' })]
    const mic = segment({ id: 'm', timestamp: 1800, text: 'Welcome to the lecture', source: 'mic' })
    const later = segment({ id: 'n', timestamp: 10_000, text: 'Welcome to the lecture', source: 'mic' })
    expect(isDuplicateAcrossSources(existing, mic)).toBe(true)
    expect(isDuplicateAcrossSources(existing, later)).toBe(false)
    const delayedMic = segment({ id: 'd', timestamp: 6500, text: 'Welcome to the lecture', source: 'mic' })
    expect(isDuplicateAcrossSources(existing, delayedMic)).toBe(true)
  })
})
