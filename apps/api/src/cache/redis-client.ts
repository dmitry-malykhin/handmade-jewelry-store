import { Logger } from '@nestjs/common'
import { Redis } from 'ioredis'

export const REDIS_CLIENT = Symbol('REDIS_CLIENT')

// #83: Redis is optional. Without REDIS_URL the API keeps its previous behaviour:
// in-memory rate limiting and no response cache.
export function createRedisClient(redisUrl: string | undefined): Redis | null {
  if (!redisUrl) return null
  const logger = new Logger('Redis')
  const redisClient = new Redis(redisUrl, {
    // RESP2: ioredis 6 defaults to RESP3, which some managed Redis offerings and the
    // throttler storage's Lua reply handling do not expect.
    protocol: 2,
    // Fail fast while disconnected so a Redis outage degrades to "no cache" instead of
    // requests hanging in the offline queue.
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 5000,
  })
  // ioredis retries forever while Redis is down and emits 'error' on every attempt;
  // log only the first failure of each outage.
  let isDisconnectLogged = false
  redisClient.on('error', (error: Error & { code?: string }) => {
    if (isDisconnectLogged) return
    isDisconnectLogged = true
    // A refused dual-stack connect is an AggregateError with an empty message.
    logger.warn({ msg: 'redis.error', errorMessage: error.message || error.code || error.name })
  })
  redisClient.on('ready', () => {
    if (isDisconnectLogged) logger.log({ msg: 'redis.reconnected' })
    isDisconnectLogged = false
  })
  return redisClient
}
