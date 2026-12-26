import { JwtService } from '@nestjs/jwt'
import { buildPassportSecretProvider, computeJwtKeyId, JwtKeyRing } from './jwt-key-ring'

const CURRENT_SECRET = 'current-secret-0123456789abcdef0123456789'
const PREVIOUS_SECRET = 'previous-secret-0123456789abcdef012345678'
const UNKNOWN_SECRET = 'unknown-secret-0123456789abcdef0123456789'

const plainJwtService = new JwtService({})

function signWithKeyId(secret: string, keyId?: string): string {
  return plainJwtService.sign(
    { sub: 'user-1' },
    { secret, algorithm: 'HS256', ...(keyId ? { keyid: keyId } : {}) },
  )
}

describe('JwtKeyRing (#712)', () => {
  const keyRingDuringRotation = new JwtKeyRing(CURRENT_SECRET, PREVIOUS_SECRET)

  it('signs with the current secret under a stable kid derived from it', () => {
    expect(keyRingDuringRotation.signingKey).toEqual({
      keyId: computeJwtKeyId(CURRENT_SECRET),
      secret: CURRENT_SECRET,
    })
    expect(computeJwtKeyId(CURRENT_SECRET)).not.toContain(CURRENT_SECRET.slice(0, 8))
  })

  it('verifies a token signed with the current key', () => {
    const currentToken = signWithKeyId(CURRENT_SECRET, computeJwtKeyId(CURRENT_SECRET))
    expect(keyRingDuringRotation.resolveVerificationSecret(currentToken)).toBe(CURRENT_SECRET)
  })

  it('still verifies a token signed with the previous key after rotation', () => {
    const previousToken = signWithKeyId(PREVIOUS_SECRET, computeJwtKeyId(PREVIOUS_SECRET))
    const verificationSecret = keyRingDuringRotation.resolveVerificationSecret(previousToken)

    expect(verificationSecret).toBe(PREVIOUS_SECRET)
    expect(() =>
      plainJwtService.verify(previousToken, { secret: verificationSecret ?? '' }),
    ).not.toThrow()
  })

  it('returns no secret for a kid it does not know', () => {
    const foreignToken = signWithKeyId(UNKNOWN_SECRET, computeJwtKeyId(UNKNOWN_SECRET))
    expect(keyRingDuringRotation.resolveVerificationSecret(foreignToken)).toBeUndefined()
  })

  it('stops accepting the previous key once it is removed from config', () => {
    const keyRingAfterRotation = new JwtKeyRing(CURRENT_SECRET)
    const previousToken = signWithKeyId(PREVIOUS_SECRET, computeJwtKeyId(PREVIOUS_SECRET))
    expect(keyRingAfterRotation.resolveVerificationSecret(previousToken)).toBeUndefined()
  })

  it('verifies tokens issued before kid existed with the current secret', () => {
    const legacyToken = signWithKeyId(CURRENT_SECRET)
    expect(keyRingDuringRotation.resolveVerificationSecret(legacyToken)).toBe(CURRENT_SECRET)
  })

  it('treats a malformed token header as having no kid', () => {
    expect(keyRingDuringRotation.resolveVerificationSecret('%%%.payload.signature')).toBe(
      CURRENT_SECRET,
    )
  })
})

describe('buildPassportSecretProvider', () => {
  const passportSecretProvider = buildPassportSecretProvider(new JwtKeyRing(CURRENT_SECRET))

  it('hands passport the secret matching the token kid', () => {
    const mockDone = jest.fn()
    const currentToken = signWithKeyId(CURRENT_SECRET, computeJwtKeyId(CURRENT_SECRET))

    passportSecretProvider({}, currentToken, mockDone)

    expect(mockDone).toHaveBeenCalledWith(null, CURRENT_SECRET)
  })

  it('reports an error for an unknown kid so passport answers 401', () => {
    const mockDone = jest.fn()
    const foreignToken = signWithKeyId(UNKNOWN_SECRET, computeJwtKeyId(UNKNOWN_SECRET))

    passportSecretProvider({}, foreignToken, mockDone)

    expect(mockDone).toHaveBeenCalledWith(expect.any(Error))
  })
})
