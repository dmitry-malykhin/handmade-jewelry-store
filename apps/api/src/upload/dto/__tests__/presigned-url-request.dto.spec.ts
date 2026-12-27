import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { MAX_UPLOAD_FILE_SIZE_BYTES, PresignedUrlRequestDto } from '../presigned-url-request.dto'

async function findInvalidFields(payload: object): Promise<string[]> {
  const errors = await validate(plainToInstance(PresignedUrlRequestDto, payload))
  return errors.map((error) => error.property)
}

describe('PresignedUrlRequestDto (#770)', () => {
  it('accepts an allowed image type with a size up to 5 MB', async () => {
    await expect(
      findInvalidFields({ contentType: 'image/png', fileSizeBytes: MAX_UPLOAD_FILE_SIZE_BYTES }),
    ).resolves.toEqual([])
  })

  it('rejects a file over 5 MB before any URL is signed', async () => {
    await expect(
      findInvalidFields({
        contentType: 'image/png',
        fileSizeBytes: MAX_UPLOAD_FILE_SIZE_BYTES + 1,
      }),
    ).resolves.toEqual(['fileSizeBytes'])
  })

  it.each([0, -1, 1.5, '2048'])('rejects a size of %p', async (invalidFileSize) => {
    await expect(
      findInvalidFields({ contentType: 'image/png', fileSizeBytes: invalidFileSize }),
    ).resolves.toEqual(['fileSizeBytes'])
  })

  it('rejects a content type outside the image allowlist', async () => {
    await expect(
      findInvalidFields({ contentType: 'text/html', fileSizeBytes: 2048 }),
    ).resolves.toEqual(['contentType'])
  })
})
