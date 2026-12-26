import { type ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler'
import { FailOpenThrottlerStorage } from './fail-open-throttler-storage'

const sharedRecord = { totalHits: 7, timeToExpire: 30, isBlocked: false, timeToBlockExpire: 0 }

function createSharedStorage(increment: jest.Mock): ThrottlerStorage {
  return { increment }
}

describe('FailOpenThrottlerStorage (#83)', () => {
  let fallbackStorage: ThrottlerStorageService

  beforeEach(() => {
    fallbackStorage = new ThrottlerStorageService()
  })

  afterEach(() => {
    fallbackStorage.onApplicationShutdown()
  })

  it('returns the shared Redis record while Redis answers', async () => {
    const sharedIncrement = jest.fn().mockResolvedValue(sharedRecord)
    const storage = new FailOpenThrottlerStorage(
      createSharedStorage(sharedIncrement),
      fallbackStorage,
    )

    await expect(storage.increment('ip-key', 60_000, 60, 60_000, 'default')).resolves.toEqual(
      sharedRecord,
    )
    expect(sharedIncrement).toHaveBeenCalledWith('ip-key', 60_000, 60, 60_000, 'default')
    expect(fallbackStorage.storage.size).toBe(0)
  })

  it('counts in memory instead of failing the request when Redis is down', async () => {
    const sharedIncrement = jest
      .fn()
      .mockRejectedValue(
        new Error("Stream isn't writeable and enableOfflineQueue options is false"),
      )
    const storage = new FailOpenThrottlerStorage(
      createSharedStorage(sharedIncrement),
      fallbackStorage,
    )

    const firstHit = await storage.increment('ip-key', 60_000, 2, 60_000, 'default')
    const secondHit = await storage.increment('ip-key', 60_000, 2, 60_000, 'default')
    const thirdHit = await storage.increment('ip-key', 60_000, 2, 60_000, 'default')

    expect(firstHit.totalHits).toBe(1)
    expect(secondHit.totalHits).toBe(2)
    expect(thirdHit.isBlocked).toBe(true)
  })

  it('goes back to Redis as soon as it answers again', async () => {
    const sharedIncrement = jest
      .fn()
      .mockRejectedValueOnce(new Error('connect ECONNREFUSED'))
      .mockResolvedValueOnce(sharedRecord)
    const storage = new FailOpenThrottlerStorage(
      createSharedStorage(sharedIncrement),
      fallbackStorage,
    )

    await storage.increment('ip-key', 60_000, 60, 60_000, 'default')
    const recoveredHit = await storage.increment('ip-key', 60_000, 60, 60_000, 'default')

    expect(recoveredHit).toEqual(sharedRecord)
  })
})
