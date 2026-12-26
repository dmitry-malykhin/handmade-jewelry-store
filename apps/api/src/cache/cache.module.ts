import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Redis } from 'ioredis'
import { CatalogCacheService } from './catalog-cache.service'
import { createRedisClient, REDIS_CLIENT } from './redis-client'

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        createRedisClient(configService.get<string>('REDIS_URL')),
    },
    CatalogCacheService,
  ],
  exports: [REDIS_CLIENT, CatalogCacheService],
})
export class CacheModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly redisClient: Redis | null) {}

  async onApplicationShutdown(): Promise<void> {
    await this.redisClient?.quit().catch(() => undefined)
  }
}
