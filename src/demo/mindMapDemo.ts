import type { AudioSegment, ExtractedEntities, OCRResult } from '../types'

const emptyEntities: ExtractedEntities = {
  emails: [],
  dates: [],
  phones: [],
  numbers: [],
  properNouns: [],
}

export const DEMO_SLIDES: Array<{ slideNumber: number; text: string }> = [
  { slideNumber: 1, text: 'Northwind launch plan\nAudience, pricing, and rollout' },
  { slideNumber: 2, text: 'Pricing\nStarter $12\nTeam $29\nEnterprise discount in March' },
  { slideNumber: 3, text: 'Rollout\nPilot with support team\nPublic launch after the pilot' },
]

export const DEMO_SPEECH: string[] = [
  'Today we will walk through the launch plan.',
  'Starter stays at twelve dollars and Team is twenty nine.',
  'The enterprise discount begins in March.',
  'We will pilot with the support team before the public launch.',
]

export function demoSlide(slideNumber: number, text: string, timestamp: number): OCRResult {
  return {
    id: `demo-slide-${slideNumber}`,
    timestamp,
    text,
    rawText: text,
    confidence: 92,
    language: 'en',
    urls: [],
    slideNumber,
    entities: emptyEntities,
  }
}

export function demoSpeech(index: number, text: string, timestamp: number): AudioSegment {
  return {
    id: `demo-speech-${index}`,
    timestamp,
    text,
    isFinal: true,
    confidence: 0.9,
    source: 'mic',
  }
}
