import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor } from '@/test-utils'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test-utils/msw/server'
import { ContactForm } from '../contact-form'

const mockTurnstileReset = vi.fn()

// The real widget loads Cloudflare's script into an iframe; the fake one hands out a
// token on click so the form logic can be tested on its own.
vi.mock('@marsidev/react-turnstile', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  return {
    Turnstile: forwardRef(function FakeTurnstile(
      props: { onSuccess?: (token: string) => void; options?: { action?: string } },
      ref,
    ) {
      useImperativeHandle(ref, () => ({ reset: mockTurnstileReset }))
      return (
        <button
          type="button"
          data-action={props.options?.action}
          onClick={() => props.onSuccess?.('solved-turnstile-token')}
        >
          Solve security check
        </button>
      )
    }),
  }
})
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

const VALID_FORM = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  subject: 'Order question',
  message: 'I have a question about my recent order.',
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('contact-form')
  await $allureSeverity('normal')
})

describe('ContactForm — rendering', () => {
  it('renders all four fields', () => {
    render(<ContactForm />)
    expect(screen.getByLabelText('Your name')).toBeInTheDocument()
    expect(screen.getByLabelText('Email address')).toBeInTheDocument()
    expect(screen.getByLabelText('Subject')).toBeInTheDocument()
    expect(screen.getByLabelText('Message')).toBeInTheDocument()
  })

  it('renders the submit button', () => {
    render(<ContactForm />)
    expect(screen.getByRole('button', { name: 'Send message' })).toBeInTheDocument()
  })

  it('does not show any errors on initial render', () => {
    render(<ContactForm />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('ContactForm — client-side validation', () => {
  it('shows name error when name is empty on submit', async () => {
    render(<ContactForm />)
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Name is required.')).toBeInTheDocument()
  })

  it('shows email error when email is invalid on submit', async () => {
    render(<ContactForm />)
    await userEvent.type(screen.getByLabelText('Your name'), 'Jane')
    await userEvent.type(screen.getByLabelText('Email address'), 'not-an-email')
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Please enter a valid email address.')).toBeInTheDocument()
  })

  it('shows message error when message is shorter than 10 characters', async () => {
    render(<ContactForm />)
    await userEvent.type(screen.getByLabelText('Your name'), 'Jane')
    await userEvent.type(screen.getByLabelText('Email address'), 'jane@example.com')
    await userEvent.type(screen.getByLabelText('Subject'), 'Test')
    await userEvent.type(screen.getByLabelText('Message'), 'Short')
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Message must be at least 10 characters.')).toBeInTheDocument()
  })

  it('clears field error as user types in the field', async () => {
    render(<ContactForm />)
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(await screen.findByText('Name is required.')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Your name'), 'J')
    expect(screen.queryByText('Name is required.')).not.toBeInTheDocument()
  })
})

describe('ContactForm — honeypot', () => {
  it('renders a hidden website input that assistive tech skips', () => {
    render(<ContactForm />)
    const honeypot = document.querySelector<HTMLInputElement>('input[name="website"]')
    expect(honeypot).not.toBeNull()
    expect(honeypot?.tabIndex).toBe(-1)
    expect(honeypot?.getAttribute('autocomplete')).toBe('off')
    expect(honeypot?.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('sends an empty website field on real user submission', async () => {
    const capturedBodies: Record<string, unknown>[] = []
    server.use(
      http.post('http://localhost:4000/api/contact', async ({ request }) => {
        capturedBodies.push((await request.json()) as Record<string, unknown>)
        return new HttpResponse(null, { status: 204 })
      }),
    )

    render(<ContactForm />)
    await userEvent.type(screen.getByLabelText('Your name'), VALID_FORM.name)
    await userEvent.type(screen.getByLabelText('Email address'), VALID_FORM.email)
    await userEvent.type(screen.getByLabelText('Subject'), VALID_FORM.subject)
    await userEvent.type(screen.getByLabelText('Message'), VALID_FORM.message)
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() => {
      expect(capturedBodies).toHaveLength(1)
    })
    expect(capturedBodies[0]?.website).toBe('')
  })
})

describe('ContactForm — successful submission', () => {
  it('shows success state after successful API call', async () => {
    render(<ContactForm />)

    await userEvent.type(screen.getByLabelText('Your name'), VALID_FORM.name)
    await userEvent.type(screen.getByLabelText('Email address'), VALID_FORM.email)
    await userEvent.type(screen.getByLabelText('Subject'), VALID_FORM.subject)
    await userEvent.type(screen.getByLabelText('Message'), VALID_FORM.message)
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() => {
      expect(screen.getByText('Message sent!')).toBeInTheDocument()
    })
  })

  it('hides the form after successful submission', async () => {
    render(<ContactForm />)

    await userEvent.type(screen.getByLabelText('Your name'), VALID_FORM.name)
    await userEvent.type(screen.getByLabelText('Email address'), VALID_FORM.email)
    await userEvent.type(screen.getByLabelText('Subject'), VALID_FORM.subject)
    await userEvent.type(screen.getByLabelText('Message'), VALID_FORM.message)
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Send message' })).not.toBeInTheDocument()
    })
  })
})

describe('ContactForm — error handling', () => {
  beforeEach(() => {
    server.use(
      http.post('http://localhost:4000/api/contact', () => {
        return HttpResponse.json({ message: 'Internal Server Error' }, { status: 500 })
      }),
    )
  })

  it('shows generic error message when API returns a server error', async () => {
    render(<ContactForm />)

    await userEvent.type(screen.getByLabelText('Your name'), VALID_FORM.name)
    await userEvent.type(screen.getByLabelText('Email address'), VALID_FORM.email)
    await userEvent.type(screen.getByLabelText('Subject'), VALID_FORM.subject)
    await userEvent.type(screen.getByLabelText('Message'), VALID_FORM.message)
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.')
    })
  })

  it('keeps the form visible after a failed API call', async () => {
    render(<ContactForm />)

    await userEvent.type(screen.getByLabelText('Your name'), VALID_FORM.name)
    await userEvent.type(screen.getByLabelText('Email address'), VALID_FORM.email)
    await userEvent.type(screen.getByLabelText('Subject'), VALID_FORM.subject)
    await userEvent.type(screen.getByLabelText('Message'), VALID_FORM.message)
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Send message' })).toBeInTheDocument()
    })
  })
})

describe('ContactForm — Turnstile CAPTCHA (#577)', () => {
  const CONTACT_URL = 'http://localhost:4000/api/contact'

  async function fillValidForm() {
    await userEvent.type(screen.getByLabelText('Your name'), VALID_FORM.name)
    await userEvent.type(screen.getByLabelText('Email address'), VALID_FORM.email)
    await userEvent.type(screen.getByLabelText('Subject'), VALID_FORM.subject)
    await userEvent.type(screen.getByLabelText('Message'), VALID_FORM.message)
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    mockTurnstileReset.mockClear()
  })

  it('does not render the widget when no site key is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '')
    render(<ContactForm />)

    expect(screen.queryByRole('button', { name: 'Solve security check' })).not.toBeInTheDocument()
  })

  it('renders the widget bound to the contact action when a site key is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'test-site-key')
    render(<ContactForm />)

    expect(screen.getByRole('button', { name: 'Solve security check' })).toHaveAttribute(
      'data-action',
      'contact',
    )
  })

  it('asks the visitor to wait when they submit before the check has finished', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'test-site-key')
    render(<ContactForm />)
    await fillValidForm()

    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Please wait for the security check below to finish, then send again.',
    )
  })

  it('sends the solved token with the message', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'test-site-key')
    let sentBody: Record<string, unknown> | null = null
    server.use(
      http.post(CONTACT_URL, async ({ request }) => {
        sentBody = (await request.json()) as Record<string, unknown>
        return new HttpResponse(null, { status: 204 })
      }),
    )
    render(<ContactForm />)
    await fillValidForm()

    await userEvent.click(screen.getByRole('button', { name: 'Solve security check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    await waitFor(() =>
      expect(sentBody).toMatchObject({ turnstileToken: 'solved-turnstile-token' }),
    )
  })

  it('explains a rejected check and resets the widget for a fresh token', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'test-site-key')
    server.use(
      http.post(CONTACT_URL, () =>
        HttpResponse.json({ message: 'CAPTCHA verification failed' }, { status: 403 }),
      ),
    )
    render(<ContactForm />)
    await fillValidForm()

    await userEvent.click(screen.getByRole('button', { name: 'Solve security check' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The security check did not pass. Please try again.',
    )
    expect(mockTurnstileReset).toHaveBeenCalledTimes(1)
  })
})
