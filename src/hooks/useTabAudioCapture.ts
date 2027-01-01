import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioSegment } from '../types'
import { WHISPER_SAMPLE_RATE, padToLength, resampleLinear } from '../services/pcmAudio'
import { SpeechChunker, type SpeechChunk } from '../services/speechChunker'
import { cleanTranscriptText, isLikelySilenceHallucination } from '../services/transcriptText'
import { getWhisperClient, type WhisperStatus } from '../services/whisperClient'
import { streamHasAudio } from '../services/audioSource'

interface UseTabAudioCaptureReturn {
  isListening: boolean
  hasDisplayAudio: boolean
  modelStatus: WhisperStatus
  modelProgress: number
  tabAudioError: string | null
  startTabAudio: (stream: MediaStream, onSegment: (segment: AudioSegment) => void) => Promise<void>
  stopTabAudio: () => Promise<void>
}

export function useTabAudioCapture(): UseTabAudioCaptureReturn {
  const [isListening, setIsListening] = useState(false)
  const [hasDisplayAudio, setHasDisplayAudio] = useState(false)
  const [modelStatus, setModelStatus] = useState<WhisperStatus>('idle')
  const [modelProgress, setModelProgress] = useState(0)
  const [tabAudioError, setTabAudioError] = useState<string | null>(null)

  const onSegmentRef = useRef<((segment: AudioSegment) => void) | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const workletRef = useRef<AudioWorkletNode | null>(null)
  const muteRef = useRef<GainNode | null>(null)
  const chunkerRef = useRef<SpeechChunker | null>(null)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const runningRef = useRef(false)
  const enqueueRef = useRef<(chunk: SpeechChunk) => void>(() => {})

  useEffect(() => {
    const client = getWhisperClient()
    const sync = () => {
      setModelStatus(client.getStatus())
      setModelProgress(client.getProgress())
    }
    sync()
    return client.subscribe(sync)
  }, [])

  const enqueueChunk = (chunk: SpeechChunk) => {
    queueRef.current = queueRef.current.then(async () => {
      try {
        const padded = padToLength(chunk.samples, WHISPER_SAMPLE_RATE)
        const result = await getWhisperClient().transcribe(padded)
        const pieces = result.chunks.length > 0
          ? result.chunks
          : [{ text: result.text, timestamp: [0, chunk.samples.length / WHISPER_SAMPLE_RATE] as [number, number] }]

        let emitted = false
        for (const piece of pieces) {
          const text = cleanTranscriptText(piece.text)
          if (!text || isLikelySilenceHallucination(text, chunk.rms)) continue
          const offsetMs = Math.max(0, (piece.timestamp?.[0] ?? 0) * 1000)
          onSegmentRef.current?.({
            id: crypto.randomUUID(),
            timestamp: Math.round(chunk.startedAt + offsetMs),
            text,
            isFinal: true,
            confidence: 0,
            source: 'tab',
          })
          emitted = true
        }
        if (!emitted) {
          const fallback = cleanTranscriptText(result.text)
          if (fallback && !isLikelySilenceHallucination(fallback, chunk.rms)) {
            onSegmentRef.current?.({
              id: crypto.randomUUID(),
              timestamp: Math.round(chunk.startedAt),
              text: fallback,
              isFinal: true,
              confidence: 0,
              source: 'tab',
            })
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Tab audio transcription failed'
        if (message !== 'Transcription cancelled') {
          setTabAudioError(message)
        }
      }
    })
  }
  enqueueRef.current = enqueueChunk

  const teardownGraph = useCallback(async () => {
    workletRef.current?.port.close()
    workletRef.current?.disconnect()
    sourceRef.current?.disconnect()
    muteRef.current?.disconnect()
    workletRef.current = null
    sourceRef.current = null
    muteRef.current = null
    if (audioContextRef.current) {
      try {
        await audioContextRef.current.close()
      } catch {
        // Already closed
      }
      audioContextRef.current = null
    }
  }, [])

  const startTabAudio = useCallback(async (stream: MediaStream, onSegment: (segment: AudioSegment) => void) => {
    setTabAudioError(null)
    onSegmentRef.current = onSegment

    if (!streamHasAudio(stream)) {
      setHasDisplayAudio(false)
      setIsListening(false)
      return
    }

    setHasDisplayAudio(true)
    runningRef.current = true
    chunkerRef.current = new SpeechChunker()

    // Capture immediately so the first seconds aren't lost while the model downloads.
    void getWhisperClient().load().catch(err => {
      const message = err instanceof Error ? err.message : 'Could not load the on-device speech model'
      setTabAudioError(message)
    })

    try {
      if (audioContextRef.current) await teardownGraph()

      const context = new AudioContext()
      audioContextRef.current = context
      if (context.state === 'suspended') await context.resume()

      await context.audioWorklet.addModule(new URL('../worklets/pcm-capture-processor.js', import.meta.url))

      const source = context.createMediaStreamSource(stream)
      const worklet = new AudioWorkletNode(context, 'pcm-capture')
      const mute = context.createGain()
      mute.gain.value = 0

      source.connect(worklet)
      worklet.connect(mute)
      mute.connect(context.destination)

      sourceRef.current = source
      workletRef.current = worklet
      muteRef.current = mute

      const inputRate = context.sampleRate
      worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (!runningRef.current || !chunkerRef.current) return
        const mono = event.data
        if (!(mono instanceof Float32Array) || mono.length === 0) return
        const resampled = resampleLinear(mono, inputRate, WHISPER_SAMPLE_RATE)
        const chunks = chunkerRef.current.push(resampled)
        for (const chunk of chunks) enqueueRef.current(chunk)
      }

      setIsListening(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not capture tab audio'
      setTabAudioError(message)
      runningRef.current = false
      await teardownGraph()
    }
  }, [teardownGraph])

  const stopTabAudio = useCallback(async () => {
    runningRef.current = false
    const leftover = chunkerRef.current?.flush() ?? null
    chunkerRef.current = null
    if (leftover) enqueueRef.current(leftover)
    await teardownGraph()
    try {
      await queueRef.current
    } catch {
      // Individual chunk errors are already surfaced
    }
    onSegmentRef.current = null
    setIsListening(false)
  }, [teardownGraph])

  return {
    isListening,
    hasDisplayAudio,
    modelStatus,
    modelProgress,
    tabAudioError,
    startTabAudio,
    stopTabAudio,
  }
}
