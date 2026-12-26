import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@/test-utils'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test-utils/msw/server'
import { MfaEnrollStep } from '../mfa-enroll-step'

const ENROLL_START_URL = 'http://localhost:4000/api/auth/mfa/enroll/start'
const ENROLL_CONFIRM_URL = 'http://localhost:4000/api/auth/mfa/enroll/confirm'
const RECOVERY_CODES = ['AAAAA-BBBBB', 'CCCCC-DDDDD']
const mockOnAuthenticated = vi.fn()

function renderEnrollStep() {
  render(
    <MfaEnrollStep
      mfaToken="mfa-token-1"
      onAuthenticated={mockOnAuthenticated}
      onRestartSignIn={vi.fn()}
    />,
  )
}

function useSuccessfulEnrollmentHandlers() {
  server.use(
    http.post(ENROLL_START_URL, () =>
      HttpResponse.json({
        otpauthUri: 'otpauth://totp/Senichka:admin%40example.com?secret=JBSWY3DPEHPK3PXP',
        manualEntryKey: 'JBSWY3DPEHPK3PXP',
      }),
    ),
    http.post(ENROLL_CONFIRM_URL, () =>
      HttpResponse.json({ accessToken: 'admin-access', recoveryCodes: RECOVERY_CODES }),
    ),
  )
}

beforeEach(() => {
  mockOnAuthenticated.mockClear()
})

describe('MfaEnrollStep', () => {
  it('shows the QR code and the manual key after setup starts', async () => {
    useSuccessfulEnrollmentHandlers()
    renderEnrollStep()

    await userEvent.click(screen.getByRole('button', { name: 'Set up authenticator app' }))

    expect(await screen.findByTitle('QR code for your authenticator app')).toBeInTheDocument()
    expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument()
  })

  it('shows the recovery codes once the code is confirmed, and signs in only after "saved"', async () => {
    useSuccessfulEnrollmentHandlers()
    renderEnrollStep()

    await userEvent.click(screen.getByRole('button', { name: 'Set up authenticator app' }))
    await userEvent.type(await screen.findByLabelText('Verification code'), '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and sign in' }))

    const recoveryCodeList = await screen.findByRole('list', { name: 'Recovery codes' })
    expect(
      within(recoveryCodeList)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(RECOVERY_CODES)
    expect(mockOnAuthenticated).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'I have saved these codes' }))

    expect(mockOnAuthenticated).toHaveBeenCalledWith('admin-access')
  })

  it('stays on the scan step with an error when the confirmation code is wrong', async () => {
    useSuccessfulEnrollmentHandlers()
    server.use(
      http.post(ENROLL_CONFIRM_URL, () =>
        HttpResponse.json({ message: 'Invalid verification code' }, { status: 401 }),
      ),
    )
    renderEnrollStep()

    await userEvent.click(screen.getByRole('button', { name: 'Set up authenticator app' }))
    await userEvent.type(await screen.findByLabelText('Verification code'), '000000')
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and sign in' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('That code did not work.'),
    )
    expect(screen.getByTitle('QR code for your authenticator app')).toBeInTheDocument()
  })
})
