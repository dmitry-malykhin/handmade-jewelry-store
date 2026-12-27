import { IsString } from 'class-validator'
import { IsAcceptablePassword } from './password.rules'

export class ResetPasswordDto {
  @IsString()
  token!: string

  @IsAcceptablePassword()
  newPassword!: string
}
