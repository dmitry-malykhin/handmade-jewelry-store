import { IsIn, IsInt, Max, Min } from 'class-validator'

const ALLOWED_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type AllowedImageContentType = (typeof ALLOWED_CONTENT_TYPES)[number]

export const MAX_UPLOAD_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB

export class PresignedUrlRequestDto {
  @IsIn(ALLOWED_CONTENT_TYPES, {
    message: `contentType must be one of: ${ALLOWED_CONTENT_TYPES.join(', ')}`,
  })
  contentType: AllowedImageContentType

  // Signed into the URL as Content-Length, so storage rejects a body of any other size.
  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD_FILE_SIZE_BYTES)
  fileSizeBytes: number
}
