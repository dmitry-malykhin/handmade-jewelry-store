import { IsString, MaxLength } from 'class-validator'
import { IsAcceptablePassword } from './password.rules'

export class ChangePasswordDto {
  @IsString()
  // Generous cap only to bound bcrypt.compare input; older passwords may predate the byte rule.
  @MaxLength(1024)
  currentPassword!: string

  @IsAcceptablePassword()
  newPassword!: string
}
