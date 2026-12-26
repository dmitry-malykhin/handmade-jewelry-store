export interface UserAgentSummary {
  browserName: string | null
  operatingSystemName: string | null
}

// Order matters: Edge and Opera also say "Chrome", and Chrome also says "Safari".
const BROWSER_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]

// iPhone/iPad and Android are checked before macOS and Linux, which their UAs also mention.
const OPERATING_SYSTEM_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
]

function findFirstMatchingName(
  userAgent: string,
  patterns: ReadonlyArray<[RegExp, string]>,
): string | null {
  return patterns.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null
}

// Coarse on purpose: enough for a person to recognise "Chrome on Windows" in the
// sessions list, without shipping a full UA parser to the browser.
export function describeUserAgent(userAgent: string | null): UserAgentSummary {
  if (!userAgent) return { browserName: null, operatingSystemName: null }
  return {
    browserName: findFirstMatchingName(userAgent, BROWSER_PATTERNS),
    operatingSystemName: findFirstMatchingName(userAgent, OPERATING_SYSTEM_PATTERNS),
  }
}
