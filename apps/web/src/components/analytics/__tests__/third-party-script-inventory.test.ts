import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

// #574: Subresource Integrity only works for a URL whose bytes never change. Every
// vendor loader below is updated in place by its vendor, so an integrity= hash would
// break the script on their next release rather than protect it. They are accepted
// as unpinnable, loaded only after consent (except Stripe/Turnstile, which are not
// listed here), and confined by the nonce + 'strict-dynamic' CSP. Adding a new
// external script must add an entry here, with the reason, in the same PR.
const UNPINNABLE_VENDOR_SCRIPT_PREFIXES: ReadonlyArray<{ urlPrefix: string; reason: string }> = [
  {
    urlPrefix: 'https://www.googletagmanager.com/gtag/js',
    reason: 'GA4 loader, rebuilt per container and release by Google',
  },
  {
    urlPrefix: 'https://connect.facebook.net/en_US/fbevents.js',
    reason: 'Meta Pixel loader, unversioned and updated in place',
  },
  {
    urlPrefix: 'https://static.klaviyo.com/onsite/js/klaviyo.js',
    reason: 'Klaviyo onsite loader, unversioned and updated in place',
  },
  {
    urlPrefix: 'https://www.clarity.ms/tag/',
    reason: 'Clarity tag, per-project bootstrap that picks the current clarity.js version',
  },
  {
    urlPrefix: 'https://s.pinimg.com/ct/core.js',
    reason: 'Pinterest tag loader, unversioned and updated in place',
  },
]

// URLs that appear in these components but are data endpoints, never executed as code.
const NON_SCRIPT_ENDPOINT_URLS = ['https://us.i.posthog.com']

const ANALYTICS_COMPONENTS_DIRECTORY = path.resolve(__dirname, '..')
const HTTPS_URL_LITERAL_PATTERN = /https:\/\/[^\s'"`)]+/g

function findExternalScriptUrlsInAnalyticsComponents(): string[] {
  return readdirSync(ANALYTICS_COMPONENTS_DIRECTORY)
    .filter((fileName) => fileName.endsWith('.tsx'))
    .flatMap((fileName) => {
      const componentSource = readFileSync(
        path.join(ANALYTICS_COMPONENTS_DIRECTORY, fileName),
        'utf8',
      )
      return componentSource.match(HTTPS_URL_LITERAL_PATTERN) ?? []
    })
    .filter((urlLiteral) => !NON_SCRIPT_ENDPOINT_URLS.includes(urlLiteral))
}

describe('third-party script inventory (#574)', () => {
  const externalScriptUrls = findExternalScriptUrlsInAnalyticsComponents()

  it('finds the vendor loaders in the analytics components', () => {
    expect(externalScriptUrls.length).toBeGreaterThanOrEqual(
      UNPINNABLE_VENDOR_SCRIPT_PREFIXES.length,
    )
  })

  it.each(UNPINNABLE_VENDOR_SCRIPT_PREFIXES)(
    'still loads $urlPrefix (otherwise drop it from the inventory)',
    ({ urlPrefix }) => {
      expect(externalScriptUrls.some((scriptUrl) => scriptUrl.startsWith(urlPrefix))).toBe(true)
    },
  )

  it('loads no external script that is missing from the inventory', () => {
    const unlistedScriptUrls = externalScriptUrls.filter(
      (scriptUrl) =>
        !UNPINNABLE_VENDOR_SCRIPT_PREFIXES.some(({ urlPrefix }) => scriptUrl.startsWith(urlPrefix)),
    )
    expect(unlistedScriptUrls).toEqual([])
  })
})
