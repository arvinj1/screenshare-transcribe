import { useState } from 'react'
import type { AppMode, AudioSource } from '../types'
import { isClaudeReady, maskKey, modelLabel, type AISettings } from '../services/aiSettings'
import { detectSupport, startBlockedReason } from '../services/browserSupport'
import { needsDisplayAudio, needsMic } from '../services/audioSource'
import { AudioSourceToggle } from './AudioSourceToggle'

const DETAILS_KEY = 'st-intro-details-hidden'

function readDetailsHidden(): boolean {
  try {
    return localStorage.getItem(DETAILS_KEY) === 'true'
  } catch {
    return false
  }
}

function writeDetailsHidden(hidden: boolean): void {
  try {
    localStorage.setItem(DETAILS_KEY, String(hidden))
  } catch {
    // Storage unavailable — preference lasts for this page only
  }
}

interface IntroPanelProps {
  mode: AppMode
  audioSource: AudioSource
  onAudioSourceChange: (source: AudioSource) => void
  aiSettings: AISettings
  onStart: () => void
  onOpenSettings: () => void
}

export function IntroPanel({ mode, audioSource, onAudioSourceChange, aiSettings, onStart, onOpenSettings }: IntroPanelProps) {
  const [detailsHidden, setDetailsHidden] = useState(readDetailsHidden)
  const [support] = useState(detectSupport)
  const audioOnly = mode === 'audio-only'
  const claude = isClaudeReady(aiSettings)
  const blockedReason = startBlockedReason(mode, support)
  // Screen mode still works without speech, just with no transcript
  const speechWarning = !audioOnly && support.screenCapture && needsMic(audioSource) && !support.speech
  const tabAudio = !audioOnly && needsDisplayAudio(audioSource)

  const toggleDetails = () => {
    setDetailsHidden(prev => {
      writeDetailsHidden(!prev)
      return !prev
    })
  }

  const steps = audioOnly
    ? [
        { title: 'Start recording', body: 'Allow the microphone when your browser asks.' },
        { title: 'Talk', body: 'Speech is transcribed as you go.' },
        { title: 'Stop', body: 'Get a summary and transcript. Every session is saved to History.' },
      ]
    : [
        {
          title: 'Start sharing',
          body: tabAudio
            ? 'Pick the browser tab with your slides or call, and tick “Also share tab audio”.'
            : 'Pick the browser tab with your slides or call. Allow the microphone too.',
        },
        { title: 'Present or watch', body: 'Slide text and speech appear live, grouped by slide.' },
        { title: 'Stop', body: 'Get a summary, a slide-by-slide timeline and the transcript. Saved to History.' },
      ]

  return (
    <section className="intro-panel" aria-labelledby="intro-title">
      <div className="intro-hero">
        <h2 id="intro-title">
          {audioOnly ? 'Turn a conversation into notes' : 'Turn a screen share into notes'}
        </h2>
        <p className="intro-lede">
          {audioOnly
            ? 'Records what’s said and writes a summary with key points and action items.'
            : 'Reads the text on your slides, transcribes what’s said, and writes a summary with key points and action items.'}
        </p>
      </div>

      <ol className="intro-steps">
        {steps.map((step, i) => (
          <li key={step.title} className="intro-step">
            <span className="intro-step-number">{i + 1}</span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {(blockedReason || speechWarning) && (
        <div className="intro-notice" role="note">
          {blockedReason && <p>{blockedReason}</p>}
          {speechWarning && <p>This browser has no speech recognition, so you’ll get slide text without a transcript. Chrome or Edge work best.</p>}
        </div>
      )}

      {!audioOnly && (
        <div className="intro-audio-source">
          <span className="intro-summary-label">Speech from:</span>
          <AudioSourceToggle source={audioSource} onChange={onAudioSourceChange} />
          <p className="intro-audio-hint">
            {audioSource === 'mic' && 'Uses your microphone, same as before.'}
            {audioSource === 'tab' && 'Transcribes the shared tab on this device. Tick “Also share tab audio” in the picker.'}
            {audioSource === 'both' && 'Microphone plus the shared tab. Tick “Also share tab audio” to capture a remote speaker.'}
          </p>
        </div>
      )}

      <div className="intro-actions">
        <button className="btn btn-start intro-start" onClick={onStart} disabled={blockedReason !== null}>
          {audioOnly ? 'Start Recording' : 'Start Sharing'}
        </button>
        <div className="intro-summary-mode">
          <span className="intro-summary-label">Summaries:</span>{' '}
          {claude ? (
            <span>{modelLabel(aiSettings.model)} with your key <code>{maskKey(aiSettings.apiKey)}</code></span>
          ) : aiSettings.mode === 'claude' ? (
            <span>on this device (no API key added yet)</span>
          ) : (
            <span>on this device</span>
          )}{' '}
          <button className="settings-link" onClick={onOpenSettings}>
            {claude ? 'Change' : 'Use Claude for clearer summaries'}
          </button>
        </div>
      </div>

      <button className="settings-link intro-details-toggle" onClick={toggleDetails} aria-expanded={!detailsHidden}>
        {detailsHidden ? 'Show tips and privacy' : 'Hide tips and privacy'}
      </button>

      {!detailsHidden && (
        <div className="intro-details">
          <div className="intro-card">
            <h3>Tips for good results</h3>
            <ul>
              {!audioOnly && (
                <li><strong>Share a tab, not a window.</strong> Windows and screens include toolbars and menus that come out as garbled text.</li>
              )}
              {!audioOnly && <li><strong>Bigger text reads better.</strong> Present full screen or zoom in.</li>}
              {audioOnly ? (
                <li><strong>Quiet room?</strong> Audio Only uses your microphone, so background noise can show up in the transcript.</li>
              ) : (
                <li><strong>Remote speaker?</strong> Choose <strong>Tab audio</strong> or <strong>Both</strong>, then tick “Also share tab audio” in the share picker. Headphones are fine.</li>
              )}
              <li><strong>Long session?</strong> Everything is kept, but after 30 minutes consider stopping and starting fresh.</li>
            </ul>
          </div>
          <div className="intro-card">
            <h3>Privacy: what stays on your device, and what doesn’t</h3>
            <ul>
              <li><strong>Your screen never leaves this browser.</strong> Slide text is read here, on your computer.</li>
              <li><strong>Sessions are saved in this browser</strong> only. Open History to search, rename, export or delete them.</li>
              <li><strong>Microphone speech:</strong> Chrome and Edge send microphone audio to their own speech service to transcribe it.</li>
              <li><strong>Tab audio:</strong> Transcribed on this device with a Whisper model. The first use downloads the model; the audio itself is not uploaded.</li>
              <li>
                <strong>Claude is optional.</strong> When a key is set, new slide text and transcript are sent to
                Anthropic during the session to update the mind map, and the session text is sent again at the end for the summary.
              </li>
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}
