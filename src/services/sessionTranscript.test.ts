import { describe, expect, it } from 'vitest'
import type { AudioSegment } from '../types'
import { SessionTranscript } from './sessionTranscript'

function line(text: string): AudioSegment {
  return { id: text, timestamp: 1, text, isFinal: true, confidence: 1, source: 'tab' }
}

describe('SessionTranscript', () => {
  it('ignores a late line from the previous session after a new session starts', () => {
    const session = new SessionTranscript()
    const first = session.start()
    session.accept(first, line('session one'))

    const second = session.start()
    expect(session.accept(first, line('late line from previous session'))).toBeNull()
    session.accept(second, line('session two'))

    expect(session.list().map(segment => segment.text)).toEqual(['session two'])
  })
})
