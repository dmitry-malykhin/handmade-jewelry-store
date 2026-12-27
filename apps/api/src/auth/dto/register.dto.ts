import { Transform } from 'class-transformer'
import { Equals, IsEmail, MaxLength } from 'class-validator'
import { IsAcceptablePassword } from './password.rules'

export class RegisterDto {
  @IsEmail()
  // Trim whitespace before validation — prevents " user@test.com " creating duplicate accounts
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  // RFC 5321 limits email to 254 characters
  @MaxLength(254)
  email: string

  // Trim before length check — prevents passwords made entirely of whitespace
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsAcceptablePassword()
  password: string

  // GDPR Art. 7(1): evidenced consent required before processing.
  @Equals(true, { message: 'You must accept the Terms of Service and Privacy Policy' })
  termsAccepted: boolean
}
