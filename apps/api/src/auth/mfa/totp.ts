import * as crypto from 'crypto'

// RFC 6238 TOTP with the parameters every authenticator app supports by default:
// HMAC-SHA1, 30-second steps, 6 digits. Implemented on node:crypto instead of a
// dependency; the RFC test vectors in totp.spec.ts pin the algorithm.
export const TOTP_STEP_SECONDS = 30
export const TOTP_DIGITS = 6
// One step either side absorbs clock drift between phone and server (RFC 6238 §5.2).
const ALLOWED_STEP_DRIFT = 1
const TOTP_SECRET_BYTES = 20

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function encodeBase32(bytes: Buffer): string {
  let bits = 0
  let bitBuffer = 0
  let encoded = ''
  for (const byte of bytes) {
    bitBuffer = (bitBuffer << 8) | byte
    bits += 8
    while (bits >= 5) {
      encoded += BASE32_ALPHABET[(bitBuffer >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) encoded += BASE32_ALPHABET[(bitBuffer << (5 - bits)) & 31]
  return encoded
}

export function decodeBase32(encoded: string): Buffer {
  const normalized = encoded.toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0
  let bitBuffer = 0
  const bytes: number[] = []
  for (const character of normalized) {
    const characterValue = BASE32_ALPHABET.indexOf(character)
    if (characterValue === -1) throw new Error('Invalid base32 character')
    bitBuffer = (bitBuffer << 5) | characterValue
    bits += 5
    if (bits >= 8) {
      bytes.push((bitBuffer >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function generateTotpSecret(): string {
  return encodeBase32(crypto.randomBytes(TOTP_SECRET_BYTES))
}

export function computeTotpCode(
  secretBytes: Buffer,
  timeStep: number,
  digits = TOTP_DIGITS,
): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(timeStep))
  const hmac = crypto.createHmac('sha1', secretBytes).update(counter).digest()
  // RFC 4226 §5.3 dynamic truncation
  const offset = hmac.readUInt8(hmac.length - 1) & 0x0f
  const binaryCode = hmac.readUInt32BE(offset) & 0x7fffffff
  return String(binaryCode % 10 ** digits).padStart(digits, '0')
}

export function getTotpTimeStep(nowMs: number): number {
  return Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS)
}

// Returns the matched time step, or null. A step at or below lastUsedStep is refused so
// a code seen over someone's shoulder cannot be replayed within its 30-90 s lifetime.
export function verifyTotpCode(params: {
  secretBase32: string
  code: string
  nowMs: number
  lastUsedStep: number | null
}): number | null {
  const normalizedCode = params.code.replace(/\s/g, '')
  if (!new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(normalizedCode)) return null

  const secretBytes = decodeBase32(params.secretBase32)
  const currentStep = getTotpTimeStep(params.nowMs)
  for (let drift = -ALLOWED_STEP_DRIFT; drift <= ALLOWED_STEP_DRIFT; drift += 1) {
    const candidateStep = currentStep + drift
    if (params.lastUsedStep !== null && candidateStep <= params.lastUsedStep) continue
    const expectedCode = computeTotpCode(secretBytes, candidateStep)
    if (crypto.timingSafeEqual(Buffer.from(expectedCode), Buffer.from(normalizedCode))) {
      return candidateStep
    }
  }
  return null
}

export function buildOtpauthUri(params: {
  issuer: string
  accountName: string
  secretBase32: string
}): string {
  const label = encodeURIComponent(`${params.issuer}:${params.accountName}`)
  const query = new URLSearchParams({
    secret: params.secretBase32,
    issuer: params.issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  })
  return `otpauth://totp/${label}?${query.toString()}`
}
