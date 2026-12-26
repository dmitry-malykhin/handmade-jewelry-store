import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@/test-utils'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test-utils/msw/server'
import {
  severity as $allureSeverity,
  subSuite as $allureSubSuite,
  suite as $allureSuite,
} from 'allure-js-commons'
import type { ActiveSession } from '@/lib/api/sessions'
import { ActiveSessionsCard } from '../active-sessions-card'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { accessToken: string | null }) => unknown) =>
    selector({ accessToken: 'test-access-token' }),
}))

import { toast } from 'sonner'

const SESSIONS_URL = 'http://localhost:4000/api/auth/sessions'
const CURRENT_SESSION_ID = '11111111-1111-4111-8111-111111111111'
const PHONE_SESSION_ID = '22222222-2222-4222-8222-222222222222'

const currentLaptopSession: ActiveSession = {
  id: CURRENT_SESSION_ID,
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  ipPrefix: '203.0.113.x',
  signedInAt: '2026-12-20T10:00:00.000Z',
  lastActiveAt: '2026-12-26T10:00:00.000Z',
  isCurrent: true,
}

const otherPhoneSession: ActiveSession = {
  id: PHONE_SESSION_ID,
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  ipPrefix: '198.51.100.x',
  signedInAt: '2026-12-22T08:00:00.000Z',
  lastActiveAt: '2026-12-25T21:00:00.000Z',
  isCurrent: false,
}

function serveSessions(...activeSessions: ActiveSession[]) {
  server.use(http.get(SESSIONS_URL, () => HttpResponse.json(activeSessions)))
}

beforeEach(async () => {
  vi.clearAllMocks()
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('active-sessions-card')
  await $allureSeverity('critical')
})

describe('ActiveSessionsCard (#710)', () => {
  it('lists each session with a readable device name and marks the current one', async () => {
    serveSessions(currentLaptopSession, otherPhoneSession)

    render(<ActiveSessionsCard />)

    const sessionsList = await screen.findByRole('list', { name: 'Signed-in devices' })
    const sessionRows = within(sessionsList).getAllByRole('listitem')
    expect(sessionRows).toHaveLength(2)
    expect(sessionRows[0]).toHaveTextContent('Safari on macOS')
    expect(sessionRows[0]).toHaveTextContent('This device')
    expect(sessionRows[0]).toHaveTextContent('Network 203.0.113.x')
    expect(sessionRows[1]).toHaveTextContent('Chrome on Android')
    expect(sessionRows[1]).not.toHaveTextContent('This device')
  })

  it('offers a sign-out button for other sessions but not for the current one', async () => {
    serveSessions(currentLaptopSession, otherPhoneSession)

    render(<ActiveSessionsCard />)

    expect(
      await screen.findByRole('button', { name: 'Sign out Chrome on Android' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Sign out Safari on macOS' }),
    ).not.toBeInTheDocument()
  })

  it('signs out one session and refreshes the list', async () => {
    let revokedSessionId: string | null = null
    serveSessions(currentLaptopSession, otherPhoneSession)
    server.use(
      http.delete(`${SESSIONS_URL}/:sessionId`, ({ params }) => {
        revokedSessionId = String(params.sessionId)
        serveSessions(currentLaptopSession)
        return new HttpResponse(null, { status: 204 })
      }),
    )

    render(<ActiveSessionsCard />)
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out Chrome on Android' }))

    await waitFor(() => expect(revokedSessionId).toBe(PHONE_SESSION_ID))
    expect(toast.success).toHaveBeenCalledWith('That device has been signed out.')
    expect(await screen.findByText('You are not signed in anywhere else.')).toBeInTheDocument()
  })

  it('signs out of all other devices with one click', async () => {
    let isRevokeOthersCalled = false
    serveSessions(currentLaptopSession, otherPhoneSession)
    server.use(
      http.delete(SESSIONS_URL, () => {
        isRevokeOthersCalled = true
        serveSessions(currentLaptopSession)
        return new HttpResponse(null, { status: 204 })
      }),
    )

    render(<ActiveSessionsCard />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Sign out of all other devices' }),
    )

    await waitFor(() => expect(isRevokeOthersCalled).toBe(true))
    expect(toast.success).toHaveBeenCalledWith('All other devices have been signed out.')
    expect(await screen.findByText('You are not signed in anywhere else.')).toBeInTheDocument()
  })

  it('hides "sign out of all other devices" when this is the only session', async () => {
    serveSessions(currentLaptopSession)

    render(<ActiveSessionsCard />)

    expect(await screen.findByText('You are not signed in anywhere else.')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Sign out of all other devices' }),
    ).not.toBeInTheDocument()
  })

  it('shows an error toast when signing out fails', async () => {
    serveSessions(currentLaptopSession, otherPhoneSession)
    server.use(
      http.delete(`${SESSIONS_URL}/:sessionId`, () =>
        HttpResponse.json({ message: 'Session not found' }, { status: 404 }),
      ),
    )

    render(<ActiveSessionsCard />)
    await userEvent.click(await screen.findByRole('button', { name: 'Sign out Chrome on Android' }))

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Could not sign out. Please try again.'),
    )
  })

  it('shows an error message when the list cannot be loaded', async () => {
    server.use(http.get(SESSIONS_URL, () => new HttpResponse(null, { status: 500 })))

    render(<ActiveSessionsCard />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load your sessions. Please try again.',
    )
  })
})
