import type { AudioSegment, OCRResult, SlideSummary } from '../types'
import { extractKeywords } from './textCleaner'
import { sortSegmentsByTime } from './transcriptText'

/** Group OCR captures into slides and attach speech whose timestamps fall in each slide window. */
export function buildSlides(results: OCRResult[], audioSegments: AudioSegment[] = [], sessionEnd = Date.now()): SlideSummary[] {
  const slideMap = new Map<number, OCRResult[]>()

  for (const r of results) {
    const existing = slideMap.get(r.slideNumber) || []
    existing.push(r)
    slideMap.set(r.slideNumber, existing)
  }

  const slideNumbers = [...slideMap.keys()].sort((a, b) => a - b)
  const slides: SlideSummary[] = []

  for (let i = 0; i < slideNumbers.length; i++) {
    const slideNumber = slideNumbers[i]
    const slideResults = slideMap.get(slideNumber)!
    const bestCapture = slideResults.reduce((best, r) =>
      r.text.length > best.text.length ? r : best
    )
    const allUrls = [...new Set(slideResults.flatMap(r => r.urls))]
    const keywords = extractKeywords(bestCapture.text, 5)

    const slideStart = Math.min(...slideResults.map(r => r.timestamp))
    const slideEnd = i < slideNumbers.length - 1
      ? Math.min(...slideMap.get(slideNumbers[i + 1])!.map(r => r.timestamp))
      : Infinity

    const finalSegments = sortSegmentsByTime(audioSegments.filter(s => s.isFinal))
    const slideAudio = finalSegments
      .filter(s => s.timestamp >= slideStart && s.timestamp < slideEnd)
      .map(s => s.text)
      .join(' ')
      .trim()

    slides.push({
      slideNumber,
      startTime: slideStart,
      endTime: Number.isFinite(slideEnd) ? slideEnd : Math.max(sessionEnd, slideStart),
      captureCount: slideResults.length,
      text: bestCapture.text,
      audioText: slideAudio,
      keywords,
      urls: allUrls,
    })
  }

  if (slides.length > 0 && results.length > 0) {
    const firstSlideStart = Math.min(...results.map(r => r.timestamp))
    const preAudio = sortSegmentsByTime(audioSegments)
      .filter(s => s.isFinal && s.timestamp < firstSlideStart)
      .map(s => s.text)
      .join(' ')
      .trim()
    if (preAudio) {
      slides[0].audioText = preAudio + (slides[0].audioText ? ' ' + slides[0].audioText : '')
    }
  }

  return slides
}
