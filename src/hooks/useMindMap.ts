import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioSegment, OCRResult } from '../types'
import { isClaudeReady, type AISettings } from '../services/aiSettings'
import {
  applyMindMapPatch,
  emptyMindMap,
  growMindMapLocally,
  type MindMap,
  type MindMapDelta,
  type MindMapSlideDelta,
} from '../services/mindMap'

const UPDATE_MS = 25_000

interface UseMindMapReturn {
  map: MindMap
  status: 'idle' | 'updating' | 'error'
  error: string | null
  resetMap: () => void
}

function bestSlides(results: OCRResult[]): MindMapSlideDelta[] {
  const bySlide = new Map<number, OCRResult>()
  for (const result of results) {
    const current = bySlide.get(result.slideNumber)
    if (!current || result.text.length > current.text.length) bySlide.set(result.slideNumber, result)
  }
  return [...bySlide.values()]
    .sort((a, b) => a.slideNumber - b.slideNumber)
    .map(result => ({ slideNumber: result.slideNumber, text: result.text, timestamp: result.timestamp }))
}

function slideAt(slides: MindMapSlideDelta[], timestamp: number): number | null {
  let current: number | null = null
  for (const slide of slides) {
    if (slide.timestamp <= timestamp) current = slide.slideNumber
  }
  return current
}

export function useMindMap(
  active: boolean,
  results: OCRResult[],
  audioSegments: AudioSegment[],
  settings: AISettings,
): UseMindMapReturn {
  const [map, setMap] = useState<MindMap>(() => emptyMindMap())
  const [status, setStatus] = useState<'idle' | 'updating' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const mapRef = useRef(map)
  const seenSlidesRef = useRef(new Set<number>())
  const seenSpeechRef = useRef(new Set<string>())
  const busyRef = useRef(false)
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  mapRef.current = map

  const resetMap = useCallback(() => {
    const next = emptyMindMap(isClaudeReady(settingsRef.current) ? 'claude' : 'local')
    mapRef.current = next
    seenSlidesRef.current = new Set()
    seenSpeechRef.current = new Set()
    setMap(next)
    setStatus('idle')
    setError(null)
  }, [])

  const update = useCallback(async () => {
    if (busyRef.current) return
    const slides = bestSlides(results)
    const newSlides = slides.filter(slide => !seenSlidesRef.current.has(slide.slideNumber))
    const newSpeech = audioSegments
      .filter(segment => segment.isFinal && !seenSpeechRef.current.has(segment.id))
      .map(segment => ({
        id: segment.id,
        text: segment.text,
        timestamp: segment.timestamp,
        slideNumber: slideAt(slides, segment.timestamp),
      }))
    if (newSlides.length === 0 && newSpeech.length === 0) return

    const delta: MindMapDelta = { slides: newSlides, speech: newSpeech }
    busyRef.current = true
    setStatus('updating')
    setError(null)

    try {
      let next: MindMap
      if (isClaudeReady(settingsRef.current)) {
        try {
          const { extractMindMapPatch } = await import('../services/mindMapClaude')
          const patch = await extractMindMapPatch(mapRef.current, delta, settingsRef.current)
          next = applyMindMapPatch(mapRef.current, patch, 'claude')
        } catch (err) {
          next = growMindMapLocally(mapRef.current, delta, slides)
          setError(err instanceof Error ? err.message : 'Claude mind map update failed; used the on-device map')
        }
      } else {
        next = growMindMapLocally(mapRef.current, delta, slides)
      }
      for (const slide of newSlides) seenSlidesRef.current.add(slide.slideNumber)
      for (const line of newSpeech) seenSpeechRef.current.add(line.id)
      mapRef.current = next
      setMap(next)
      setStatus('idle')
    } finally {
      busyRef.current = false
    }
  }, [results, audioSegments])

  useEffect(() => {
    if (!active) return
    void update()
  }, [active, results.length, audioSegments.length, update])

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => {
      void update()
    }, UPDATE_MS)
    return () => window.clearInterval(timer)
  }, [active, update])

  return { map, status, error, resetMap }
}
