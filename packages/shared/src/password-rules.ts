// One definition of an acceptable password for the API DTOs and the web forms (#765).

export const PASSWORD_MIN_LENGTH = 8

// bcrypt only reads the first 72 bytes; a longer password would be silently cut, so
// "passphrase + anything" would log in. Bytes, not characters: "é" is 2, an emoji is 4.
export const PASSWORD_MAX_BYTES = 72

export const PASSWORD_COMPLEXITY_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).*$/

export const PASSWORD_BREACHED_ERROR_CODE = 'PASSWORD_BREACHED'

export function getUtf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length
}
