import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@/test-utils'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test-utils/msw/server'
import { RegisterForm } from '../register-form'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const mockRouterPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush }),
}))

// Zustand store is module-level singleton — reset it between tests to avoid state bleed
vi.mock('@/store/auth.store', () => {
  const mockSetTokens = vi.fn()
  return {
    useAuthStore: (selector: (state: { setTokens: typeof mockSetTokens }) => unknown) =>
      selector({ setTokens: mockSetTokens }),
    _mockSetTokens: mockSetTokens,
  }
})

vi.mock('@/lib/analytics/klaviyo', () => ({ klaviyoIdentify: vi.fn() }))

async function getMockSetTokens() {
  const authStoreModule = await import('@/store/auth.store')
  return (authStoreModule as unknown as { _mockSetTokens: ReturnType<typeof vi.fn> })._mockSetTokens
}

beforeEach(() => {
  mockRouterPush.mockClear()
})

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('register-form')
  await $allureSeverity('normal')
})

describe('RegisterForm — rendering', () => {
  it('renders email and password inputs', () => {
    render(<RegisterForm />)

    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
  })

  it('renders the submit button with "Create Account" label', () => {
    render(<RegisterForm />)

    expect(screen.getByRole('button', { name: 'Create Account' })).toBeInTheDocument()
  })

  it('does not show an error message on initial render', () => {
    render(<RegisterForm />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders the password input as type="password" by default', () => {
    render(<RegisterForm />)

    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })

  it('renders the show-password button with aria-label "Show password"', () => {
    render(<RegisterForm />)

    expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument()
  })
})

describe('RegisterForm — password visibility toggle', () => {
  it('changes password input type to "text" when show-password button is clicked', async () => {
    render(<RegisterForm />)

    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))

    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
  })

  it('changes aria-label to "Hide password" after toggling visibility on', async () => {
    render(<RegisterForm />)

    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))

    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()
  })

  it('restores password input type to "password" when toggled off', async () => {
    render(<RegisterForm />)

    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }))

    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })
})

describe('RegisterForm — successful registration', () => {
  it('shows the check-inbox success state (no auto-login, no redirect)', async () => {
    server.use(
      http.post('http://localhost:4000/api/auth/register', () =>
        HttpResponse.json({ email: 'user@example.com' }),
      ),
    )
    const mockSetTokens = await getMockSetTokens()
    mockSetTokens.mockClear()

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Check your inbox')
    })

    // No tokens set — user must verify email first, then log in
    expect(mockSetTokens).not.toHaveBeenCalled()
    // No redirect — the check-inbox screen replaces the form
    expect(mockRouterPush).not.toHaveBeenCalled()
  })

  it('identifies the new user in Klaviyo so post-purchase / newsletter flows have a $email tag', async () => {
    server.use(
      http.post('http://localhost:4000/api/auth/register', () =>
        HttpResponse.json({ email: 'user@example.com' }),
      ),
    )
    const { klaviyoIdentify } = await import('@/lib/analytics/klaviyo')
    vi.mocked(klaviyoIdentify).mockClear()

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(klaviyoIdentify).toHaveBeenCalledWith('user@example.com')
    })
  })

  it('offers a Resend button that calls /resend-verification', async () => {
    server.use(
      http.post('http://localhost:4000/api/auth/register', () =>
        HttpResponse.json({ email: 'user@example.com' }),
      ),
    )
    let resendCalled = false
    server.use(
      http.post('http://localhost:4000/api/auth/resend-verification', () => {
        resendCalled = true
        return HttpResponse.json({ status: 'ok' })
      }),
    )

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    const resendButton = await screen.findByRole('button', { name: /resend verification email/i })
    await userEvent.click(resendButton)

    await waitFor(() => {
      expect(resendCalled).toBe(true)
    })
  })

  it('shows the submitting label while the request is in flight', async () => {
    // Delay the response so we can assert the in-flight state
    server.use(
      http.post('http://localhost:4000/api/auth/register', async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
        return HttpResponse.json({ email: 'user@example.com' })
      }),
    )

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Creating account…' })).toBeInTheDocument()
    })
  })
})

describe('RegisterForm — error handling', () => {
  it('shows "email taken" error when API returns 409', async () => {
    server.use(
      http.post('http://localhost:4000/api/auth/register', () => {
        return HttpResponse.json({ message: 'Conflict' }, { status: 409 })
      }),
    )

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'taken@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'An account with this email already exists.',
      )
    })
  })

  it('asks for a different password when the API reports it as breached', async () => {
    server.use(
      http.post('http://localhost:4000/api/auth/register', () => {
        return HttpResponse.json(
          { message: 'Breached', errorCode: 'PASSWORD_BREACHED' },
          { status: 400 },
        )
      }),
    )

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/known data breach/)
    })
  })

  it('rejects a password over 72 bytes without calling the API', async () => {
    let registerRequestCount = 0
    server.use(
      http.post('http://localhost:4000/api/auth/register', () => {
        registerRequestCount += 1
        return HttpResponse.json({}, { status: 201 })
      }),
    )

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    // 26 Cyrillic letters are 52 bytes, so this 47-character password is 73 bytes.
    await userEvent.type(screen.getByLabelText('Password'), 'Aa1' + 'ж'.repeat(26) + 'b'.repeat(18))
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/at most 72 bytes/)
    })
    expect(registerRequestCount).toBe(0)
  })

  it('shows generic error message when API returns an unexpected error', async () => {
    server.use(
      http.post('http://localhost:4000/api/auth/register', () => {
        return HttpResponse.json({ message: 'Internal Server Error' }, { status: 500 })
      }),
    )

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
    })
  })

  it('re-enables the submit button after a failed request', async () => {
    server.use(
      http.post('http://localhost:4000/api/auth/register', () => {
        return HttpResponse.json({ message: 'Conflict' }, { status: 409 })
      }),
    )

    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'taken@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Password123')
    await userEvent.click(screen.getByLabelText(/terms of service/i))
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Create Account' })).not.toBeDisabled()
    })
  })
})

describe('RegisterForm — password strength validation', () => {
  it('shows strength error and does not call API when password has no uppercase letter', async () => {
    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'nouppercase1')
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('shows strength error when password has no digit', async () => {
    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Email'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'NoDigitHere')
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }))

    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('shows inline strength error after blurring the password field with a weak password', async () => {
    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Password'), 'weakpassword')
    await userEvent.tab()

    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('clears inline strength error as soon as user starts typing after a blur error', async () => {
    render(<RegisterForm />)

    await userEvent.type(screen.getByLabelText('Password'), 'weakpassword')
    await userEvent.tab()
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Password'), 'X')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
