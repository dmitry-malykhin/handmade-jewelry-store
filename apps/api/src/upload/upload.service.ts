import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PutObjectCommand, S3Client, type S3ClientConfig } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { randomUUID } from 'crypto'
import type { AllowedImageContentType } from './dto/presigned-url-request.dto'
import type { PresignedUrlResponseDto } from './dto/presigned-url-response.dto'

const PRESIGNED_URL_TTL_SECONDS = 300 // 5 minutes

// Extension follows the validated content type, never the client file name (#770).
const FILE_EXTENSION_BY_CONTENT_TYPE: Record<AllowedImageContentType, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
}

// The presigner leaves standard headers unsigned unless listed here. Signing them makes
// S3 and R2 reject an upload whose size or type differs from what the admin requested.
const SIGNED_UPLOAD_HEADERS = new Set(['content-length', 'content-type'])

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name)

  constructor(private readonly configService: ConfigService) {}

  // Lazy so dev starts without S3 credentials. AWS_S3_ENDPOINT picks between
  // AWS S3 (unset) and any S3-compatible service like R2 (set + path-style).
  private buildS3Client(): S3Client {
    const config: S3ClientConfig = {
      region: this.configService.getOrThrow<string>('AWS_REGION'),
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
        secretAccessKey: this.configService.getOrThrow<string>('AWS_SECRET_ACCESS_KEY'),
      },
    }

    const customEndpoint = this.configService.get<string>('AWS_S3_ENDPOINT')
    if (customEndpoint) {
      config.endpoint = customEndpoint
      config.forcePathStyle = true
    }

    return new S3Client(config)
  }

  async generatePresignedUrl(
    contentType: AllowedImageContentType,
    fileSizeBytes: number,
  ): Promise<PresignedUrlResponseDto> {
    const bucketName = this.configService.getOrThrow<string>('AWS_S3_BUCKET')
    const publicUrlPrefix = this.configService.getOrThrow<string>('AWS_S3_PUBLIC_URL_PREFIX')

    const s3Key = `products/${randomUUID()}${FILE_EXTENSION_BY_CONTENT_TYPE[contentType]}`

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: s3Key,
      ContentType: contentType,
      ContentLength: fileSizeBytes,
    })

    try {
      const s3Client = this.buildS3Client()
      const uploadUrl = await getSignedUrl(s3Client, command, {
        expiresIn: PRESIGNED_URL_TTL_SECONDS,
        signableHeaders: SIGNED_UPLOAD_HEADERS,
      })
      const publicUrl = `${publicUrlPrefix}/${s3Key}`

      return { uploadUrl, publicUrl }
    } catch (error) {
      this.logger.error('Failed to generate presigned URL', { error, s3Key })
      throw new InternalServerErrorException('Failed to generate upload URL')
    }
  }
}
