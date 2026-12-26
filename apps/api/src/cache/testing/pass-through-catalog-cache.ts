import { CatalogCacheService } from '../catalog-cache.service'

// Behaves like the cache with no Redis configured: every read hits the loader.
export function createPassThroughCatalogCacheProvider() {
  return {
    provide: CatalogCacheService,
    useValue: {
      getOrLoad: jest.fn(
        (_scope: string, _cacheKeyInput: unknown, loadFromDatabase: () => Promise<unknown>) =>
          loadFromDatabase(),
      ),
      invalidateCatalog: jest.fn().mockResolvedValue(undefined),
    },
  }
}
