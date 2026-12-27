import type { ExecutionContext } from '@nestjs/common'
import type { ThrottlerOptions } from '@nestjs/throttler'

const ONE_MINUTE_MS = 60_000
const ONE_DAY_MS = 86_400_000

export const CONTACT_DAILY_THROTTLER = 'contactDaily'
export const NEWSLETTER_DAILY_THROTTLER = 'newsletterDaily'
export const DISCOUNTS_DAILY_THROTTLER = 'discountsDaily'
export const ORDERS_DAILY_THROTTLER = 'ordersDaily'

// Key @Throttle() writes per throttler name. @nestjs/throttler v6 keeps its constants
// private; rate-limit.spec.ts fails if the library ever renames it.
const THROTTLER_LIMIT_METADATA_PREFIX = 'THROTTLER:LIMIT'

function hasRouteLimitFor(throttlerName: string, context: ExecutionContext): boolean {
  const metadataKey = THROTTLER_LIMIT_METADATA_PREFIX + throttlerName
  return (
    Reflect.getMetadata(metadataKey, context.getHandler()) !== undefined ||
    Reflect.getMetadata(metadataKey, context.getClass()) !== undefined
  )
}

// The guard applies every named throttler to every route; @Throttle only overrides the
// numbers. Without skipIf a 20/day cap meant for the contact form would hit the whole API.
function buildOptInDailyThrottler(throttlerName: string): ThrottlerOptions {
  return {
    name: throttlerName,
    ttl: ONE_DAY_MS,
    limit: 20,
    skipIf: (context) => !hasRouteLimitFor(throttlerName, context),
  }
}

export function buildApiThrottlers(): ThrottlerOptions[] {
  return [
    { name: 'default', ttl: ONE_MINUTE_MS, limit: 60 },
    buildOptInDailyThrottler(CONTACT_DAILY_THROTTLER),
    buildOptInDailyThrottler(NEWSLETTER_DAILY_THROTTLER),
    buildOptInDailyThrottler(DISCOUNTS_DAILY_THROTTLER),
    buildOptInDailyThrottler(ORDERS_DAILY_THROTTLER),
  ]
}
