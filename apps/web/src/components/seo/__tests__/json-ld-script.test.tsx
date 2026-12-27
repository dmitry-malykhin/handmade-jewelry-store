import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { JsonLdScript } from '../json-ld-script'

const WEB_SOURCE_ROOT = path.resolve(__dirname, '../../..')

function listSourceFiles(directoryPath: string): string[] {
  return readdirSync(directoryPath).flatMap((entryName) => {
    const entryPath = path.join(directoryPath, entryName)
    if (statSync(entryPath).isDirectory()) {
      return entryName === '__tests__' ? [] : listSourceFiles(entryPath)
    }
    return /\.tsx?$/.test(entryName) ? [entryPath] : []
  })
}

describe('JsonLdScript', () => {
  it('keeps a hostile review inside the script element', () => {
    const { container } = render(
      <JsonLdScript
        jsonLd={{ '@type': 'Review', reviewBody: '</script><h1>Injected</h1>' }}
        nonce="test-nonce"
      />,
    )

    const jsonLdScript = container.querySelector('script[type="application/ld+json"]')
    expect(container.querySelector('h1')).toBeNull()
    expect(jsonLdScript?.getAttribute('nonce')).toBe('test-nonce')
    expect(JSON.parse(jsonLdScript?.textContent ?? '')).toEqual({
      '@type': 'Review',
      reviewBody: '</script><h1>Injected</h1>',
    })
  })

  it('is the only place that writes raw HTML for JSON-LD (#768)', () => {
    const filesWithUnescapedJsonLd = listSourceFiles(WEB_SOURCE_ROOT)
      .filter((sourceFilePath) =>
        /__html:\s*JSON\.stringify/.test(readFileSync(sourceFilePath, 'utf8')),
      )
      .map((sourceFilePath) => path.relative(WEB_SOURCE_ROOT, sourceFilePath))

    expect(filesWithUnescapedJsonLd).toEqual([])
  })
})
