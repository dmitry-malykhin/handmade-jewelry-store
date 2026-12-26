import * as crypto from 'crypto'
import { decryptTotpSecret, encryptTotpSecret, resolveTotpEncryptionKey } from './totp-secret-box'

const testKey = crypto.randomBytes(32)

describe('encryptTotpSecret / decryptTotpSecret', () => {
  it('round-trips a secret', () => {
    const encryptedSecret = encryptTotpSecret('JBSWY3DPEHPK3PXP', testKey)

    expect(encryptedSecret).not.toContain('JBSWY3DPEHPK3PXP')
    expect(decryptTotpSecret(encryptedSecret, testKey)).toBe('JBSWY3DPEHPK3PXP')
  })

  it('uses a fresh IV each time, so equal secrets do not look equal in the DB', () => {
    expect(encryptTotpSecret('JBSWY3DPEHPK3PXP', testKey)).not.toBe(
      encryptTotpSecret('JBSWY3DPEHPK3PXP', testKey),
    )
  })

  it('refuses to decrypt with another key', () => {
    const encryptedSecret = encryptTotpSecret('JBSWY3DPEHPK3PXP', testKey)

    expect(() => decryptTotpSecret(encryptedSecret, crypto.randomBytes(32))).toThrow()
  })

  it('refuses tampered ciphertext (GCM authentication)', () => {
    const [formatVersion, iv, authTag, ciphertext] = encryptTotpSecret(
      'JBSWY3DPEHPK3PXP',
      testKey,
    ).split(':')
    const tamperedBytes = Buffer.from(ciphertext!, 'base64')
    tamperedBytes[0] = tamperedBytes[0]! ^ 1
    const tamperedSecret = [formatVersion, iv, authTag, tamperedBytes.toString('base64')].join(':')

    expect(() => decryptTotpSecret(tamperedSecret, testKey)).toThrow()
  })
})

describe('resolveTotpEncryptionKey', () => {
  it('uses TOTP_ENCRYPTION_KEY when it is 32 base64 bytes', () => {
    const configuredKey = crypto.randomBytes(32)

    expect(
      resolveTotpEncryptionKey({ TOTP_ENCRYPTION_KEY: configuredKey.toString('base64') }),
    ).toEqual(configuredKey)
  })

  it('rejects a key of the wrong length', () => {
    expect(() =>
      resolveTotpEncryptionKey({ TOTP_ENCRYPTION_KEY: crypto.randomBytes(16).toString('base64') }),
    ).toThrow(/32 bytes/)
  })

  it('refuses to fall back to a derived key in production', () => {
    expect(() => resolveTotpEncryptionKey({ NODE_ENV: 'production', JWT_SECRET: 'x' })).toThrow(
      /TOTP_ENCRYPTION_KEY/,
    )
  })

  it('derives a stable dev key from JWT_SECRET outside production', () => {
    const devEnv = { NODE_ENV: 'development', JWT_SECRET: 'dev-secret' }

    expect(resolveTotpEncryptionKey(devEnv)).toEqual(resolveTotpEncryptionKey(devEnv))
    expect(resolveTotpEncryptionKey(devEnv)).toHaveLength(32)
  })
})
