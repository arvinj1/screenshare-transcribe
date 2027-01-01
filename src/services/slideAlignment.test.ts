import { describe, expect, it } from 'vitest'
import type { AudioSegment, ExtractedEntities, OCRResult } from '../types'
import { buildSlides } from './slideAlignment'

const emptyEntities: ExtractedEntities = {
  emails: [],
  dates: [],
  phones: [],
  numbers: [],
  properNouns: [],
}

function ocr(slideNumber: number, timestamp: number, text: string): OCRResult {
  return {
    id: `${slideNumber}-${timestamp}`,
    timestamp,
    text,
    rawText: text,
    confidence: 90,
    language: 'en',
    urls: [],
    slideNumber,
    entities: emptyEntities,
  }
}

function speech(timestamp: number, text: string): AudioSegment {
  return { id: text, timestamp, text, isFinal: true, confidence: 1, source: 'tab' }
}

describe('buildSlides', () => {
  it('attaches capture-time speech to the slide that was on screen, not the previous one', () => {
    // Slide 2 appeared at 10_000. OCR finished later, but the stored timestamp is the frame capture time.
    const results = [
      ocr(1, 1_000, 'Intro slide'),
      ocr(2, 10_000, 'Pricing slide'),
    ]
    const slides = buildSlides(results, [
      speech(10_400, 'The price is twelve dollars'),
    ], 16_000)

    expect(slides[0].audioText).toBe('')
    expect(slides[1].audioText).toBe('The price is twelve dollars')
  })

  it('would put that line on the previous slide if the slide window started only when OCR finished', () => {
    const results = [
      ocr(1, 1_000, 'Intro slide'),
      ocr(2, 12_500, 'Pricing slide'),
    ]
    const slides = buildSlides(results, [
      speech(10_400, 'The price is twelve dollars'),
    ], 16_000)

    expect(slides[0].audioText).toBe('The price is twelve dollars')
    expect(slides[1].audioText).toBe('')
  })

  it('keeps a mic line on the slide where speech started, even if the final result arrives later', () => {
    const results = [
      ocr(2, 10_000, 'Pricing slide'),
      ocr(3, 13_000, 'Roadmap slide'),
    ]
    const slides = buildSlides(results, [
      speech(10_400, 'The price is twelve dollars'),
    ], 16_000)

    expect(slides[0].audioText).toBe('The price is twelve dollars')
    expect(slides[1].audioText).toBe('')
  })
})
