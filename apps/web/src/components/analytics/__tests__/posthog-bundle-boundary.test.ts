import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const WEB_SOURCE_DIRECTORY = path.resolve(__dirname, '../../..')
// A value import (default or named, not `import type`) pulls posthog-js into the shared
// bundle for every visitor, before and regardless of analytics consent (#503).
const STATIC_POSTHOG_VALUE_IMPORT_PATTERN = /^import\s+(?!type\b)[^;]*?from\s+['"]posthog-js['"]/m

function listProductionSourceFiles(directoryPath: string): string[] {
  return readdirSync(directoryPath, { withFileTypes: true }).flatMap((directoryEntry) => {
    const entryPath = path.join(directoryPath, directoryEntry.name)
    if (directoryEntry.isDirectory()) {
      return directoryEntry.name === '__tests__' ? [] : listProductionSourceFiles(entryPath)
    }
    return /\.tsx?$/.test(directoryEntry.name) && !/\.(test|spec)\.tsx?$/.test(directoryEntry.name)
      ? [entryPath]
      : []
  })
}

describe('posthog-js bundle boundary', () => {
  it('is never imported as a value, so the SDK loads only after analytics consent', () => {
    const filesWithStaticPostHogImport = listProductionSourceFiles(WEB_SOURCE_DIRECTORY)
      .filter((sourceFilePath) =>
        STATIC_POSTHOG_VALUE_IMPORT_PATTERN.test(readFileSync(sourceFilePath, 'utf8')),
      )
      .map((sourceFilePath) => path.relative(WEB_SOURCE_DIRECTORY, sourceFilePath))

    expect(filesWithStaticPostHogImport).toEqual([])
  })
})
