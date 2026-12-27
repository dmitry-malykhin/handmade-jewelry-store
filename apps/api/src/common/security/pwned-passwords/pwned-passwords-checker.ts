import { createHash } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

export const PWNED_PASSWORDS_RANGE_URL = 'https://api.pwnedpasswords.com/range/'
// The range API answers in ~100 ms; past this we stop making a user wait on a third party.
const RANGE_REQUEST_TIMEOUT_MS = 2000
const SHA1_PREFIX_LENGTH = 5

@Injectable()
export class PwnedPasswordsChecker {
  private readonly logger = new Logger(PwnedPasswordsChecker.name)

  constructor(private readonly configService: ConfigService) {}

  // k-anonymity (#765): only the first 5 hex chars of the SHA-1 leave the server; the
  // match against the ~800 returned suffixes happens here. "Add-Padding" makes every
  // response the same size so the prefix cannot be guessed from traffic either.
  async isPasswordBreached(plainPassword: string): Promise<boolean> {
    if (this.configService.get<string>('PWNED_PASSWORDS_CHECK') === 'off') return false

    const passwordSha1 = createHash('sha1')
      .update(plainPassword, 'utf8')
      .digest('hex')
      .toUpperCase()
    const sha1Prefix = passwordSha1.slice(0, SHA1_PREFIX_LENGTH)
    const sha1Suffix = passwordSha1.slice(SHA1_PREFIX_LENGTH)

    let rangeBody: string
    try {
      const response = await fetch(`${PWNED_PASSWORDS_RANGE_URL}${sha1Prefix}`, {
        headers: { 'Add-Padding': 'true' },
        signal: AbortSignal.timeout(RANGE_REQUEST_TIMEOUT_MS),
      })
      if (!response.ok) return this.allowBecauseServiceIsUnavailable(`HTTP ${response.status}`)
      rangeBody = await response.text()
    } catch (error) {
      // A timeout is a DOMException, which is not always an Error instance.
      const errorName = (error as { name?: unknown } | null)?.name
      return this.allowBecauseServiceIsUnavailable(
        typeof errorName === 'string' ? errorName : 'unknown error',
      )
    }

    return rangeBody.split('\n').some((rangeLine) => {
      const [lineSuffix, breachCountText] = rangeLine.trim().split(':')
      // Padding lines carry a count of 0 and are not real breaches.
      return lineSuffix === sha1Suffix && Number(breachCountText) > 0
    })
  }

  // Fail open: an outage at a third party must not stop people from setting a password.
  // Length and complexity rules still apply.
  private allowBecauseServiceIsUnavailable(reason: string): boolean {
    this.logger.warn({ msg: 'pwned_passwords.unavailable', reason })
    return false
  }
}
