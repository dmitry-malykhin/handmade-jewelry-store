import {
  buildOtpauthUri,
  computeTotpCode,
  decodeBase32,
  encodeBase32,
  generateTotpSecret,
  getTotpTimeStep,
  verifyTotpCode,
} from './totp'

// RFC 6238 Appendix B, SHA-1 rows: shared secret is the ASCII string "12345678901234567890".
const RFC_SECRET_BYTES = Buffer.from('12345678901234567890', 'ascii')
const RFC_SHA1_VECTORS: ReadonlyArray<{ unixSeconds: number; eightDigitCode: string }> = [
  { unixSeconds: 59, eightDigitCode: '94287082' },
  { unixSeconds: 1111111109, eightDigitCode: '07081804' },
  { unixSeconds: 1111111111, eightDigitCode: '14050471' },
  { unixSeconds: 1234567890, eightDigitCode: '89005924' },
  { unixSeconds: 2000000000, eightDigitCode: '69279037' },
  { unixSeconds: 20000000000, eightDigitCode: '65353130' },
]

describe('computeTotpCode', () => {
  it.each(RFC_SHA1_VECTORS)(
    'matches the RFC 6238 SHA-1 vector at T=$unixSeconds',
    ({ unixSeconds, eightDigitCode }) => {
      const timeStep = getTotpTimeStep(unixSeconds * 1000)

      expect(computeTotpCode(RFC_SECRET_BYTES, timeStep, 8)).toBe(eightDigitCode)
    },
  )

  it('returns the last six digits for the default length', () => {
    expect(computeTotpCode(RFC_SECRET_BYTES, getTotpTimeStep(59_000))).toBe('287082')
  })
})

describe('base32', () => {
  it('round-trips random bytes', () => {
    const originalBytes = Buffer.from('a5f0c3e1d2b4968778695a4b3c2d1e0f11223344', 'hex')

    expect(decodeBase32(encodeBase32(originalBytes))).toEqual(originalBytes)
  })

  it('encodes the RFC 4648 test vector', () => {
    expect(encodeBase32(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
  })

  it('decodes lowercase input with spaces, as users type it from the screen', () => {
    expect(decodeBase32('mzxw 6ytb oi').toString()).toBe('foobar')
  })
})

describe('verifyTotpCode', () => {
  const secretBase32 = encodeBase32(RFC_SECRET_BYTES)
  const nowMs = 1_234_567_890_000
  const currentStep = getTotpTimeStep(nowMs)
  const codeAt = (timeStep: number) => computeTotpCode(RFC_SECRET_BYTES, timeStep)

  it('accepts the current code and returns its time step', () => {
    expect(
      verifyTotpCode({ secretBase32, code: codeAt(currentStep), nowMs, lastUsedStep: null }),
    ).toBe(currentStep)
  })

  it('accepts one step of clock drift either way', () => {
    expect(
      verifyTotpCode({ secretBase32, code: codeAt(currentStep - 1), nowMs, lastUsedStep: null }),
    ).toBe(currentStep - 1)
    expect(
      verifyTotpCode({ secretBase32, code: codeAt(currentStep + 1), nowMs, lastUsedStep: null }),
    ).toBe(currentStep + 1)
  })

  it('rejects a code two steps away', () => {
    expect(
      verifyTotpCode({ secretBase32, code: codeAt(currentStep - 2), nowMs, lastUsedStep: null }),
    ).toBeNull()
  })

  it('rejects replay of a code whose step was already used', () => {
    expect(
      verifyTotpCode({
        secretBase32,
        code: codeAt(currentStep),
        nowMs,
        lastUsedStep: currentStep,
      }),
    ).toBeNull()
  })

  it('rejects input that is not six digits', () => {
    expect(verifyTotpCode({ secretBase32, code: 'abcdef', nowMs, lastUsedStep: null })).toBeNull()
    expect(verifyTotpCode({ secretBase32, code: '12345', nowMs, lastUsedStep: null })).toBeNull()
  })

  it('accepts a code typed with a space in the middle', () => {
    const code = codeAt(currentStep)
    const spacedCode = `${code.slice(0, 3)} ${code.slice(3)}`

    expect(verifyTotpCode({ secretBase32, code: spacedCode, nowMs, lastUsedStep: null })).toBe(
      currentStep,
    )
  })
})

describe('generateTotpSecret', () => {
  it('returns 160 random bits as 32 base32 characters', () => {
    const secret = generateTotpSecret()

    expect(secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(generateTotpSecret()).not.toBe(secret)
  })
})

describe('buildOtpauthUri', () => {
  it('builds the Key URI format authenticator apps scan', () => {
    const uri = buildOtpauthUri({
      issuer: 'Senichka',
      accountName: 'admin@example.com',
      secretBase32: 'JBSWY3DPEHPK3PXP',
    })

    expect(uri).toBe(
      'otpauth://totp/Senichka%3Aadmin%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Senichka&algorithm=SHA1&digits=6&period=30',
    )
  })
})
