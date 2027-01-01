/**
 * Speech-source choice for Screen+OCR sessions.
 *
 * Mic uses the existing Web Speech API path. Tab audio is captured from the
 * shared display and transcribed on-device. Both runs the two in parallel.
 */

export type AudioSource = 'mic' | 'tab' | 'both'

export const AUDIO_SOURCES: { id: AudioSource; label: string; hint: string }[] = [
  { id: 'mic', label: 'Mic', hint: 'Transcribe your microphone (current default).' },
  { id: 'tab', label: 'Tab audio', hint: 'Transcribe the shared tab or screen on this device.' },
  { id: 'both', label: 'Both', hint: 'Microphone plus the shared tab or screen.' },
]

const STORAGE_KEY = 'st-audio-source'

export function isAudioSource(value: unknown): value is AudioSource {
  return value === 'mic' || value === 'tab' || value === 'both'
}

export function needsMic(source: AudioSource): boolean {
  return source === 'mic' || source === 'both'
}

export function needsDisplayAudio(source: AudioSource): boolean {
  return source === 'tab' || source === 'both'
}

export function loadAudioSource(): AudioSource {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return isAudioSource(stored) ? stored : 'mic'
  } catch {
    return 'mic'
  }
}

export function saveAudioSource(source: AudioSource): void {
  try {
    localStorage.setItem(STORAGE_KEY, source)
  } catch {
    // Storage unavailable — choice lasts for this page only
  }
}

/** Constraints for getDisplayMedia. Audio is requested only when tab capture is on. */
export function displayMediaOptions(captureAudio: boolean): DisplayMediaStreamOptions {
  const options: DisplayMediaStreamOptions & {
    selfBrowserSurface?: string
    systemAudio?: string
    windowAudio?: string
  } = {
    video: {
      displaySurface: 'browser',
    },
    audio: captureAudio
      ? ({
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          suppressLocalAudioPlayback: false,
        } as MediaTrackConstraints)
      : false,
    selfBrowserSurface: 'exclude',
  }
  if (captureAudio) {
    // Offer system / window audio when the user shares a screen or window.
    options.systemAudio = 'include'
    options.windowAudio = 'system'
  }
  return options as DisplayMediaStreamOptions
}

export function streamHasAudio(stream: MediaStream | null | undefined): boolean {
  return Boolean(stream?.getAudioTracks().some(track => track.readyState !== 'ended'))
}

/**
 * Retry video-only capture only when the browser rejected the audio constraint.
 * A cancelled or denied picker must not open a second time.
 */
export function shouldRetryDisplayMediaWithoutAudio(error: unknown): boolean {
  const name = error instanceof Error ? error.name : ''
  return name === 'NotSupportedError' || name === 'OverconstrainedError' || name === 'TypeError'
}

export const NO_TAB_AUDIO_MESSAGE =
  'This share has no audio. In the share picker, tick “Also share tab audio” (or “Share system audio”), then start sharing again. Slide capture is still running.'

export const NO_TAB_AUDIO_BOTH_MESSAGE =
  'This share has no tab audio, so only the microphone is being transcribed. Next time, tick “Also share tab audio” in the picker to capture the remote speaker.'

export function missingDisplayAudioMessage(source: AudioSource): string {
  return source === 'both' ? NO_TAB_AUDIO_BOTH_MESSAGE : NO_TAB_AUDIO_MESSAGE
}
