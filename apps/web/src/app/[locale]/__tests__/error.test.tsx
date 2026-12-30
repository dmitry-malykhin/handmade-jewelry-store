import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@/test-utils'
import LocaleError from '../error'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('web/app/locale')
  await $allureSubSuite('error')
  await $allureSeverity('normal')
})

const genericRenderError = new Error('render failed')

describe('LocaleError boundary (root /[locale]/error.tsx)', () => {
  it('tells the visitor the store is briefly unavailable when the API is down (#809)', () => {
    const upstreamOutageError = Object.assign(new Error(''), { digest: 'api-upstream-unavailable' })
    render(<LocaleError error={upstreamOutageError} reset={vi.fn()} />)

    expect(
      screen.getByText('Our store is briefly unavailable. Please try again in a minute.'),
    ).toBeInTheDocument()
  })

  it('renders generic error heading', () => {
    render(<LocaleError error={genericRenderError} reset={vi.fn()} />)
    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
  })

  it('renders the generic page-level error description', () => {
    render(<LocaleError error={genericRenderError} reset={vi.fn()} />)
    expect(screen.getByText('Something went wrong while loading this page.')).toBeInTheDocument()
  })

  it('renders retry button that calls reset', async () => {
    const { userEvent: user } = await import('@testing-library/user-event').then((m) => ({
      userEvent: m.default,
    }))
    const handleReset = vi.fn()
    render(<LocaleError error={genericRenderError} reset={handleReset} />)

    await user.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(handleReset).toHaveBeenCalledOnce()
  })

  it('renders home link', () => {
    render(<LocaleError error={genericRenderError} reset={vi.fn()} />)
    expect(screen.getByRole('link', { name: 'Go to homepage' })).toBeInTheDocument()
  })
})
