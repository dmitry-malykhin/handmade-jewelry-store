import { createHash } from 'crypto'
import { Inject, Injectable, Logger } from '@nestjs/common'
import type { Redis } from 'ioredis'
import { REDIS_CLIENT } from './redis-client'

export type CatalogCacheScope = 'products-list' | 'product' | 'categories'

// TTLs from #83. They only bound staleness if an invalidation is ever missed;
// every catalog write bumps the version below and makes old entries unreachable.
export const CATALOG_CACHE_TTL_SECONDS: Record<CatalogCacheScope, number> = {
  'products-list': 5 * 60,
  product: 10 * 60,
  categories: 30 * 60,
}

const CATALOG_VERSION_KEY = 'catalog:version'

@Injectable()
export class CatalogCacheService {
  private readonly logger = new Logger(CatalogCacheService.name)

  constructor(@Inject(REDIS_CLIENT) private readonly redisClient: Redis | null) {}

  // Results are stored as JSON, so callers must only cache what goes straight into an
  // HTTP response: Date values come back as ISO strings, exactly as the client sees them.
  async getOrLoad<T>(
    scope: CatalogCacheScope,
    cacheKeyInput: unknown,
    loadFromDatabase: () => Promise<T>,
  ): Promise<T> {
    // While disconnected every Redis call fails immediately; skipping it keeps an outage
    // from logging a warning per catalog request.
    if (!this.redisClient || this.redisClient.status !== 'ready') return loadFromDatabase()

    let cacheKey: string
    try {
      cacheKey = await this.buildCacheKey(scope, cacheKeyInput)
      const cachedJson = await this.redisClient.get(cacheKey)
      if (cachedJson !== null) return JSON.parse(cachedJson) as T
    } catch (error) {
      this.logRedisFailure('read', error)
      return loadFromDatabase()
    }

    const freshValue = await loadFromDatabase()
    try {
      await this.redisClient.set(
        cacheKey,
        JSON.stringify(freshValue),
        'EX',
        CATALOG_CACHE_TTL_SECONDS[scope],
      )
    } catch (error) {
      this.logRedisFailure('write', error)
    }
    return freshValue
  }

  // Bumping one counter invalidates every cached product, list and category at once,
  // with no key scan: new reads build keys with the new version.
  async invalidateCatalog(): Promise<void> {
    if (!this.redisClient) return
    try {
      await this.redisClient.incr(CATALOG_VERSION_KEY)
    } catch (error) {
      this.logRedisFailure('invalidate', error)
    }
  }

  private async buildCacheKey(scope: CatalogCacheScope, cacheKeyInput: unknown): Promise<string> {
    const catalogVersion = (await this.redisClient?.get(CATALOG_VERSION_KEY)) ?? '0'
    const inputDigest = createHash('sha256')
      .update(JSON.stringify(cacheKeyInput ?? null))
      .digest('hex')
      .slice(0, 32)
    return `catalog:v${catalogVersion}:${scope}:${inputDigest}`
  }

  private logRedisFailure(operation: string, error: unknown): void {
    this.logger.warn({
      msg: 'catalog_cache.redis_failure',
      operation,
      errorMessage: error instanceof Error ? error.message : String(error),
    })
  }
}
