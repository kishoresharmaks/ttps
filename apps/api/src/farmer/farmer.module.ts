import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FarmEventsController } from './farm-events.controller';
import { FarmEventsService } from './farm-events.service';
import { FarmerFarmsController } from './farmer-farms.controller';
import { FarmerFarmsService } from './farmer-farms.service';
import { FarmerLifecycleService } from './farmer-lifecycle.service';
import { FarmerMediaController } from './farmer-media.controller';
import { FarmerMediaService } from './farmer-media.service';
import { FarmerController } from './farmer.controller';
import { FarmerService } from './farmer.service';

@Module({
  imports: [AuthModule],
  controllers: [
    FarmerController,
    FarmerFarmsController,
    FarmerMediaController,
    FarmEventsController,
  ],
  providers: [
    FarmerService,
    FarmerFarmsService,
    FarmerLifecycleService,
    FarmerMediaService,
    FarmEventsService,
  ],
  exports: [
    FarmerService,
    FarmerFarmsService,
    FarmerLifecycleService,
    FarmerMediaService,
    FarmEventsService,
  ],
})
export class FarmerModule {}
