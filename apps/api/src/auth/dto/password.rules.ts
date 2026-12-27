import { applyDecorators } from '@nestjs/common'
import { IsString, Matches, MinLength, ValidateBy } from 'class-validator'
import {
  PASSWORD_COMPLEXITY_PATTERN,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  getUtf8ByteLength,
} from '@jewelry/shared'

function MaxUtf8Bytes(maxBytes: number): PropertyDecorator {
  return ValidateBy({
    name: 'maxUtf8Bytes',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && getUtf8ByteLength(value) <= maxBytes,
      defaultMessage: () => `$property must be at most ${maxBytes} bytes`,
    },
  })
}

// Every endpoint that sets a password (register, reset, change) uses this, so the
// bcrypt 72-byte limit can never again be enforced on one path and forgotten on another (#765).
export function IsAcceptablePassword(): PropertyDecorator {
  return applyDecorators(
    IsString(),
    MinLength(PASSWORD_MIN_LENGTH),
    MaxUtf8Bytes(PASSWORD_MAX_BYTES),
    Matches(PASSWORD_COMPLEXITY_PATTERN, {
      message:
        'Password must contain at least one uppercase letter, one lowercase letter, and one number',
    }),
  )
}
