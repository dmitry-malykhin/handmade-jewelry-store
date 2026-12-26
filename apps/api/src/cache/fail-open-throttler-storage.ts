import { Logger, type OnApplicationShutdown } from '@nestjs/common'
import { type ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler'
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface'

// A Redis outage must not turn every request (including /health) into a 500. While the
// shared store fails, each instance counts in its own memory: limits get looser across
// instances for the duration, but the API stays up and still throttles per instance.
export class FailOpenThrottlerStorage implements ThrottlerStorage, OnApplicationShutdown {
  private readonly logger = new Logger(FailOpenThrottlerStorage.name)
  private isSharedStorageFailing = false

  constructor(
    private readonly sharedStorage: ThrottlerStorage,
    private readonly fallbackStorage: ThrottlerStorageService = new ThrottlerStorageService(),
  ) {}

  async increment(
    throttleKey: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    try {
      const sharedRecord = await this.sharedStorage.increment(
        throttleKey,
        ttl,
        limit,
        blockDuration,
        throttlerName,
      )
      if (this.isSharedStorageFailing) {
        this.isSharedStorageFailing = false
        this.logger.log({ msg: 'throttler.shared_storage_recovered' })
      }
      return sharedRecord
    } catch (error) {
      // Logged on the transition only: during an outage every request would log otherwise.
      if (!this.isSharedStorageFailing) {
        this.isSharedStorageFailing = true
        this.logger.warn({
          msg: 'throttler.shared_storage_failed',
          errorMessage: error instanceof Error ? error.message : String(error),
        })
      }
      return this.fallbackStorage.increment(throttleKey, ttl, limit, blockDuration, throttlerName)
    }
  }

  onApplicationShutdown(): void {
    this.fallbackStorage.onApplicationShutdown()
  }
}
