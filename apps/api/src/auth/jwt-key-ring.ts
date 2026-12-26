import * as crypto from 'crypto'

export interface JwtSigningKey {
  keyId: string
  secret: string
}

export type JwtKeyPurpose = 'access' | 'refresh'

const SECRET_ENV_NAMES: Record<JwtKeyPurpose, { current: string; previous: string }> = {
  access: { current: 'JWT_SECRET', previous: 'JWT_SECRET_PREVIOUS' },
  refresh: { current: 'JWT_REFRESH_SECRET', previous: 'JWT_REFRESH_SECRET_PREVIOUS' },
}

// The kid is a hash prefix, not a name from config: nothing extra to set when
// rotating, and the same secret always maps to the same kid on every instance.
export function computeJwtKeyId(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex').slice(0, 16)
}

function readTokenKeyId(rawToken: string): string | undefined {
  const [encodedHeader] = rawToken.split('.')
  if (!encodedHeader) return undefined
  try {
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
      kid?: unknown
    }
    return typeof header.kid === 'string' ? header.kid : undefined
  } catch {
    return undefined
  }
}

// #712: sign with the current secret, verify with current or previous, chosen by
// the token's kid. Rotation = move the current secret to *_PREVIOUS, set a new
// current one, and drop *_PREVIOUS once the longest-lived token has expired.
export class JwtKeyRing {
  readonly signingKey: JwtSigningKey
  private readonly secretsByKeyId: Map<string, string>

  constructor(currentSecret: string, previousSecret?: string) {
    this.signingKey = { keyId: computeJwtKeyId(currentSecret), secret: currentSecret }
    this.secretsByKeyId = new Map([[this.signingKey.keyId, currentSecret]])
    if (previousSecret) this.secretsByKeyId.set(computeJwtKeyId(previousSecret), previousSecret)
  }

  // Tokens issued before kid existed carry no header kid; they can only have been
  // signed with the secret that was current at the time, which is still current
  // until the first rotation.
  resolveVerificationSecret(rawToken: string): string | undefined {
    const tokenKeyId = readTokenKeyId(rawToken)
    if (tokenKeyId === undefined) return this.signingKey.secret
    return this.secretsByKeyId.get(tokenKeyId)
  }
}

interface JwtSecretSource {
  getOrThrow<T = string>(name: string): T
  get<T = string>(name: string): T | undefined
}

export function buildJwtKeyRing(secretSource: JwtSecretSource, purpose: JwtKeyPurpose): JwtKeyRing {
  const envNames = SECRET_ENV_NAMES[purpose]
  return new JwtKeyRing(
    secretSource.getOrThrow<string>(envNames.current),
    secretSource.get<string>(envNames.previous) || undefined,
  )
}

type PassportSecretCallback = (error: Error | null, secret?: string) => void

// passport-jwt turns a provider error into a plain 401, same as a bad signature.
export function buildPassportSecretProvider(keyRing: JwtKeyRing) {
  return (_request: unknown, rawToken: string, done: PassportSecretCallback): void => {
    const verificationSecret = keyRing.resolveVerificationSecret(rawToken)
    if (verificationSecret) done(null, verificationSecret)
    else done(new Error('Unknown signing key'))
  }
}
