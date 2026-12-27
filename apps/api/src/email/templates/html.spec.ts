import { emailHtml, joinHtml, nl2br, safeUrl, sanitizeEmailSubject } from './html'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/email')
  await $allureSubSuite('html')
  await $allureSeverity('critical')
})

describe('emailHtml tagged template', () => {
  it('escapes every interpolated string, including quotes for attribute contexts', () => {
    const visitorText = `<a href="x">'hi'</a> & more`
    const renderedMarkup = emailHtml`<p title="${visitorText}">${visitorText}</p>`.toString()
    const escapedText = '&lt;a href=&quot;x&quot;&gt;&#039;hi&#039;&lt;/a&gt; &amp; more'
    expect(renderedMarkup).toBe(`<p title="${escapedText}">${escapedText}</p>`)
  })

  it('keeps static template markup as written', () => {
    expect(emailHtml`<strong>Total</strong>`.toString()).toBe('<strong>Total</strong>')
  })

  it('nests html fragments without escaping them twice', () => {
    const productTitleCell = emailHtml`<td>${'Ring <b>'}</td>`
    expect(emailHtml`<tr>${productTitleCell}</tr>`.toString()).toBe(
      '<tr><td>Ring &lt;b&gt;</td></tr>',
    )
  })

  it('renders arrays of fragments in order and escapes plain strings inside them', () => {
    const productTitles = ['Moonstone', '<script>']
    const listItems = productTitles.map((productTitle) => emailHtml`<li>${productTitle}</li>`)
    expect(emailHtml`<ul>${listItems}</ul>`.toString()).toBe(
      '<ul><li>Moonstone</li><li>&lt;script&gt;</li></ul>',
    )
  })

  it('renders numbers as text and skips null, undefined and false', () => {
    const hasOrderNote = false
    expect(emailHtml`${42}|${null}|${undefined}|${hasOrderNote && 'note'}`.toString()).toBe('42|||')
  })
})

describe('joinHtml', () => {
  it('joins escaped parts with a trusted separator and drops empty parts', () => {
    const addressLines = ['1 Main <St>', undefined, '', 'Austin']
    expect(joinHtml(addressLines, emailHtml`<br>`).toString()).toBe('1 Main &lt;St&gt;<br>Austin')
  })
})

describe('nl2br', () => {
  it('escapes the text first, then turns every line ending into <br>', () => {
    expect(nl2br('line <1>\nline 2\r\nline 3\rend').toString()).toBe(
      'line &lt;1&gt;<br>line 2<br>line 3<br>end',
    )
  })
})

describe('safeUrl', () => {
  it.each([
    'https://shop.example/en/products/ring',
    'mailto:owner@shop.example',
    'http://localhost:3000/en/reset-password?token=abc',
    'http://127.0.0.1:3000/',
  ])('keeps %s', (allowedUrl) => {
    expect(safeUrl(allowedUrl)).toBe(allowedUrl)
  })

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'vbscript:msgbox(1)',
    'http://evil.example/login',
    '//evil.example/login',
    'not a url',
    '',
  ])('replaces %s with a dead link', (blockedUrl) => {
    expect(safeUrl(blockedUrl)).toBe('#')
  })
})

describe('sanitizeEmailSubject', () => {
  it('folds line breaks and control characters into single spaces', () => {
    expect(sanitizeEmailSubject('Hello\r\nBcc: victim@example.com\t\u0000there')).toBe(
      'Hello Bcc: victim@example.com there',
    )
  })

  it('leaves HTML characters alone because a subject is plain text, not markup', () => {
    expect(sanitizeEmailSubject('Ring <silver> & gold')).toBe('Ring <silver> & gold')
  })

  it('caps the subject at 200 characters with an ellipsis', () => {
    const cappedSubject = sanitizeEmailSubject('a'.repeat(500))
    expect(cappedSubject).toHaveLength(200)
    expect(cappedSubject.endsWith('…')).toBe(true)
  })
})
