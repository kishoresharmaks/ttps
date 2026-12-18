import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../../generated/prisma/client';
import { loadApiEnv } from '../config/env';

export type DbCheckResult = 'up' | 'down' | 'not_configured';

@Injectable()
export class PrismaService implements OnModuleDestroy {
  private readonly pool: Pool | null;
  readonly client: PrismaClient | null;

  constructor() {
    const env = loadApiEnv();

    if (env.DATABASE_URL) {
      this.pool = new Pool({
        connectionString: env.DATABASE_URL,
        connectionTimeoutMillis: 2000,
        max: 10,
      });
      const adapter = new PrismaPg(this.pool);
      this.client = new PrismaClient({ adapter });
    } else {
      this.pool = null;
      this.client = null;
    }
  }

  async checkConnection(): Promise<DbCheckResult> {
    if (!this.client) {
      return 'not_configured';
    }
    try {
      await this.client.$queryRaw`SELECT 1`;
      return 'up';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.$disconnect().catch(() => {});
    }
    if (this.pool) {
      await this.pool.end().catch(() => {});
    }
  }
}
