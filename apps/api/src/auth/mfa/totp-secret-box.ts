import * as crypto from 'crypto'

// TOTP secrets must be recoverable to verify codes, so they cannot be hashed. They are
// encrypted with AES-256-GCM under TOTP_ENCRYPTION_KEY: a DB dump alone does not let
// anyone mint admin codes.
const CIPHER_ALGORITHM = 'aes-256-gcm'
const KEY_BYTES = 32
const IV_BYTES = 12
const FORMAT_VERSION = 'v1'

export function resolveTotpEncryptionKey(env: NodeJS.ProcessEnv): Buffer {
  const configuredKey = env.TOTP_ENCRYPTION_KEY?.trim()
  if (configuredKey) {
    const keyBytes = Buffer.from(configuredKey, 'base64')
    if (keyBytes.length !== KEY_BYTES) {
      throw new Error(
        'TOTP_ENCRYPTION_KEY must be 32 bytes, base64-encoded (openssl rand -base64 32)',
      )
    }
    return keyBytes
  }
  if (env.NODE_ENV === 'production') {
    throw new Error(
      'TOTP_ENCRYPTION_KEY is not set; admin two-factor sign-in cannot work without it',
    )
  }
  // Dev/test only: a stable key derived from the JWT secret so local admin 2FA works
  // without extra setup.
  return crypto
    .createHash('sha256')
    .update(`dev-totp-encryption-key:${env.JWT_SECRET ?? ''}`)
    .digest()
}

export function encryptTotpSecret(plainSecret: string, key: Buffer): string {
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv(CIPHER_ALGORITHM, key, iv)
  const ciphertext = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return [FORMAT_VERSION, iv, authTag, ciphertext]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64')))
    .join(':')
}

export function decryptTotpSecret(encryptedSecret: string, key: Buffer): string {
  const [formatVersion, ivBase64, authTagBase64, ciphertextBase64] = encryptedSecret.split(':')
  if (formatVersion !== FORMAT_VERSION || !ivBase64 || !authTagBase64 || !ciphertextBase64) {
    throw new Error('Unrecognised encrypted TOTP secret format')
  }
  const decipher = crypto.createDecipheriv(CIPHER_ALGORITHM, key, Buffer.from(ivBase64, 'base64'))
  decipher.setAuthTag(Buffer.from(authTagBase64, 'base64'))
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextBase64, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}
