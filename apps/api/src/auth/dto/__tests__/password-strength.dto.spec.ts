import { validate } from 'class-validator'
import { plainToInstance } from 'class-transformer'
import { RegisterDto } from '../register.dto'
import { ResetPasswordDto } from '../reset-password.dto'
import { ChangePasswordDto } from '../change-password.dto'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/auth')
  await $allureSubSuite('password-strength.dto')
  await $allureSeverity('normal')
})

describe('RegisterDto password strength validation', () => {
  function buildRegisterDto(password: string) {
    return plainToInstance(RegisterDto, { email: 'test@example.com', password })
  }

  it('accepts a password with lowercase, uppercase, and digit', async () => {
    const errors = await validate(buildRegisterDto('ValidPass1'))
    const passwordErrors = errors.filter((error) => error.property === 'password')
    expect(passwordErrors).toHaveLength(0)
  })

  it('rejects a password with no uppercase letter', async () => {
    const errors = await validate(buildRegisterDto('nouppercase1'))
    const passwordErrors = errors.filter((error) => error.property === 'password')
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('rejects a password with no lowercase letter', async () => {
    const errors = await validate(buildRegisterDto('NOLOWERCASE1'))
    const passwordErrors = errors.filter((error) => error.property === 'password')
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('rejects a password with no digit', async () => {
    const errors = await validate(buildRegisterDto('NoDigitHere'))
    const passwordErrors = errors.filter((error) => error.property === 'password')
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('rejects a password shorter than 8 characters', async () => {
    const errors = await validate(buildRegisterDto('Ab1'))
    const passwordErrors = errors.filter((error) => error.property === 'password')
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('accepts a long password with all character classes', async () => {
    const errors = await validate(buildRegisterDto('SuperSecure123!Password'))
    const passwordErrors = errors.filter((error) => error.property === 'password')
    expect(passwordErrors).toHaveLength(0)
  })
})

describe('ResetPasswordDto password strength validation', () => {
  function buildResetPasswordDto(newPassword: string) {
    return plainToInstance(ResetPasswordDto, { token: 'some-token', newPassword })
  }

  it('accepts a password with lowercase, uppercase, and digit', async () => {
    const errors = await validate(buildResetPasswordDto('ValidPass1'))
    const passwordErrors = errors.filter((error) => error.property === 'newPassword')
    expect(passwordErrors).toHaveLength(0)
  })

  it('rejects a password with no uppercase letter', async () => {
    const errors = await validate(buildResetPasswordDto('nouppercase1'))
    const passwordErrors = errors.filter((error) => error.property === 'newPassword')
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('rejects a password with no digit', async () => {
    const errors = await validate(buildResetPasswordDto('NoDigitHere'))
    const passwordErrors = errors.filter((error) => error.property === 'newPassword')
    expect(passwordErrors.length).toBeGreaterThan(0)
  })
})

describe('password byte limit (bcrypt silently truncates past 72 bytes)', () => {
  const passwordOfExactly72Bytes = 'Aa1' + 'a'.repeat(69)
  // 26 Cyrillic letters = 52 bytes, + 'Aa1' + 18 ASCII = 73 bytes while only 47 characters long.
  const multibytePasswordOf73Bytes = 'Aa1' + 'ж'.repeat(26) + 'b'.repeat(18)

  async function findPasswordErrors(dtoClass: new () => object, payload: object, field: string) {
    const errors = await validate(plainToInstance(dtoClass, payload))
    return errors.filter((error) => error.property === field)
  }

  it('accepts a password of exactly 72 bytes on register', async () => {
    const passwordErrors = await findPasswordErrors(
      RegisterDto,
      { email: 'test@example.com', password: passwordOfExactly72Bytes },
      'password',
    )
    expect(passwordErrors).toHaveLength(0)
  })

  it('rejects a short multibyte password that exceeds 72 bytes on register', async () => {
    expect(multibytePasswordOf73Bytes.length).toBeLessThan(72)
    const passwordErrors = await findPasswordErrors(
      RegisterDto,
      { email: 'test@example.com', password: multibytePasswordOf73Bytes },
      'password',
    )
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('rejects a password over 72 bytes on reset', async () => {
    const passwordErrors = await findPasswordErrors(
      ResetPasswordDto,
      { token: 'some-token', newPassword: multibytePasswordOf73Bytes },
      'newPassword',
    )
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('rejects a new password over 72 bytes on change', async () => {
    const passwordErrors = await findPasswordErrors(
      ChangePasswordDto,
      { currentPassword: 'OldPass1', newPassword: multibytePasswordOf73Bytes },
      'newPassword',
    )
    expect(passwordErrors.length).toBeGreaterThan(0)
  })

  it('rejects a current password longer than 1024 characters on change', async () => {
    const passwordErrors = await findPasswordErrors(
      ChangePasswordDto,
      { currentPassword: 'a'.repeat(1025), newPassword: 'ValidPass1' },
      'currentPassword',
    )
    expect(passwordErrors.length).toBeGreaterThan(0)
  })
})
