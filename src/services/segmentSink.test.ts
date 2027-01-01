import { describe, expect, it } from 'vitest'
import type { AudioSegment } from '../types'
import { SegmentSink } from './segmentSink'

function line(text: string): AudioSegment {
  return { id: text, timestamp: 1, text, isFinal: true, confidence: 0, source: 'tab' }
}

describe('SegmentSink', () => {
  it('does not deliver a previous session line to the next session, and a late stop does not clear the new callback', () => {
    const sink = new SegmentSink()
    const first: string[] = []
    const second: string[] = []

    const session1 = sink.begin(segment => first.push(segment.text))
    sink.emit(session1, line('session one speech'))

    const session2 = sink.begin(segment => second.push(segment.text))
    sink.emit(session1, line('late session one speech'))
    expect(sink.end(session1)).toBe(false)

    sink.emit(session2, line('session two speech'))
    expect(first).toEqual(['session one speech'])
    expect(second).toEqual(['session two speech'])
    expect(sink.end(session2)).toBe(true)
    expect(sink.isCurrent(session2)).toBe(false)
  })
})
