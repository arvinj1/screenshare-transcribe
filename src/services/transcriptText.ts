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

function normalizeSpeech(text: string): string {
  return cleanTranscriptText(text).toLowerCase().replace(/[^a-z0-9\s]/g, '')
}

function wordSet(text: string): Set<string> {
  return new Set(normalizeSpeech(text).split(/\s+/).filter(Boolean))
}

/** True when two lines are the same sentence heard by both the mic and the tab. */
export function isSimilarSpeech(a: string, b: string): boolean {
  const left = normalizeSpeech(a)
  const right = normalizeSpeech(b)
  if (!left || !right) return false
  if (left === right) return true
  const aWords = wordSet(a)
  const bWords = wordSet(b)
  let overlap = 0
  for (const word of aWords) if (bWords.has(word)) overlap++
  const union = aWords.size + bWords.size - overlap
  return union > 0 && overlap / union >= 0.7
}

/**
 * In Both mode the microphone can hear the shared tab. Drop the later line when
 * the other source already captured similar speech in the same few seconds.
 */
export function isDuplicateAcrossSources(
  existing: AudioSegment[],
  next: AudioSegment,
  windowMs = 4000,
): boolean {
  if (next.source !== 'mic' && next.source !== 'tab') return false
  const other = next.source === 'mic' ? 'tab' : 'mic'
  return existing.some(segment =>
    segment.isFinal &&
    segment.source === other &&
    Math.abs(segment.timestamp - next.timestamp) <= windowMs &&
    isSimilarSpeech(segment.text, next.text),
  )
}

export function finalTranscript(segments: AudioSegment[]): string {
  return sortSegmentsByTime(segments)
    .filter(s => s.isFinal)
    .map(s => s.text)
    .join(' ')
    .trim()
}
