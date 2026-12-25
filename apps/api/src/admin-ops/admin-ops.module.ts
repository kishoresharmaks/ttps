import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HealthModule } from '../health/health.module';
import { AdminGovernanceService } from './admin-governance.service';
import { AdminOpsController, GovernanceTicketsController } from './admin-ops.controller';
import { AdminOpsService } from './admin-ops.service';
import { DddpOpsService } from './dddp-ops.service';
import { SiteBrandingController } from './site-branding.controller';
import { SiteBrandingService } from './site-branding.service';

@Module({
  imports: [AuthModule, HealthModule],
  controllers: [AdminOpsController, GovernanceTicketsController, SiteBrandingController],
  providers: [AdminOpsService, DddpOpsService, AdminGovernanceService, SiteBrandingService],
  exports: [AdminOpsService, DddpOpsService, AdminGovernanceService, SiteBrandingService],
})
export class AdminOpsModule {}
