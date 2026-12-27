import { escapeHtml } from './escape-html'

// Named emailHtml, not html: Prettier reformats the body of any html`` tag as embedded HTML,
// which would silently change the markup every e-mail sends.
// Escaping is the default, not an opt-in: every value interpolated into emailHtml`` is escaped
// unless it is already SafeHtml. SafeHtml can only be produced by emailHtml`` itself or the helpers
// below, so a template cannot forget to escape visitor input (#760).
class SafeHtml {
  constructor(private readonly markup: string) {}

  toString(): string {
    return this.markup
  }
}

export type { SafeHtml }

export type HtmlValue = string | number | SafeHtml | null | undefined | false | readonly HtmlValue[]

function renderHtmlValue(value: HtmlValue): string {
  if (value === null || value === undefined || value === false) return ''
  if (value instanceof SafeHtml) return value.toString()
  if (Array.isArray(value)) return value.map(renderHtmlValue).join('')
  return escapeHtml(String(value))
}

export function emailHtml(templateParts: TemplateStringsArray, ...values: HtmlValue[]): SafeHtml {
  const markup = templateParts.reduce(
    (acc, templatePart, partIndex) =>
      partIndex === 0 ? templatePart : acc + renderHtmlValue(values[partIndex - 1]) + templatePart,
    '',
  )
  return new SafeHtml(markup)
}

export function joinHtml(parts: readonly HtmlValue[], separator: SafeHtml): SafeHtml {
  const renderedParts = parts.filter((part) => part !== '' && part != null && part !== false)
  return new SafeHtml(renderedParts.map(renderHtmlValue).join(separator.toString()))
}

export function nl2br(plainText: string): SafeHtml {
  return new SafeHtml(escapeHtml(plainText).replace(/\r\n|\r|\n/g, '<br>'))
}

const LOCAL_HTTP_HOSTNAMES = new Set(['localhost', '127.0.0.1'])
const BLOCKED_URL_PLACEHOLDER = '#'

// href/src values must go through this: escaping stops attribute breakout, but a
// well-formed "javascript:" or "data:" URL is still live once the attribute is intact.
// Plain http is allowed only for local development hosts.
export function safeUrl(candidateUrl: string): string {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(candidateUrl)
  } catch {
    return BLOCKED_URL_PLACEHOLDER
  }
  if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'mailto:') return candidateUrl
  if (parsedUrl.protocol === 'http:' && LOCAL_HTTP_HOSTNAMES.has(parsedUrl.hostname)) {
    return candidateUrl
  }
  return BLOCKED_URL_PLACEHOLDER
}

const EMAIL_SUBJECT_MAX_LENGTH = 200
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g

// Subjects are plain-text headers, not HTML: escaping would show "&lt;" literally.
// Folding control characters to spaces keeps visitor text from adding header lines.
export function sanitizeEmailSubject(subjectText: string): string {
  const singleLineSubject = subjectText.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim()
  if (singleLineSubject.length <= EMAIL_SUBJECT_MAX_LENGTH) return singleLineSubject
  return `${singleLineSubject.slice(0, EMAIL_SUBJECT_MAX_LENGTH - 1).trimEnd()}…`
}
