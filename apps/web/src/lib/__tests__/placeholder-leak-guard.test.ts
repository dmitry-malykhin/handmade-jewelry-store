import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const WEB_SOURCE_DIRECTORY = path.resolve(__dirname, '../..')
const PLACEHOLDER_REFERENCE_PATTERN = /placeholder-product|PlaceholderProductImage/

// A placeholder in metadata, structured data, the sitemap or a feed reads as a misleading
// listing to Google Merchant Center and Pinterest (#846).
const FILES_THAT_MUST_NEVER_REFERENCE_THE_PLACEHOLDER = [
  'lib/feed',
  'lib/seo',
  'app/sitemap.ts',
  'app/opengraph-image.tsx',
  'app/twitter-image.tsx',
  'app/[locale]/opengraph-image.tsx',
]

function listSourceFiles(entryPath: string): string[] {
  const absolutePath = path.join(WEB_SOURCE_DIRECTORY, entryPath)
  if (!/\.tsx?$/.test(absolutePath)) {
    return readdirSync(absolutePath, { withFileTypes: true }).flatMap((directoryEntry) =>
      directoryEntry.name === '__tests__'
        ? []
        : listSourceFiles(path.join(entryPath, directoryEntry.name)),
    )
  }
  return [absolutePath]
}

describe('product placeholder', () => {
  it.each(FILES_THAT_MUST_NEVER_REFERENCE_THE_PLACEHOLDER)(
    'is not referenced from %s',
    (guardedPath) => {
      const referencingFiles = listSourceFiles(guardedPath).filter((sourceFilePath) =>
        PLACEHOLDER_REFERENCE_PATTERN.test(readFileSync(sourceFilePath, 'utf8')),
      )

      expect(referencingFiles).toEqual([])
    },
  )
})
