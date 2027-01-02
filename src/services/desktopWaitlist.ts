export const DESKTOP_WAITLIST_URL = 'https://deckjot-desktop.apps.grok.bot'

const STORAGE_KEY = 'st-desktop-waitlist-dismissed'

export function isDesktopWaitlistDismissed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function dismissDesktopWaitlist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, 'true')
  } catch {
    // Storage unavailable — dismissal lasts for this page only
  }
}
