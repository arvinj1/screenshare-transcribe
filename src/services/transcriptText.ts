/** Cleanup and merge helpers for timestamped transcript segments. */

import type { AudioSegment } from '../types'

const SILENCE_HALLUCINATION =
  /^(?:\[.*?\]|\(.*?\)|thank you\.?|thanks for watching\.?|please subscribe\.?|you|bye\.?|字幕|字幕by索兰娅)$/i

export function cleanTranscriptText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Whisper often invents stock phrases on near-silent audio. Drop those when the
 * chunk itself was quiet; keep them when the audio was clearly speech.
 */
export function isLikelySilenceHallucination(text: string, chunkRms: number, speechRms = 0.012): boolean {
  const cleaned = cleanTranscriptText(text)
  if (cleaned.length === 0) return true
  if (chunkRms >= speechRms * 1.8) return false
  return SILENCE_HALLUCINATION.test(cleaned)
}

export function sortSegmentsByTime(segments: AudioSegment[]): AudioSegment[] {
  return [...segments].sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id))
}

export function finalTranscript(segments: AudioSegment[]): string {
  return sortSegmentsByTime(segments)
    .filter(s => s.isFinal)
    .map(s => s.text)
    .join(' ')
    .trim()
}
