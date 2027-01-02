/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from 'vitest'
import { dismissDesktopWaitlist, isDesktopWaitlistDismissed } from './desktopWaitlist'

describe('desktopWaitlist', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('remembers a dismissal in localStorage', () => {
    expect(isDesktopWaitlistDismissed()).toBe(false)
    dismissDesktopWaitlist()
    expect(isDesktopWaitlistDismissed()).toBe(true)
    expect(localStorage.getItem('st-desktop-waitlist-dismissed')).toBe('true')
  })
})
