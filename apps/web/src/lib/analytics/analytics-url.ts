// Query keys that analytics may see. Everything else is dropped, because some pages carry
// secrets in the query: password reset and e-mail verification tokens, unsubscribe
// e-mail addresses, Stripe client secrets after the payment redirect (#819).
export const ANALYTICS_QUERY_PARAM_KEYS = [
  'q',
  'page',
  'categorySlug',
  'minPrice',
  'maxPrice',
  'sortBy',
  'sortOrder',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
]

const ANALYTICS_QUERY_PARAM_ALLOWLIST = new Set(ANALYTICS_QUERY_PARAM_KEYS)

// Landing pages opened from e-mail links whose URL is a credential. Third-party tags that
// read location.href on their own (Pixel, Pinterest, Clarity, Klaviyo) do not load here.
const SECRET_BEARING_PATH_PATTERNS = [
  /^(?:\/[a-z]{2})?\/reset-password(?:\/|$)/,
  /^(?:\/[a-z]{2})?\/verify-email(?:\/|$)/,
  /^(?:\/[a-z]{2})?\/newsletter\/(?:unsubscribe|confirm)(?:\/|$)/,
]

// Stripe appends the client secret to return_url after a redirect payment, and old
// e-mail links carry the guest order token. While any of these is in the address bar,
// tags that read location.href stay off; ScrubTokenFromUrl removes them (#838).
export const SECRET_BEARING_QUERY_PARAM_KEYS = [
  'payment_intent',
  'payment_intent_client_secret',
  'setup_intent',
  'setup_intent_client_secret',
  'token',
]

const URL_PARSE_BASE = 'https://analytics.invalid'

function filterQueryString(searchParams: URLSearchParams): string {
  const allowedSearchParams = new URLSearchParams()
  searchParams.forEach((paramValue, paramKey) => {
    if (ANALYTICS_QUERY_PARAM_ALLOWLIST.has(paramKey)) {
      allowedSearchParams.append(paramKey, paramValue)
    }
  })
  const queryString = allowedSearchParams.toString()
  return queryString ? `?${queryString}` : ''
}

export function buildAnalyticsPagePath(
  pathname: string,
  searchParams: URLSearchParams | { toString(): string },
): string {
  return pathname + filterQueryString(new URLSearchParams(searchParams.toString()))
}

// Keeps origin and path, drops the fragment and every non-allowlisted query key.
// Relative input stays relative; unparsable input is dropped rather than sent raw.
export function sanitizeAnalyticsUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl
  let parsedUrl: URL
  try {
    parsedUrl = new URL(rawUrl, URL_PARSE_BASE)
  } catch {
    return ''
  }
  const isRelativeUrl = parsedUrl.origin === URL_PARSE_BASE
  const originPrefix = isRelativeUrl ? '' : parsedUrl.origin
  return originPrefix + parsedUrl.pathname + filterQueryString(parsedUrl.searchParams)
}

export function isSecretBearingPath(pathname: string): boolean {
  return SECRET_BEARING_PATH_PATTERNS.some((pathPattern) => pathPattern.test(pathname))
}

export function hasSecretBearingQuery(searchParams: URLSearchParams | null): boolean {
  if (!searchParams) return false
  return SECRET_BEARING_QUERY_PARAM_KEYS.some((paramKey) => searchParams.has(paramKey))
}

// Returns the query string without secret keys ('' when nothing else is left).
export function removeSecretBearingQueryParams(searchParams: URLSearchParams): string {
  const remainingSearchParams = new URLSearchParams(searchParams)
  SECRET_BEARING_QUERY_PARAM_KEYS.forEach((paramKey) => remainingSearchParams.delete(paramKey))
  const queryString = remainingSearchParams.toString()
  return queryString ? `?${queryString}` : ''
}

// gtag reads location.href and document.referrer itself for every event, so the inline
// bootstrap sets sanitized page_location / page_referrer before the first hit. Plain ES5
// because it runs as an inline script before any bundle.
export function buildGtagBootstrapScript(measurementId: string): string {
  const allowedKeysJson = JSON.stringify(ANALYTICS_QUERY_PARAM_KEYS)
  return `
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    function sanitizeAnalyticsUrl(rawUrl) {
      if (!rawUrl) return '';
      try {
        var parsedUrl = new URL(rawUrl);
        var allowedKeys = ${allowedKeysJson};
        var keptParams = new URLSearchParams();
        parsedUrl.searchParams.forEach(function (paramValue, paramKey) {
          if (allowedKeys.indexOf(paramKey) !== -1) keptParams.append(paramKey, paramValue);
        });
        var queryString = keptParams.toString();
        return parsedUrl.origin + parsedUrl.pathname + (queryString ? '?' + queryString : '');
      } catch (error) {
        return '';
      }
    }
    gtag('js', new Date());
    gtag('config', ${JSON.stringify(measurementId)}, {
      send_page_view: false,
      page_location: sanitizeAnalyticsUrl(location.href),
      page_referrer: sanitizeAnalyticsUrl(document.referrer)
    });
  `
}
