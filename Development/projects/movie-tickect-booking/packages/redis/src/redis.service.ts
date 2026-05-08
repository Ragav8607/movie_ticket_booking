import Redis, { RedisOptions } from 'ioredis';

export class RedisService {
  private readonly client: Redis;
  private readonly subscriber: Redis;
  private readonly publisher: Redis;

  constructor(options?: RedisOptions) {
    const config: RedisOptions = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
      retryStrategy: (times: number) => {
        if (times > 10) return null;
        return Math.min(times * 100, 3000);
      },
      enableReadyCheck: true,
      maxRetriesPerRequest: 3,
      lazyConnect: false,
      ...options,
    };

    this.client = new Redis(config);
    this.subscriber = new Redis(config);
    this.publisher = new Redis(config);

    this.client.on('error', (err) => console.error('[Redis] Client error:', err));
    this.subscriber.on('error', (err) => console.error('[Redis] Subscriber error:', err));
    this.publisher.on('error', (err) => console.error('[Redis] Publisher error:', err));

    this.client.on('connect', () => console.log('[Redis] Client connected'));
  }

  getClient(): Redis {
    return this.client;
  }

  // ============================================================
  // BASIC OPERATIONS
  // ============================================================

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.setex(key, ttlSeconds, value);
    } else {
      await this.client.set(key, value);
    }
  }

  async del(key: string | string[]): Promise<number> {
    if (Array.isArray(key)) {
      return this.client.del(...key);
    }
    return this.client.del(key);
  }

  async exists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);
    return result === 1;
  }

  async expire(key: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.expire(key, ttlSeconds);
    return result === 1;
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  async keys(pattern: string): Promise<string[]> {
    return this.client.keys(pattern);
  }

  async mget(keys: string[]): Promise<(string | null)[]> {
    return this.client.mget(...keys);
  }

  // ============================================================
  // ATOMIC SEAT LOCKING — SET NX EX
  // ============================================================

  /**
   * Atomically lock a seat using SET NX EX.
   * Returns true if lock acquired, false if already locked.
   */
  async acquireLock(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.set(key, value, 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }

  /**
   * Release a lock only if the caller owns it (Lua script for atomicity).
   */
  async releaseLock(key: string, expectedValue: string): Promise<boolean> {
    const luaScript = `
      if redis.call("GET", KEYS[1]) == ARGV[1] then
        return redis.call("DEL", KEYS[1])
      else
        return 0
      end
    `;
    const result = await this.client.eval(luaScript, 1, key, expectedValue) as number;
    return result === 1;
  }

  /**
   * Get lock owner (returns null if not locked).
   */
  async getLockOwner(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  /**
   * Extend lock TTL atomically (only if owned).
   */
  async extendLock(key: string, ownerValue: string, ttlSeconds: number): Promise<boolean> {
    const luaScript = `
      if redis.call("GET", KEYS[1]) == ARGV[1] then
        return redis.call("EXPIRE", KEYS[1], ARGV[2])
      else
        return 0
      end
    `;
    const result = await this.client.eval(luaScript, 1, key, ownerValue, ttlSeconds.toString()) as number;
    return result === 1;
  }

  // ============================================================
  // HASH OPERATIONS
  // ============================================================

  async hset(key: string, field: string, value: string): Promise<number> {
    return this.client.hset(key, field, value);
  }

  async hget(key: string, field: string): Promise<string | null> {
    return this.client.hget(key, field);
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(key);
  }

  async hdel(key: string, field: string): Promise<number> {
    return this.client.hdel(key, field);
  }

  async hmset(key: string, data: Record<string, string>): Promise<void> {
    await this.client.hmset(key, data);
  }

  // ============================================================
  // COUNTER OPERATIONS
  // ============================================================

  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  async incrby(key: string, increment: number): Promise<number> {
    return this.client.incrby(key, increment);
  }

  // ============================================================
  // PUB/SUB
  // ============================================================

  async publish(channel: string, message: string): Promise<number> {
    return this.publisher.publish(channel, message);
  }

  async subscribe(channel: string, handler: (message: string) => void): Promise<void> {
    await this.subscriber.subscribe(channel);
    this.subscriber.on('message', (ch: string, msg: string) => {
      if (ch === channel) {
        handler(msg);
      }
    });
  }

  async unsubscribe(channel: string): Promise<void> {
    await this.subscriber.unsubscribe(channel);
  }

  async psubscribe(pattern: string, handler: (channel: string, message: string) => void): Promise<void> {
    await this.subscriber.psubscribe(pattern);
    this.subscriber.on('pmessage', (_pattern: string, channel: string, message: string) => {
      handler(channel, message);
    });
  }

  // ============================================================
  // SET OPERATIONS (for rate limiting, tracking)
  // ============================================================

  async sadd(key: string, ...members: string[]): Promise<number> {
    return this.client.sadd(key, ...members);
  }

  async smembers(key: string): Promise<string[]> {
    return this.client.smembers(key);
  }

  async sismember(key: string, member: string): Promise<boolean> {
    const result = await this.client.sismember(key, member);
    return result === 1;
  }

  async srem(key: string, ...members: string[]): Promise<number> {
    return this.client.srem(key, ...members);
  }

  // ============================================================
  // JSON HELPERS
  // ============================================================

  async setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttlSeconds);
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  // ============================================================
  // RATE LIMITING — Sliding window
  // ============================================================

  async isRateLimited(
    key: string,
    maxRequests: number,
    windowSeconds: number,
  ): Promise<{ limited: boolean; remaining: number; resetAt: number }> {
    const now = Date.now();
    const windowStart = now - windowSeconds * 1000;

    const pipeline = this.client.pipeline();
    pipeline.zremrangebyscore(key, '-inf', windowStart);
    pipeline.zadd(key, now, `${now}-${Math.random()}`);
    pipeline.zcard(key);
    pipeline.expire(key, windowSeconds);

    const results = await pipeline.exec();
    const count = (results?.[2]?.[1] as number) ?? 0;

    return {
      limited: count > maxRequests,
      remaining: Math.max(0, maxRequests - count),
      resetAt: now + windowSeconds * 1000,
    };
  }

  // ============================================================
  // CLEANUP
  // ============================================================

  async disconnect(): Promise<void> {
    await this.client.quit();
    await this.subscriber.quit();
    await this.publisher.quit();
  }

  async flushAll(): Promise<void> {
    await this.client.flushall();
  }
}

// Key builders
export const RedisKeys = {
  seatLock: (showId: string, seatId: string) => `seat:lock:${showId}:${seatId}`,
  showAvailability: (showId: string) => `show:availability:${showId}`,
  otp: (userId: string, type: string) => `otp:${type}:${userId}`,
  session: (userId: string) => `session:${userId}`,
  rateLimit: (ip: string, endpoint: string) => `rate:${ip}:${endpoint}`,
  bookingLock: (bookingId: string) => `booking:lock:${bookingId}`,
  seatChannel: (showId: string) => `seats:${showId}`,
  bookingChannel: (bookingId: string) => `booking:${bookingId}`,
  idempotency: (key: string) => `idempotency:${key}`,
  userSession: (token: string) => `user:session:${token}`,
};

export { RedisService as default };
