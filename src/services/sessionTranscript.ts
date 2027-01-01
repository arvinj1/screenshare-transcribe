import type { AudioSegment } from '../types'

/** Keeps transcript lines inside the session that captured them. */
export class SessionTranscript {
  private generation = 0
  private segments: AudioSegment[] = []

  current(): number {
    return this.generation
  }

  start(): number {
    this.generation += 1
    this.segments = []
    return this.generation
  }

  accept(generation: number, segment: AudioSegment): AudioSegment[] | null {
    if (generation !== this.generation || !segment.isFinal) return null
    this.segments = [...this.segments, segment]
    return this.segments
  }

  list(): AudioSegment[] {
    return this.segments
  }
}
