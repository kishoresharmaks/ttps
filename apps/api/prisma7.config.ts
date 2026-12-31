import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

const envFile = [path.resolve(import.meta.dirname, '.env'), path.resolve(import.meta.dirname, '../../.env')]
  .find(existsSync);
if (envFile && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env['DATABASE_URL'] ?? '',
  },
});
