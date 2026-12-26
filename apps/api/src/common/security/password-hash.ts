import * as bcrypt from 'bcrypt'

// #707: one cost for every password write (register, reset, change, seed) and for the
// login timing dummy hash. OWASP Password Storage Cheat Sheet: bcrypt cost >= 10, 12+
// preferred. Raising it later upgrades existing users through needsPasswordRehash.
export const PASSWORD_HASH_COST = 12

export function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, PASSWORD_HASH_COST)
}

export function verifyPassword(plainPassword: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash)
}

export function needsPasswordRehash(passwordHash: string): boolean {
  try {
    return bcrypt.getRounds(passwordHash) < PASSWORD_HASH_COST
  } catch {
    return false
  }
}
