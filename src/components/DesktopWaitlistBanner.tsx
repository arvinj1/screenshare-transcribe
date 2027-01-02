import { DESKTOP_WAITLIST_URL } from '../services/desktopWaitlist'

interface DesktopWaitlistBannerProps {
  onDismiss: () => void
}

export function DesktopWaitlistBanner({ onDismiss }: DesktopWaitlistBannerProps) {
  return (
    <div className="desktop-waitlist-banner" role="region" aria-label="DeckJot Desktop waitlist">
      <p>
        DeckJot Desktop is coming: capture Zoom, Teams and Meet with no bot, and get your meeting as a deck plus transcript.{' '}
        <a href={DESKTOP_WAITLIST_URL} target="_blank" rel="noreferrer">
          Join the waitlist
        </a>
      </p>
      <button type="button" className="desktop-waitlist-dismiss" onClick={onDismiss} aria-label="Dismiss DeckJot Desktop waitlist">
        Dismiss
      </button>
    </div>
  )
}
