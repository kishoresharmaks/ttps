import { Global, Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { ActivityImageController } from './activity-image.controller';
import { DistrictAllocationService } from './district-allocation.service';
import { FarmVerificationController } from './farm-verification.controller';
import { FarmVerificationNotificationsService } from './farm-verification-notifications.service';
import { FarmVerificationService } from './farm-verification.service';

@Global()
@Module({
  imports: [MediaModule],
  controllers: [FarmVerificationController, ActivityImageController],
  providers: [
    DistrictAllocationService,
    FarmVerificationNotificationsService,
    FarmVerificationService,
  ],
  exports: [
    DistrictAllocationService,
    FarmVerificationNotificationsService,
    FarmVerificationService,
  ],
})
export class FarmVerificationModule {}
