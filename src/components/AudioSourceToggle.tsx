import { AUDIO_SOURCES, type AudioSource } from '../services/audioSource'

interface AudioSourceToggleProps {
  source: AudioSource
  onChange: (source: AudioSource) => void
  disabled?: boolean
}

export function AudioSourceToggle({ source, onChange, disabled = false }: AudioSourceToggleProps) {
  return (
    <div
      className={`mode-toggle audio-source-toggle ${disabled ? 'mode-toggle-disabled' : ''}`}
      role="group"
      aria-label="Speech source"
    >
      {AUDIO_SOURCES.map(option => (
        <button
          key={option.id}
          type="button"
          className={`mode-toggle-btn ${source === option.id ? 'active' : ''}`}
          onClick={() => onChange(option.id)}
          disabled={disabled}
          title={option.hint}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
