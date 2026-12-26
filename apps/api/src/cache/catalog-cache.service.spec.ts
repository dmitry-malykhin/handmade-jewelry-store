import type { Redis } from 'ioredis'
import { CATALOG_CACHE_TTL_SECONDS, CatalogCacheService } from './catalog-cache.service'

class InMemoryRedisStub {
  readonly storedValues = new Map<string, string>()
  readonly expirySecondsByKey = new Map<string, number>()
  isFailing = false
  status = 'ready'

  async get(key: string): Promise<string | null> {
    this.failIfDown()
    return this.storedValues.get(key) ?? null
  }

  async set(key: string, value: string, _expiryMode: 'EX', expirySeconds: number) {
    this.failIfDown()
    this.storedValues.set(key, value)
    this.expirySecondsByKey.set(key, expirySeconds)
    return 'OK'
  }

  async incr(key: string): Promise<number> {
    this.failIfDown()
    const nextValue = Number(this.storedValues.get(key) ?? '0') + 1
    this.storedValues.set(key, String(nextValue))
    return nextValue
  }

  private failIfDown(): void {
    if (this.isFailing) throw new Error('Connection is closed.')
  }
}

describe('CatalogCacheService (#83)', () => {
  let redisStub: InMemoryRedisStub
  let catalogCacheService: CatalogCacheService

  beforeEach(() => {
    redisStub = new InMemoryRedisStub()
    catalogCacheService = new CatalogCacheService(redisStub as unknown as Redis)
  })

  it('loads from the database once and serves the next read from Redis', async () => {
    const loadProductFromDatabase = jest.fn().mockResolvedValue({ slug: 'moonstone-ring' })

    await catalogCacheService.getOrLoad('product', 'moonstone-ring', loadProductFromDatabase)
    const cachedProduct = await catalogCacheService.getOrLoad(
      'product',
      'moonstone-ring',
      loadProductFromDatabase,
    )

    expect(cachedProduct).toEqual({ slug: 'moonstone-ring' })
    expect(loadProductFromDatabase).toHaveBeenCalledTimes(1)
  })

  it('stores each scope with its own TTL', async () => {
    await catalogCacheService.getOrLoad('categories', 'all', async () => [])

    expect([...redisStub.expirySecondsByKey.values()]).toEqual([
      CATALOG_CACHE_TTL_SECONDS.categories,
    ])
  })

  it('keeps different query inputs apart', async () => {
    const loadProductsPage = jest
      .fn()
      .mockResolvedValueOnce({ page: 1 })
      .mockResolvedValueOnce({ page: 2 })

    const firstPage = await catalogCacheService.getOrLoad(
      'products-list',
      { page: 1 },
      loadProductsPage,
    )
    const secondPage = await catalogCacheService.getOrLoad(
      'products-list',
      { page: 2 },
      loadProductsPage,
    )

    expect(firstPage).toEqual({ page: 1 })
    expect(secondPage).toEqual({ page: 2 })
  })

  it('serves fresh data after the catalog is invalidated', async () => {
    const loadProductFromDatabase = jest
      .fn()
      .mockResolvedValueOnce({ title: 'Old title' })
      .mockResolvedValueOnce({ title: 'New title' })

    await catalogCacheService.getOrLoad('product', 'ring', loadProductFromDatabase)
    await catalogCacheService.invalidateCatalog()
    const productAfterEdit = await catalogCacheService.getOrLoad(
      'product',
      'ring',
      loadProductFromDatabase,
    )

    expect(productAfterEdit).toEqual({ title: 'New title' })
  })

  it('does not cache a load that throws, such as a 404 for an unknown slug', async () => {
    const productNotFound = new Error('Product not found')

    await expect(
      catalogCacheService.getOrLoad('product', 'missing', () => Promise.reject(productNotFound)),
    ).rejects.toBe(productNotFound)
    expect(redisStub.storedValues.size).toBe(0)
  })

  it('falls back to the database when Redis is down instead of failing the request', async () => {
    redisStub.isFailing = true

    await expect(
      catalogCacheService.getOrLoad('product', 'ring', async () => ({ slug: 'ring' })),
    ).resolves.toEqual({ slug: 'ring' })
    await expect(catalogCacheService.invalidateCatalog()).resolves.toBeUndefined()
  })

  it('skips Redis while it is disconnected so an outage does not fail every read', async () => {
    redisStub.status = 'reconnecting'
    const loadProduct = jest.fn().mockResolvedValue({ slug: 'ring' })

    await catalogCacheService.getOrLoad('product', 'ring', loadProduct)

    expect(loadProduct).toHaveBeenCalledTimes(1)
    expect(redisStub.storedValues.size).toBe(0)
  })

  it('passes every read straight to the database when Redis is not configured', async () => {
    const cacheWithoutRedis = new CatalogCacheService(null)
    const loadProductFromDatabase = jest.fn().mockResolvedValue({ slug: 'ring' })

    await cacheWithoutRedis.getOrLoad('product', 'ring', loadProductFromDatabase)
    await cacheWithoutRedis.getOrLoad('product', 'ring', loadProductFromDatabase)

    expect(loadProductFromDatabase).toHaveBeenCalledTimes(2)
  })
})
