import { useState, useCallback, useRef } from 'react'
import type { OCRResult, AudioSegment, SessionSummary, SlideSummary, AIStatus } from '../types'
import { extractKeywords } from '../services/textCleaner'
import { finalTranscript, sortSegmentsByTime } from '../services/transcriptText'
import { inferFromText } from '../services/textInference'
import { isClaudeReady, CLIENT_LOAD_ERROR, type AISettings } from '../services/aiSettings'
import type { AIResult } from '../services/aiSummarizer'

interface UseSummaryReturn {
  summary: SessionSummary | null
  aiStatus: AIStatus
  /** Why the AI summary failed, when aiStatus is 'failed' */
  aiError: string | null
  generateSummary: (results: OCRResult[], sessionStart: number | null, audioSegments?: AudioSegment[]) => void
  loadSummary: (summary: SessionSummary) => void
  clearSummary: () => void
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

function buildSlides(results: OCRResult[], audioSegments: AudioSegment[] = [], sessionEnd = Date.now()): SlideSummary[] {
  const slideMap = new Map<number, OCRResult[]>()

  for (const r of results) {
    const existing = slideMap.get(r.slideNumber) || []
    existing.push(r)
    slideMap.set(r.slideNumber, existing)
  }

  // Sort slides by number to compute timestamp ranges
  const slideNumbers = [...slideMap.keys()].sort((a, b) => a - b)

  const slides: SlideSummary[] = []
  for (let i = 0; i < slideNumbers.length; i++) {
    const slideNumber = slideNumbers[i]
    const slideResults = slideMap.get(slideNumber)!

    // Use the longest text capture as representative for the slide
    const bestCapture = slideResults.reduce((best, r) =>
      r.text.length > best.text.length ? r : best
    )
    const allUrls = [...new Set(slideResults.flatMap(r => r.urls))]
    const keywords = extractKeywords(bestCapture.text, 5)

    // Compute time range for this slide
    const slideStart = Math.min(...slideResults.map(r => r.timestamp))
    const slideEnd = i < slideNumbers.length - 1
      ? Math.min(...slideMap.get(slideNumbers[i + 1])!.map(r => r.timestamp))
      : Infinity

    // Gather audio segments that fall within this slide's time range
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

  // Assign any audio that occurred before the first slide
  if (slides.length > 0 && results.length > 0) {
    const firstSlideStart = results[0].timestamp // results are chronological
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

export function useSummary(aiSettings: AISettings): UseSummaryReturn {
  const [summary, setSummary] = useState<SessionSummary | null>(null)
  const [aiStatus, setAIStatus] = useState<AIStatus>('off')
  const [aiError, setAIError] = useState<string | null>(null)
  // Read the latest settings when a session ends, without re-creating callbacks
  const settingsRef = useRef(aiSettings)
  settingsRef.current = aiSettings
  // Increments on every generate/clear so a slow AI response can never
  // overwrite a newer summary.
  const generationRef = useRef(0)

  const enrichWithAI = useCallback(async (localSummary: SessionSummary) => {
    const settings = settingsRef.current
    setAIError(null)
    if (!isClaudeReady(settings)) {
      setAIStatus('off')
      return
    }
    const generation = generationRef.current
    setAIStatus('loading')

    // Loaded on demand: the Claude SDK is only needed by people who use it.
    // If the download fails (offline, or a stale deploy), fail like any other
    // Claude error so the session still settles and gets auto-saved.
    let result: AIResult
    try {
      const { summarizeWithAI } = await import('../services/aiSummarizer')
      result = await summarizeWithAI(localSummary, settings)
    } catch {
      result = { ok: false, error: CLIENT_LOAD_ERROR }
    }
    if (generation !== generationRef.current) return // stale response

    if (!result.ok) {
      setAIError(result.error)
      setAIStatus('failed')
      return
    }
    const ai = result.summary

    setSummary(prev => {
      if (!prev) return prev
      return {
        ...prev,
        summarySource: 'ai',
        aiTitle: ai.title,
        aiModel: ai.model,
        aiNotes: ai.notes,
        inference: {
          ...prev.inference,
          narrative: ai.narrative,
          keySentences: ai.keyPoints,
          actionItems: ai.actionItems,
          topicClusters: ai.topics.length > 0 ? [ai.topics] : prev.inference.topicClusters,
        },
      }
    })
    setAIStatus('done')
  }, [])

  const generateSummary = useCallback((results: OCRResult[], sessionStart: number | null, audioSegments: AudioSegment[] = []) => {
    generationRef.current += 1
    const audioTranscript = finalTranscript(audioSegments)
    const audioWordCount = audioTranscript.length > 0
      ? audioTranscript.split(/\s+/).filter(w => w.length > 0).length
      : 0
    const audioSegmentCount = audioSegments.filter(s => s.isFinal).length

    if (results.length === 0 && audioSegmentCount === 0) {
      setAIStatus('off')
      setSummary({
        summarySource: 'local',
        totalCaptures: 0,
        slideCount: 0,
        duration: '0s',
        wordCount: 0,
        charCount: 0,
        avgConfidence: 0,
        languages: [],
        urls: [],
        keywords: [],
        slides: [],
        audioSegmentCount: 0,
        audioWordCount: 0,
        audioTranscript: '',
        fullText: 'No text was captured during this session.',
        inference: {
          contentType: 'general',
          contentTypeLabel: '📄 General Content',
          contentConfidence: 0,
          headings: [],
          actionItems: [],
          keySentences: [],
          topicClusters: [],
          narrative: 'No text was captured during this session.',
        },
      })
      return
    }

    const slides = buildSlides(results, audioSegments)
    const slideCount = slides.length

    // Use deduplicated text (best capture per slide) for the full text
    const ocrText = slides.map(s => s.text).join('\n\n')
    const allUrls = [...new Set(results.flatMap(r => r.urls))]
    const avgConfidence = results.length > 0
      ? results.reduce((sum, r) => sum + r.confidence, 0) / results.length
      : 0
    const languages = [...new Set(results.map(r => r.language).filter(l => l !== 'und'))]

    // Combine OCR and audio text for inference
    const fullText = audioTranscript.length > 0
      ? `${ocrText}\n\n--- Audio Transcript ---\n${audioTranscript}`
      : ocrText

    const wordCount = ocrText.split(/\s+/).filter(w => w.length > 0).length
    const charCount = ocrText.length

    const durationMs = sessionStart ? Date.now() - sessionStart : 0
    const duration = formatDuration(durationMs)

    const keywords = extractKeywords(fullText, 15)

    // Run text inferencing for intelligent insights (uses combined text)
    const inference = inferFromText(fullText, keywords, slideCount, wordCount + audioWordCount, duration)

    const localSummary: SessionSummary = {
      totalCaptures: results.length,
      slideCount,
      duration,
      wordCount,
      charCount,
      avgConfidence,
      languages,
      urls: allUrls,
      keywords,
      slides,
      audioSegmentCount,
      audioWordCount,
      audioTranscript,
      fullText,
      summarySource: 'local',
      inference,
    }

    // Show the instant local summary, then upgrade it with an AI summary
    // in the background (graceful no-op if the API is unavailable).
    setSummary(localSummary)
    void enrichWithAI(localSummary)
  }, [enrichWithAI])

  const loadSummary = useCallback((saved: SessionSummary) => {
    generationRef.current += 1
    setAIError(null)
    setAIStatus(saved.summarySource === 'ai' ? 'done' : 'off')
    setSummary(saved)
  }, [])

  const clearSummary = useCallback(() => {
    generationRef.current += 1
    setAIError(null)
    setAIStatus('off')
    setSummary(null)
  }, [])

  return {
    summary,
    aiStatus,
    aiError,
    generateSummary,
    loadSummary,
    clearSummary,
  }
}
