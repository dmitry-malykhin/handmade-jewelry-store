// Copy of Next 15.5's HTML_LIMITED_BOT_UA_RE: setting htmlLimitedBots replaces that list
// instead of extending it, so it has to be repeated here.
const NEXT_DEFAULT_HTML_LIMITED_BOTS =
  '[\\w-]+-Google|Google-[\\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight'

// Crawlers that feed our revenue channels or audits. Googlebot runs JS and would get the
// streamed <head> by default; we still block for it so indexing never depends on the
// render queue. Explicit names, not a generic "bot": phone models like CUBOT contain it.
const STORE_CRAWLERS_AND_AUDITS = [
  'Googlebot',
  'Pinterestbot',
  'Pinterest',
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'PerplexityBot',
  'Amazonbot',
  'PetalBot',
  'SemrushBot',
  'AhrefsBot',
  'Lighthouse',
  'HeadlessChrome',
  'PTST',
]

// #506: only these user agents wait for generateMetadata before the first byte. Real
// visitors get streamed HTML, with metadata appended once it resolves.
export const BLOCKING_METADATA_USER_AGENTS = new RegExp(
  [NEXT_DEFAULT_HTML_LIMITED_BOTS, ...STORE_CRAWLERS_AND_AUDITS].join('|'),
  'i',
)
