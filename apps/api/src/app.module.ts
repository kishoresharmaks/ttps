import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminOpsModule } from './admin-ops/admin-ops.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RbacGuard } from './auth/guards/rbac.guard';
import { RedisThrottlerStorage } from './common/redis-throttler.storage';
import { loadApiEnv } from './config/env';
import { DddpModule } from './dddp/dddp.module';
import { DistrictsModule } from './districts/districts.module';
import { FarmVerificationModule } from './farm-verification/farm-verification.module';
import { FarmerModule } from './farmer/farmer.module';
import { HealthModule } from './health/health.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { MediaModule } from './media/media.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PartnersModule } from './partners/partners.module';
import { PortalsModule } from './portals/portals.module';
import { PrismaModule } from './prisma/prisma.module';
import { PromotionsModule } from './promotions/promotions.module';
import { PublicModule } from './public/public.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      useFactory: () => {
        const env = loadApiEnv();
        return {
          throttlers: [{ ttl: 60_000, limit: 120 }],
          storage: new RedisThrottlerStorage(env.REDIS_URL),
        };
      },
    }),
    PrismaModule,
    PromotionsModule,
    NotificationsModule,
    AuthModule,
    AdminOpsModule,
    DddpModule,
    DistrictsModule,
    FarmVerificationModule,
    FarmerModule,
    MediaModule,
    PartnersModule,
    MarketplaceModule,
    HealthModule,
    PortalsModule,
    PublicModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
