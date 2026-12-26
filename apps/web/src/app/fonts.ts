import localFont from 'next/font/local'

// Self-hosted (#723): next/font/google downloads from Google at build time and
// intermittently broke CI builds. Files are the upstream variable fonts (google/fonts,
// OFL) limited to the weights we use and split by script, as Google serves them.
//
// Each script is its own family with a unicode-range, so EN/ES pages never download
// the cyrillic files. In the font stack the cyrillic family goes first and has no
// fallback face: otherwise the latin family's local fallback (it covers Cyrillic)
// would win and the cyrillic web font would never load.
//
// next/font only accepts literals in these calls, hence the repeated unicode ranges
// (Google Fonts' `latin` and `cyrillic` sets; keep in sync with the subset files).

export const cormorantGaramondLatin = localFont({
  src: [
    { path: '../fonts/cormorant-garamond-latin-wght.woff2', weight: '300 400', style: 'normal' },
    {
      path: '../fonts/cormorant-garamond-italic-latin-wght.woff2',
      weight: '300 400',
      style: 'italic',
    },
  ],
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0301, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-cormorant',
})

export const cormorantGaramondCyrillic = localFont({
  src: [
    { path: '../fonts/cormorant-garamond-cyrillic-wght.woff2', weight: '300 400', style: 'normal' },
    {
      path: '../fonts/cormorant-garamond-italic-cyrillic-wght.woff2',
      weight: '300 400',
      style: 'italic',
    },
  ],
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
  variable: '--font-cormorant-cyrillic',
})

export const jostLatin = localFont({
  src: [{ path: '../fonts/jost-latin-wght.woff2', weight: '200 500', style: 'normal' }],
  display: 'swap',
  adjustFontFallback: 'Arial',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0301, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
  variable: '--font-jost',
})

export const jostCyrillic = localFont({
  src: [{ path: '../fonts/jost-cyrillic-wght.woff2', weight: '200 500', style: 'normal' }],
  display: 'swap',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
  variable: '--font-jost-cyrillic',
})

export const fontVariableClassNames = [
  cormorantGaramondLatin.variable,
  cormorantGaramondCyrillic.variable,
  jostLatin.variable,
  jostCyrillic.variable,
].join(' ')
