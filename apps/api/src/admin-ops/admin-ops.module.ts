import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { HealthModule } from '../health/health.module';
import { AdminGovernanceService } from './admin-governance.service';
import { AdminOpsController, GovernanceTicketsController } from './admin-ops.controller';
import { AdminOpsService } from './admin-ops.service';
import { DddpOpsService } from './dddp-ops.service';

@Module({
  imports: [AuthModule, HealthModule],
  controllers: [AdminOpsController, GovernanceTicketsController],
  providers: [AdminOpsService, DddpOpsService, AdminGovernanceService],
  exports: [AdminOpsService, DddpOpsService, AdminGovernanceService],
})
export class AdminOpsModule {}
