import { afterEach, describe, it, expect, vi } from 'vitest'
import { GET } from '../route'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /.well-known/security.txt', () => {
  it('serves plain text with the configured contact', async () => {
    vi.stubEnv('NEXT_PUBLIC_SECURITY_EMAIL', 'security@shop.test')

    const response = GET()

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8')
    expect(await response.text()).toContain('Contact: mailto:security@shop.test')
  })

  it('answers 404 rather than failing when no contact inbox is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_SECURITY_EMAIL', '')
    vi.stubEnv('NEXT_PUBLIC_SUPPORT_EMAIL', '')

    expect(GET().status).toBe(404)
  })
})
