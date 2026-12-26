import { IsOptional, IsString, Length } from 'class-validator'

export class MfaChallengeDto {
  @IsString()
  @Length(1, 2048)
  mfaToken!: string
}

export class VerifyMfaDto extends MfaChallengeDto {
  // 6 digits, tolerated with a space in the middle as authenticator apps display them
  @IsOptional()
  @IsString()
  @Length(6, 8)
  code?: string

  // XXXXX-XXXXX, dashes and spaces optional
  @IsOptional()
  @IsString()
  @Length(10, 16)
  recoveryCode?: string
}

export class ConfirmMfaEnrollmentDto extends MfaChallengeDto {
  @IsString()
  @Length(6, 8)
  code!: string
}
