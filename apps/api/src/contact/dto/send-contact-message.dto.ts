import {
  IsEmail,
  IsEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator'

// name and subject end up on one line (e-mail subject, "From" row): a line break there is
// never legitimate and only serves header or layout injection (#760).
const SINGLE_LINE_TEXT_PATTERN = /^[^\u0000-\u001f\u007f]*$/
const SINGLE_LINE_TEXT_MESSAGE = '$property must not contain line breaks or control characters'

export class SendContactMessageDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE })
  name: string

  @IsEmail()
  @MaxLength(254)
  email: string

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  @Matches(SINGLE_LINE_TEXT_PATTERN, { message: SINGLE_LINE_TEXT_MESSAGE })
  subject: string

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  message: string

  // Honeypot — @IsEmpty rejects (400) any non-empty value; real users never see it.
  @IsOptional()
  @IsEmpty()
  website?: string

  // Checked by TurnstileGuard before validation runs; declared so the whitelist keeps it.
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  turnstileToken?: string
}
