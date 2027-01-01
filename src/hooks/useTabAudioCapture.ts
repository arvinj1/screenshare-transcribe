import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioSegment } from '../types'
import { WHISPER_SAMPLE_RATE, StreamingResampler, padToLength } from '../services/pcmAudio'
import { SpeechChunker, type SpeechChunk } from '../services/speechChunker'
import { cleanTranscriptText, isLikelySilenceHallucination } from '../services/transcriptText'
import { disposeWhisperClient, getWhisperClient, waitForQueue, type WhisperStatus } from '../services/whisperClient'
import { streamHasAudio } from '../services/audioSource'
import { SegmentSink } from '../services/segmentSink'

const MAX_QUEUED_CHUNKS = 3

interface UseTabAudioCaptureReturn {
  isListening: boolean
  hasDisplayAudio: boolean
  modelStatus: WhisperStatus
  modelProgress: number
  modelProgressFile: string | null
  tabAudioError: string | null
  startTabAudio: (stream: MediaStream, onSegment: (segment: AudioSegment) => void) => Promise<void>
  stopTabAudio: () => Promise<void>
}

export function useTabAudioCapture(): UseTabAudioCaptureReturn {
  const [isListening, setIsListening] = useState(false)
  const [hasDisplayAudio, setHasDisplayAudio] = useState(false)
  const [modelStatus, setModelStatus] = useState<WhisperStatus>('idle')
  const [modelProgress, setModelProgress] = useState(0)
  const [modelProgressFile, setModelProgressFile] = useState<string | null>(null)
  const [tabAudioError, setTabAudioError] = useState<string | null>(null)

  const sinkRef = useRef(new SegmentSink())
  const generationRef = useRef(0)
  const audioContextRef = useRef<AudioContext | null>(null)
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const workletRef = useRef<AudioWorkletNode | null>(null)
  const muteRef = useRef<GainNode | null>(null)
  const chunkerRef = useRef<SpeechChunker | null>(null)
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const queuedRef = useRef(0)
  const runningRef = useRef(false)
  const stopChainRef = useRef<Promise<void>>(Promise.resolve())
  const enqueueRef = useRef<(chunk: SpeechChunk, generation: number) => void>(() => {})

  useEffect(() => {
    const client = getWhisperClient()
    const sync = () => {
      setModelStatus(client.getStatus())
      setModelProgress(client.getProgress())
      setModelProgressFile(client.getProgressFile())
    }
    sync()
    return client.subscribe(sync)
  }, [])

  const enqueueChunk = (chunk: SpeechChunk, generation: number) => {
    if (queuedRef.current >= MAX_QUEUED_CHUNKS) {
      setTabAudioError('Tab audio transcription is behind, so some speech was skipped.')
      return
    }
    queuedRef.current += 1
    queueRef.current = queueRef.current.then(async () => {
      try {
        if (!sinkRef.current.isCurrent(generation)) return
        const padded = padToLength(chunk.samples, WHISPER_SAMPLE_RATE)
        const result = await getWhisperClient().transcribe(padded)
        if (!sinkRef.current.isCurrent(generation)) return
        const pieces = result.chunks.length > 0
          ? result.chunks
          : [{ text: result.text, timestamp: [0, chunk.samples.length / WHISPER_SAMPLE_RATE] as [number, number] }]

        let emitted = false
        for (const piece of pieces) {
          const text = cleanTranscriptText(piece.text)
          if (!text || isLikelySilenceHallucination(text, chunk.rms)) continue
          const offsetMs = Math.max(0, (piece.timestamp?.[0] ?? 0) * 1000)
          sinkRef.current.emit(generation, {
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
            sinkRef.current.emit(generation, {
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
        if (message !== 'Transcription cancelled' && sinkRef.current.isCurrent(generation)) {
          setTabAudioError(message)
        }
      } finally {
        queuedRef.current = Math.max(0, queuedRef.current - 1)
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
    await stopChainRef.current
    setTabAudioError(null)

    if (!streamHasAudio(stream)) {
      setHasDisplayAudio(false)
      setIsListening(false)
      return
    }

    const generation = sinkRef.current.begin(onSegment)
    generationRef.current = generation
    setHasDisplayAudio(true)
    runningRef.current = true

    const origin = Date.now()
    let samplesSeen = 0
    chunkerRef.current = new SpeechChunker({
      now: () => origin + (samplesSeen / WHISPER_SAMPLE_RATE) * 1000,
    })

    void getWhisperClient().load().catch(err => {
      if (!sinkRef.current.isCurrent(generation)) return
      const message = err instanceof Error ? err.message : 'Could not load the on-device speech model'
      if (message !== 'Transcription cancelled') setTabAudioError(message)
    })

    try {
      if (audioContextRef.current) await teardownGraph()
      if (!sinkRef.current.isCurrent(generation) || !runningRef.current) return

      const context = new AudioContext()
      audioContextRef.current = context
      if (context.state === 'suspended') await context.resume()
      if (!sinkRef.current.isCurrent(generation) || !runningRef.current) {
        await teardownGraph()
        return
      }

      await context.audioWorklet.addModule(new URL('../worklets/pcm-capture-processor.js', import.meta.url))
      if (!sinkRef.current.isCurrent(generation) || !runningRef.current) {
        await teardownGraph()
        return
      }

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

      const resampler = new StreamingResampler(context.sampleRate, WHISPER_SAMPLE_RATE)
      worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (!runningRef.current || !chunkerRef.current || !sinkRef.current.isCurrent(generation)) return
        const mono = event.data
        if (!(mono instanceof Float32Array) || mono.length === 0) return
        const resampled = resampler.push(mono)
        if (resampled.length === 0) return
        samplesSeen += resampled.length
        const chunks = chunkerRef.current.push(resampled)
        for (const chunk of chunks) enqueueRef.current(chunk, generation)
      }

      setIsListening(true)
    } catch (err) {
      if (!sinkRef.current.isCurrent(generation) || !runningRef.current) {
        await teardownGraph()
        return
      }
      const message = err instanceof Error ? err.message : 'Could not capture tab audio'
      setTabAudioError(message)
      runningRef.current = false
      await teardownGraph()
    }
  }, [teardownGraph])

  const stopTabAudio = useCallback(() => {
    const generation = generationRef.current
    const run = (async () => {
      runningRef.current = false
      const leftover = chunkerRef.current?.flush() ?? null
      chunkerRef.current = null
      if (leftover) enqueueRef.current(leftover, generation)
      await teardownGraph()
      await waitForQueue(queueRef.current)
      if (sinkRef.current.end(generation)) {
        setIsListening(false)
        disposeWhisperClient()
      }
    })()
    stopChainRef.current = run
    return run
  }, [teardownGraph])

  useEffect(() => {
    return () => {
      void stopTabAudio()
    }
  }, [stopTabAudio])

  return {
    isListening,
    hasDisplayAudio,
    modelStatus,
    modelProgress,
    modelProgressFile,
    tabAudioError,
    startTabAudio,
    stopTabAudio,
  }
}
