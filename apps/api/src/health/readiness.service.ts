import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ServiceHealthStatus } from '@ttps/shared';
import Redis from 'ioredis';
import { loadApiEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export interface InfrastructureStatus {
  database: ServiceHealthStatus;
  redis: ServiceHealthStatus;
}

@Injectable()
export class ReadinessService implements OnModuleDestroy {
  private readonly redisUrl: string | null;
  private redis: Redis | null;

  constructor(
    @Inject(PrismaService)
    private readonly prismaService: PrismaService
  ) {
    const env = loadApiEnv();
    this.redisUrl = env.REDIS_URL ?? null;
    this.redis = this.redisUrl ? this.createRedisClient(this.redisUrl) : null;
  }

  private createRedisClient(url: string): Redis {
    const client = new Redis(url, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    // Prevent unhandled error events when Redis is offline locally.
    client.on('error', () => {});
    return client;
  }

  async checkServices(): Promise<InfrastructureStatus> {
    const [database, redis] = await Promise.all([
      this.prismaService.checkConnection(),
      this.checkRedis(),
    ]);
    return { database, redis };
  }

  private async checkRedis(): Promise<ServiceHealthStatus> {
    if (!this.redisUrl) {
      return 'not_configured';
    }
    if (!this.redis || this.redis.status === 'end') {
      this.redis = this.createRedisClient(this.redisUrl);
    }
    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const pong = await this.redis.ping();
      return pong === 'PONG' ? 'up' : 'down';
    } catch {
      this.redis.disconnect();
      this.redis = null;
      return 'down';
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      this.redis.disconnect();
      this.redis = null;
    }
  }
}
