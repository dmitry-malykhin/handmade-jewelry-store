import { createRedisClient } from './redis-client'

describe('createRedisClient (#83)', () => {
  it('returns null when REDIS_URL is not set, keeping in-memory behaviour', () => {
    expect(createRedisClient(undefined)).toBeNull()
    expect(createRedisClient('')).toBeNull()
  })
})
