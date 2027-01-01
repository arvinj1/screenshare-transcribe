import { useState, useCallback, useRef } from 'react'
import { displayMediaOptions, shouldRetryDisplayMediaWithoutAudio, streamHasAudio } from '../services/audioSource'

interface StartCaptureOptions {
  captureAudio?: boolean
}

interface UseScreenCaptureReturn {
  mediaStream: MediaStream | null
  isSharing: boolean
  hasDisplayAudio: boolean
  error: string | null
  startCapture: (options?: StartCaptureOptions) => Promise<void>
  stopCapture: () => void
}

export function useScreenCapture(): UseScreenCaptureReturn {
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null)
  const [isSharing, setIsSharing] = useState(false)
  const [hasDisplayAudio, setHasDisplayAudio] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const startCapture = useCallback(async (options: StartCaptureOptions = {}) => {
    const captureAudio = Boolean(options.captureAudio)
    try {
      setError(null)

      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('Screen sharing is not supported in this browser')
      }

      // Open the picker on browser tabs: tab capture has no browser toolbars,
      // tab strip, or OS menu bar for OCR to misread. Users can still pick a
      // window or the whole screen. Hide this app's own tab from the list.
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getDisplayMedia(displayMediaOptions(captureAudio))
      } catch (err) {
        // Retry video-only only when the browser rejected the audio constraint.
        // Cancelling or denying the picker must not open it a second time.
        if (!captureAudio || !shouldRetryDisplayMediaWithoutAudio(err)) throw err
        stream = await navigator.mediaDevices.getDisplayMedia(displayMediaOptions(false))
      }

      streamRef.current = stream
      setMediaStream(stream)
      setHasDisplayAudio(streamHasAudio(stream))
      setIsSharing(true)

      const stopAll = () => {
        setIsSharing(false)
        setMediaStream(null)
        setHasDisplayAudio(false)
        streamRef.current = null
      }

      stream.getVideoTracks()[0].onended = stopAll
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          setHasDisplayAudio(streamHasAudio(streamRef.current))
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start screen capture'
      if (message.includes('Permission denied') || message.includes('NotAllowedError')) {
        setError('Screen sharing permission was denied')
      } else {
        setError(message)
      }
      setIsSharing(false)
      setMediaStream(null)
      setHasDisplayAudio(false)
    }
  }, [])

  const stopCapture = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }
    setMediaStream(null)
    setHasDisplayAudio(false)
    setIsSharing(false)
  }, [])

  return {
    mediaStream,
    isSharing,
    hasDisplayAudio,
    error,
    startCapture,
    stopCapture,
  }
}
