import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FarmerFarmsController } from './farmer-farms.controller';
import { FarmerFarmsService } from './farmer-farms.service';
import { FarmerLifecycleService } from './farmer-lifecycle.service';
import { FarmerMediaController } from './farmer-media.controller';
import { FarmerMediaService } from './farmer-media.service';
import { FarmerController } from './farmer.controller';
import { FarmerService } from './farmer.service';

@Module({
  imports: [AuthModule],
  controllers: [FarmerController, FarmerFarmsController, FarmerMediaController],
  providers: [FarmerService, FarmerFarmsService, FarmerLifecycleService, FarmerMediaService],
  exports: [FarmerService, FarmerFarmsService, FarmerLifecycleService, FarmerMediaService],
})
export class FarmerModule {}
