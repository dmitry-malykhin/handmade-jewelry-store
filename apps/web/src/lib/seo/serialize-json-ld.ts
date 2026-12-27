// JSON.stringify leaves '<' as is, so a review comment containing </script> would end the
// JSON-LD element early and render as HTML (#768). Unicode escapes keep the JSON identical
// for parsers. U+2028/U+2029 are valid in JSON but break older JS parsers.
const JSON_LD_UNSAFE_CHARACTERS: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
}

export function serializeJsonLd(jsonLd: object): string {
  return JSON.stringify(jsonLd).replace(
    /[<>&\u2028\u2029]/g,
    (unsafeCharacter) => JSON_LD_UNSAFE_CHARACTERS[unsafeCharacter] ?? unsafeCharacter,
  )
}
