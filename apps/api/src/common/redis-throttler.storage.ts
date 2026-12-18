import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { ThrottlerStorageService } from '@nestjs/throttler';
import Redis from 'ioredis';

interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/**
 * Shared Redis-backed ThrottlerStorage using ioredis when REDIS_URL is configured,
 * with automatic fallback to in-memory ThrottlerStorageService when Redis is unavailable.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage, OnModuleDestroy {
  private readonly fallback = new ThrottlerStorageService();
  private readonly redis: Redis | null;

  constructor(redisUrl?: string) {
    if (redisUrl) {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      this.redis.on('error', () => {
        // Fallback handles transient Redis outages without crashing request paths.
      });
    } else {
      this.redis = null;
    }
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string
  ): Promise<ThrottlerStorageRecord> {
    if (!this.redis) {
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }

    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const namespacedKey = `ttps:throttle:${throttlerName}:${key}`;
      const blockKey = `${namespacedKey}:blocked`;

      const blockTtlMs = await this.redis.pttl(blockKey);
      if (blockTtlMs > 0) {
        return {
          totalHits: limit + 1,
          timeToExpire: Math.ceil(blockTtlMs / 1000),
          isBlocked: true,
          timeToBlockExpire: Math.ceil(blockTtlMs / 1000),
        };
      }

      const tx = this.redis.multi();
      tx.incr(namespacedKey);
      tx.pttl(namespacedKey);
      const results = await tx.exec();
      const totalHits = Number(results?.[0]?.[1] ?? 1);
      let pttlMs = Number(results?.[1]?.[1] ?? -1);
      if (pttlMs < 0) {
        await this.redis.pexpire(namespacedKey, ttl);
        pttlMs = ttl;
      }

      let isBlocked = false;
      let timeToBlockExpire = 0;
      if (totalHits > limit && blockDuration > 0) {
        await this.redis.psetex(blockKey, blockDuration, '1');
        isBlocked = true;
        timeToBlockExpire = Math.ceil(blockDuration / 1000);
      }

      return {
        totalHits,
        timeToExpire: Math.max(1, Math.ceil(pttlMs / 1000)),
        isBlocked,
        timeToBlockExpire,
      };
    } catch {
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      await this.redis.quit().catch(() => {
        this.redis?.disconnect();
      });
    }
  }
}
