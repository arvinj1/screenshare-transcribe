import { useRef, useCallback, useEffect, useState } from 'react'
import { Header } from './components/Header'
import { MainLayout } from './components/MainLayout'
import { SummaryView } from './components/SummaryView'
import { SessionHistory } from './components/SessionHistory'
import { IntroPanel } from './components/IntroPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { DesktopWaitlistBanner } from './components/DesktopWaitlistBanner'
import { useScreenCapture } from './hooks/useScreenCapture'
import { useOCR } from './hooks/useOCR'
import { useFrameExtractor } from './hooks/useFrameExtractor'
import { useSummary } from './hooks/useSummary'
import { useAudioCapture } from './hooks/useAudioCapture'
import { useTabAudioCapture } from './hooks/useTabAudioCapture'
import { useSessionHistory } from './hooks/useSessionHistory'
import { loadAISettings, saveAISettings, forgetApiKey, type AISettings } from './services/aiSettings'
import {
  loadAudioSource,
  missingDisplayAudioMessage,
  needsDisplayAudio,
  needsMic,
  saveAudioSource,
  type AudioSource,
} from './services/audioSource'
import { getWhisperClient } from './services/whisperClient'
import { isDuplicateAcrossSources } from './services/transcriptText'
import { SessionTranscript } from './services/sessionTranscript'
import { dismissDesktopWaitlist, isDesktopWaitlistDismissed } from './services/desktopWaitlist'
import type { AppMode, AudioSegment, SavedSession } from './types'

const LONG_SESSION_WARNING_MS = 30 * 60 * 1000

function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [videoReady, setVideoReady] = useState(false)
  const [audioSegments, setAudioSegments] = useState<AudioSegment[]>([])
  const [mode, setMode] = useState<AppMode>('screen-ocr')
  const [audioSource, setAudioSource] = useState<AudioSource>(loadAudioSource)
  const [isRecordingAudio, setIsRecordingAudio] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [aiSettings, setAISettings] = useState<AISettings>(loadAISettings)
  const [longSession, setLongSession] = useState(false)
  const [waitlistDismissed, setWaitlistDismissed] = useState(isDesktopWaitlistDismissed)
  const [viewingSaved, setViewingSaved] = useState<SavedSession | null>(null)
  const audioOnlyStartRef = useRef<number | null>(null)
  const summaryHandledRef = useRef(false)
  const prevSharingRef = useRef(false)
  const sessionSavedRef = useRef(false)
  const audioSegmentsRef = useRef<AudioSegment[]>([])
  const sessionTranscriptRef = useRef(new SessionTranscript())

  const { mediaStream, isSharing, hasDisplayAudio, error, startCapture, stopCapture } = useScreenCapture()
  const { results, isProcessing, slideCount, sessionStart, processFrame, clearResults } = useOCR()
  const { summary, aiStatus, aiError, generateSummary, loadSummary, clearSummary } = useSummary(aiSettings)
  const { isListening: micListening, audioError, startAudio, stopAudio } = useAudioCapture()
  const {
    isListening: tabListening,
    modelStatus,
    modelProgress,
    modelProgressFile,
    tabAudioError,
    startTabAudio,
    stopTabAudio,
  } = useTabAudioCapture()
  const { sessions, storageError, saveSession, renameSession, deleteSession } = useSessionHistory()

  const isActive = isSharing || isRecordingAudio
  const isListening = micListening || tabListening
  // Explain the app on the page itself until there's something to show
  const showIntro = !isActive && results.length === 0 && audioSegments.length === 0
  const captureTabAudio = mode === 'screen-ocr' && needsDisplayAudio(audioSource)
  const missingTabAudio = isSharing && captureTabAudio && !hasDisplayAudio
  const combinedAudioError = audioError || tabAudioError

  const rememberSegment = useCallback((segment: AudioSegment) => {
    if (!segment.isFinal) return
    setAudioSegments(prev => {
      if (isDuplicateAcrossSources(prev, segment)) return prev
      const next = [...prev, segment]
      audioSegmentsRef.current = next
      return next
    })
  }, [])

  const rememberSegmentForSession = useCallback((generation: number) => {
    return (segment: AudioSegment) => {
      if (sessionTranscriptRef.current.accept(generation, segment) === null) return
      rememberSegment(segment)
    }
  }, [rememberSegment])

  const handleAudioSourceChange = useCallback((source: AudioSource) => {
    setAudioSource(source)
    saveAudioSource(source)
    if (needsDisplayAudio(source)) {
      void getWhisperClient().load().catch(() => {
        // The capture path surfaces the load error if the user starts a session
      })
    }
  }, [])

  // Get video element reference from DOM after render and wait for it to be ready
  useEffect(() => {
    if (mediaStream && isSharing) {
      const video = document.querySelector('.video-preview') as HTMLVideoElement
      if (video) {
        videoRef.current = video

        const handleCanPlay = () => {
          setVideoReady(true)
        }

        video.addEventListener('canplay', handleCanPlay)

        return () => {
          video.removeEventListener('canplay', handleCanPlay)
        }
      }
    } else {
      videoRef.current = null
      setVideoReady(false)
    }
  }, [mediaStream, isSharing])

  useFrameExtractor(videoReady ? videoRef.current : null, isSharing, {
    intervalMs: 3000,
    onFrame: processFrame,
    isBusy: isProcessing,
  })

  // If the share's audio track ends while video continues, stop tab transcription.
  useEffect(() => {
    if (isSharing && captureTabAudio && !hasDisplayAudio) {
      void stopTabAudio()
    }
  }, [isSharing, captureTabAudio, hasDisplayAudio, stopTabAudio])

  // Start the chosen speech source when screen sharing starts (screen-ocr mode only)
  useEffect(() => {
    if (isSharing && mode === 'screen-ocr') {
      const onSegment = rememberSegmentForSession(sessionTranscriptRef.current.current())
      if (needsMic(audioSource)) {
        startAudio(onSegment)
      }
      if (needsDisplayAudio(audioSource) && mediaStream) {
        void startTabAudio(mediaStream, onSegment)
      }
    }
    return () => {
      if (mode === 'screen-ocr') {
        stopAudio()
        void stopTabAudio()
      }
    }
  }, [isSharing, mode, audioSource, mediaStream, startAudio, stopAudio, startTabAudio, stopTabAudio, rememberSegmentForSession])

  // If sharing ends from the browser's own "Stop sharing" control (not our
  // button), still finish the session: stop audio and generate the summary.
  useEffect(() => {
    if (prevSharingRef.current && !isSharing && mode === 'screen-ocr' && !summaryHandledRef.current) {
      summaryHandledRef.current = true
      stopAudio()
      void (async () => {
        await stopTabAudio()
        const segments = audioSegmentsRef.current
        if (results.length > 0 || segments.some(s => s.isFinal)) {
          generateSummary(results, sessionStart, segments)
        }
      })()
    }
    prevSharingRef.current = isSharing
  }, [isSharing, mode, results, sessionStart, generateSummary, stopAudio, stopTabAudio])

  // Long-session warning (client-side OCR gets heavy over time)
  useEffect(() => {
    if (!isActive) {
      setLongSession(false)
      return
    }
    const timer = window.setTimeout(() => setLongSession(true), LONG_SESSION_WARNING_MS)
    return () => window.clearTimeout(timer)
  }, [isActive])

  // Auto-save the session once the summary has settled (AI done/failed/off)
  useEffect(() => {
    if (!summary || viewingSaved || sessionSavedRef.current) return
    if (summary.totalCaptures === 0 && summary.audioSegmentCount === 0) return
    if (aiStatus === 'loading') return
    sessionSavedRef.current = true
    void saveSession(summary)
  }, [summary, aiStatus, viewingSaved, saveSession])

  // Audio-only mode: start recording
  const handleStartAudioOnly = useCallback(() => {
    audioOnlyStartRef.current = Date.now()
    sessionSavedRef.current = false
    const generation = sessionTranscriptRef.current.start()
    audioSegmentsRef.current = []
    setAudioSegments([])
    setIsRecordingAudio(true)
    startAudio(rememberSegmentForSession(generation))
  }, [startAudio, rememberSegmentForSession])

  // Audio-only mode: stop recording
  const handleStopAudioOnly = useCallback(() => {
    generateSummary([], audioOnlyStartRef.current, audioSegmentsRef.current)
    stopAudio()
    setIsRecordingAudio(false)
    audioOnlyStartRef.current = null
  }, [generateSummary, stopAudio])

  // Screen-ocr mode: start sharing
  const handleStartSharing = useCallback(() => {
    void (async () => {
      // Finish the previous tab-audio flush before clearing the transcript,
      // otherwise a late line from that session lands in the new one.
      await stopTabAudio()
      sessionTranscriptRef.current.start()
      summaryHandledRef.current = false
      sessionSavedRef.current = false
      audioSegmentsRef.current = []
      setAudioSegments([])
      await startCapture({ captureAudio: needsDisplayAudio(audioSource) })
    })()
  }, [startCapture, stopTabAudio, audioSource])

  // Screen-ocr mode: stop sharing
  const handleStop = useCallback(() => {
    summaryHandledRef.current = true
    stopAudio()
    void (async () => {
      await stopTabAudio()
      generateSummary(results, sessionStart, audioSegmentsRef.current)
      stopCapture()
    })()
  }, [generateSummary, results, sessionStart, stopAudio, stopTabAudio, stopCapture])

  const handleDismissSummary = useCallback(() => {
    clearSummary()
    if (viewingSaved) {
      setViewingSaved(null)
    } else {
      clearResults()
      audioSegmentsRef.current = []
      setAudioSegments([])
    }
  }, [clearSummary, clearResults, viewingSaved])

  const handleOpenSession = useCallback((session: SavedSession) => {
    setViewingSaved(session)
    loadSummary(session.summary)
    setHistoryOpen(false)
  }, [loadSummary])

  const handleSaveSettings = useCallback((next: AISettings) => {
    saveAISettings(next)
    setAISettings(next)
  }, [])

  const handleForgetKey = useCallback(() => {
    forgetApiKey()
    setAISettings(prev => ({ ...prev, apiKey: '' }))
  }, [])

  const handleDismissWaitlist = useCallback(() => {
    dismissDesktopWaitlist()
    setWaitlistDismissed(true)
  }, [])

  // Dispatch start/stop based on mode
  const handleStart = mode === 'audio-only' ? handleStartAudioOnly : handleStartSharing
  const handleStopDispatch = mode === 'audio-only' ? handleStopAudioOnly : handleStop

  return (
    <div className="app">
      <Header
        mode={mode}
        onModeChange={setMode}
        audioSource={audioSource}
        onAudioSourceChange={handleAudioSourceChange}
        isActive={isActive}
        isSharing={isSharing}
        slideCount={slideCount}
        isListening={isListening}
        audioError={combinedAudioError}
        isProcessing={isProcessing}
        aiSettings={aiSettings}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
        onStart={handleStart}
        onStop={handleStopDispatch}
      />

      {!waitlistDismissed && !isActive && (
        <DesktopWaitlistBanner onDismiss={handleDismissWaitlist} />
      )}

      {error && (
        <div className="error-banner">
          {error}
        </div>
      )}

      {missingTabAudio && (
        <div className="warning-banner">
          {missingDisplayAudioMessage(audioSource)}
        </div>
      )}

      {isSharing && captureTabAudio && hasDisplayAudio && modelStatus === 'loading' && (
        <div className="warning-banner">
          Downloading the on-device speech model{modelProgress > 0 ? ` (${Math.round(modelProgress)}%)` : ''}{modelProgressFile ? ` · ${modelProgressFile}` : ''}… Tab audio is being captured and will be transcribed when the model is ready.
        </div>
      )}

      {longSession && (
        <div className="warning-banner">
          This session has been running for over 30 minutes — client-side OCR can get heavy. Consider stopping to generate a summary, then starting a fresh session.
        </div>
      )}

      {showIntro ? (
        <IntroPanel
          mode={mode}
          audioSource={audioSource}
          onAudioSourceChange={handleAudioSourceChange}
          aiSettings={aiSettings}
          onStart={handleStart}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <MainLayout
          mode={mode}
          isActive={isActive}
          mediaStream={mediaStream}
          ocrResults={results}
          audioSegments={audioSegments}
          isProcessing={isProcessing}
        />
      )}

      <SummaryView
        summary={summary}
        aiStatus={aiStatus}
        aiError={aiError}
        onOpenSettings={() => setSettingsOpen(true)}
        onDismiss={handleDismissSummary}
      />

      {historyOpen && (
        <SessionHistory
          sessions={sessions}
          storageError={storageError}
          onClose={() => setHistoryOpen(false)}
          onOpenSession={handleOpenSession}
          onRename={renameSession}
          onDelete={deleteSession}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          settings={aiSettings}
          onSave={handleSaveSettings}
          onForgetKey={handleForgetKey}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  )
}

export default App
