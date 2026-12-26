import * as bcrypt from 'bcrypt'
import {
  hashPassword,
  needsPasswordRehash,
  PASSWORD_HASH_COST,
  verifyPassword,
} from './password-hash'

describe('password-hash', () => {
  it('hashes with the shared cost and verifies the original password', async () => {
    const passwordHash = await hashPassword('Str0ngPassw0rd')

    expect(bcrypt.getRounds(passwordHash)).toBe(PASSWORD_HASH_COST)
    await expect(verifyPassword('Str0ngPassw0rd', passwordHash)).resolves.toBe(true)
    await expect(verifyPassword('wrong-password', passwordHash)).resolves.toBe(false)
  })

  it('uses cost 12 or higher', () => {
    expect(PASSWORD_HASH_COST).toBeGreaterThanOrEqual(12)
  })

  it('flags hashes made with a lower cost for rehash', async () => {
    const legacyCost10Hash = await bcrypt.hash('Str0ngPassw0rd', 10)

    expect(needsPasswordRehash(legacyCost10Hash)).toBe(true)
  })

  it('does not flag hashes made with the current cost', async () => {
    const currentHash = await hashPassword('Str0ngPassw0rd')

    expect(needsPasswordRehash(currentHash)).toBe(false)
  })

  it('does not flag a value that is not a bcrypt hash', () => {
    expect(needsPasswordRehash('not-a-bcrypt-hash')).toBe(false)
  })
})
