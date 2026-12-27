import { InternalServerErrorException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import { S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { UploadService } from './upload.service'
import {
  suite as $allureSuite,
  subSuite as $allureSubSuite,
  severity as $allureSeverity,
} from 'allure-js-commons'

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(),
}))

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({})),
  PutObjectCommand: jest.fn().mockImplementation((input) => ({ input })),
}))

const mockGetSignedUrl = jest.mocked(getSignedUrl)
const mockS3Client = jest.mocked(S3Client)

// Default AWS S3 config (no custom endpoint).
const defaultConfigMap: Record<string, string> = {
  AWS_S3_BUCKET: 'test-bucket',
  AWS_S3_PUBLIC_URL_PREFIX: 'https://test-bucket.s3.us-east-1.amazonaws.com',
  AWS_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'test-key-id',
  AWS_SECRET_ACCESS_KEY: 'test-secret',
}

function buildMockConfigService(extraConfig: Record<string, string> = {}) {
  const configMap = { ...defaultConfigMap, ...extraConfig }
  return {
    getOrThrow: jest.fn((key: string) => {
      const value = configMap[key]
      if (value === undefined) throw new Error(`Config key not set: ${key}`)
      return value
    }),
    get: jest.fn((key: string) => configMap[key]),
  }
}

async function buildUploadService(extraConfig: Record<string, string> = {}) {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      UploadService,
      { provide: ConfigService, useValue: buildMockConfigService(extraConfig) },
    ],
  }).compile()
  return module.get<UploadService>(UploadService)
}

beforeEach(async () => {
  if (!process.env.CI) return
  await $allureSuite('api/upload')
  await $allureSubSuite('upload.service')
  await $allureSeverity('normal')
})

describe('UploadService', () => {
  let uploadService: UploadService

  beforeEach(async () => {
    uploadService = await buildUploadService()
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('generatePresignedUrl', () => {
    it('returns uploadUrl and publicUrl with correct s3 key format', async () => {
      const mockSignedUrl =
        'https://test-bucket.s3.amazonaws.com/products/uuid.jpg?X-Amz-Signature=abc'
      mockGetSignedUrl.mockResolvedValue(mockSignedUrl)

      const result = await uploadService.generatePresignedUrl('image/jpeg', 2048)

      expect(result.uploadUrl).toBe(mockSignedUrl)
      // publicUrl must follow products/{uuid}.{ext} pattern
      expect(result.publicUrl).toMatch(
        /^https:\/\/test-bucket\.s3\.us-east-1\.amazonaws\.com\/products\/[a-f0-9-]{36}\.jpg$/,
      )
    })

    it.each([
      ['image/jpeg', '.jpg'],
      ['image/png', '.png'],
      ['image/webp', '.webp'],
    ] as const)(
      'derives the key extension from %s, never from a file name',
      async (contentType, extension) => {
        mockGetSignedUrl.mockResolvedValue('https://signed-url')

        const result = await uploadService.generatePresignedUrl(contentType, 2048)

        expect(result.publicUrl.endsWith(extension)).toBe(true)
      },
    )

    it('signs the exact size and content type so storage rejects any other body (#770)', async () => {
      mockGetSignedUrl.mockResolvedValue('https://signed-url')

      await uploadService.generatePresignedUrl('image/png', 2048)

      const [, signedCommand, presignOptions] = mockGetSignedUrl.mock.calls[0] ?? []
      expect((signedCommand as unknown as { input: Record<string, unknown> }).input).toEqual(
        expect.objectContaining({ ContentType: 'image/png', ContentLength: 2048 }),
      )
      expect(presignOptions?.signableHeaders).toEqual(new Set(['content-length', 'content-type']))
    })

    it('throws InternalServerErrorException when getSignedUrl fails', async () => {
      mockGetSignedUrl.mockRejectedValue(new Error('AWS credentials invalid'))

      await expect(uploadService.generatePresignedUrl('image/jpeg', 2048)).rejects.toThrow(
        InternalServerErrorException,
      )
    })
  })

  describe('S3 provider configuration', () => {
    it('omits endpoint when AWS_S3_ENDPOINT is unset (default AWS S3)', async () => {
      mockGetSignedUrl.mockResolvedValue('https://signed-url')

      await uploadService.generatePresignedUrl('image/jpeg', 2048)

      const passedConfig = mockS3Client.mock.calls[0]?.[0]
      expect(passedConfig?.endpoint).toBeUndefined()
      expect(passedConfig?.forcePathStyle).toBeUndefined()
    })

    it('passes custom endpoint + forcePathStyle when AWS_S3_ENDPOINT is set (R2)', async () => {
      const r2Service = await buildUploadService({
        AWS_S3_ENDPOINT: 'https://abcdef.r2.cloudflarestorage.com',
      })
      mockGetSignedUrl.mockResolvedValue('https://signed-url')

      await r2Service.generatePresignedUrl('image/jpeg', 2048)

      const passedConfig = mockS3Client.mock.calls.at(-1)?.[0]
      expect(passedConfig?.endpoint).toBe('https://abcdef.r2.cloudflarestorage.com')
      expect(passedConfig?.forcePathStyle).toBe(true)
    })
  })
})
