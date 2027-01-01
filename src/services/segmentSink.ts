import type { AudioSegment } from '../types'

/**
 * Routes transcript lines to the session that is currently capturing.
 * A late stop from the previous session must not clear or steal the next one.
 */
export class SegmentSink {
  private generation = 0
  private sink: ((segment: AudioSegment) => void) | null = null

  begin(sink: (segment: AudioSegment) => void): number {
    this.generation += 1
    this.sink = sink
    return this.generation
  }

  isCurrent(generation: number): boolean {
    return generation === this.generation
  }

  emit(generation: number, segment: AudioSegment): void {
    if (generation !== this.generation) return
    this.sink?.(segment)
  }

  /** Clear the callback and retire this generation if it is still active. */
  end(generation: number): boolean {
    if (generation !== this.generation) return false
    this.sink = null
    this.generation += 1
    return true
  }
}
