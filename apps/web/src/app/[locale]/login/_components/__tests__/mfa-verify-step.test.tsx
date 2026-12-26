import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@/test-utils'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test-utils/msw/server'
import { MfaVerifyStep } from '../mfa-verify-step'

const MFA_VERIFY_URL = 'http://localhost:4000/api/auth/mfa/verify'
const mockOnAuthenticated = vi.fn()
const mockOnRestartSignIn = vi.fn()

function renderVerifyStep() {
  render(
    <MfaVerifyStep
      mfaToken="mfa-token-1"
      onAuthenticated={mockOnAuthenticated}
      onRestartSignIn={mockOnRestartSignIn}
    />,
  )
}

beforeEach(() => {
  mockOnAuthenticated.mockClear()
  mockOnRestartSignIn.mockClear()
})

describe('MfaVerifyStep', () => {
  it('sends the authenticator code with the challenge token and hands back the access token', async () => {
    let receivedBody: unknown = null
    server.use(
      http.post(MFA_VERIFY_URL, async ({ request }) => {
        receivedBody = await request.json()
        return HttpResponse.json({ accessToken: 'admin-access' })
      }),
    )
    renderVerifyStep()

    await userEvent.type(screen.getByLabelText('Verification code'), '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }))

    await waitFor(() => expect(mockOnAuthenticated).toHaveBeenCalledWith('admin-access'))
    expect(receivedBody).toEqual({ mfaToken: 'mfa-token-1', code: '123456' })
  })

  it('marks the code input for one-time-code autofill', () => {
    renderVerifyStep()

    const codeInput = screen.getByLabelText('Verification code')
    expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code')
    expect(codeInput).toHaveAttribute('inputmode', 'numeric')
  })

  it('switches to a recovery code and sends it in the recoveryCode field', async () => {
    let receivedBody: unknown = null
    server.use(
      http.post(MFA_VERIFY_URL, async ({ request }) => {
        receivedBody = await request.json()
        return HttpResponse.json({ accessToken: 'admin-access' })
      }),
    )
    renderVerifyStep()

    await userEvent.click(screen.getByRole('button', { name: 'Use a recovery code instead' }))
    await userEvent.type(screen.getByLabelText('Recovery code'), 'ABCDE-23456')
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }))

    await waitFor(() => expect(mockOnAuthenticated).toHaveBeenCalled())
    expect(receivedBody).toEqual({ mfaToken: 'mfa-token-1', recoveryCode: 'ABCDE-23456' })
  })

  it('shows "code did not work" on a wrong code and stays on the step', async () => {
    server.use(
      http.post(MFA_VERIFY_URL, () =>
        HttpResponse.json({ message: 'Invalid verification code' }, { status: 401 }),
      ),
    )
    renderVerifyStep()

    await userEvent.type(screen.getByLabelText('Verification code'), '000000')
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('That code did not work.')
    expect(mockOnAuthenticated).not.toHaveBeenCalled()
  })

  it('offers to sign in again when the challenge has expired', async () => {
    server.use(
      http.post(MFA_VERIFY_URL, () =>
        HttpResponse.json(
          { message: 'Sign-in step expired, please sign in again' },
          { status: 401 },
        ),
      ),
    )
    renderVerifyStep()

    await userEvent.type(screen.getByLabelText('Verification code'), '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Back to sign in' }))

    expect(screen.getByRole('alert')).toHaveTextContent('This sign-in step has expired.')
    expect(mockOnRestartSignIn).toHaveBeenCalledTimes(1)
  })
})
