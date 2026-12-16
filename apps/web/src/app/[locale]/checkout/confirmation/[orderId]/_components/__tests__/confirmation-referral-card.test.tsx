import { describe, it, expect, vi, beforeEach } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '@/test-utils'
import { ConfirmationReferralCard } from '../confirmation-referral-card'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

const clipboardWriteMock = vi.fn()
const shareMock = vi.fn()

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/checkout/confirmation')
  await $allureSubSuite('referral-card')
  await $allureSeverity('normal')
})

describe('ConfirmationReferralCard', () => {
  beforeEach(() => {
    clipboardWriteMock.mockReset()
    shareMock.mockReset()
  })

  // userEvent.setup() installs its own clipboard emulation, which clobbers a
  // navigator.clipboard stub set beforehand — so stub clipboard/share AFTER
  // calling setup(), not in beforeEach.
  function stubClipboard() {
    Object.defineProperty(global.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (text: string) => Promise.resolve(clipboardWriteMock(text)) },
    })
  }

  function stubShare(value: unknown) {
    Object.defineProperty(global.navigator, 'share', {
      configurable: true,
      value,
    })
  }

  it('shows the shared referral code', () => {
    render(<ConfirmationReferralCard />)
    expect(screen.getByLabelText(/referral code friend10/i)).toHaveTextContent('FRIEND10')
  })

  it('copies the code to clipboard when "Copy code" is clicked', async () => {
    const user = userEvent.setup()
    stubClipboard()
    stubShare(undefined)
    render(<ConfirmationReferralCard />)

    await user.click(screen.getByRole('button', { name: /copy code/i }))

    expect(clipboardWriteMock).toHaveBeenCalledWith('FRIEND10')
  })

  it('falls back to clipboard copy when the Web Share API is unavailable', async () => {
    const user = userEvent.setup()
    stubClipboard()
    stubShare(undefined)
    render(<ConfirmationReferralCard />)

    await user.click(screen.getByRole('button', { name: /^share$/i }))

    expect(clipboardWriteMock).toHaveBeenCalledWith('FRIEND10')
  })

  it('uses navigator.share when available', async () => {
    const user = userEvent.setup()
    stubClipboard()
    stubShare((...args: unknown[]) => Promise.resolve(shareMock(...args)))
    render(<ConfirmationReferralCard />)

    await user.click(screen.getByRole('button', { name: /^share$/i }))

    expect(shareMock).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining('FRIEND10') }),
    )
    expect(clipboardWriteMock).not.toHaveBeenCalled()
  })
})
