import { Module } from '@nestjs/common';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { MediaModule } from '../media/media.module';
import {
  FranchisePartnerController,
  IndependentPartnerController,
} from './partners.controller';
import { PartnersService } from './partners.service';

@Module({
  imports: [MediaModule, MarketplaceModule],
  controllers: [FranchisePartnerController, IndependentPartnerController],
  providers: [PartnersService],
  exports: [PartnersService],
})
export class PartnersModule {}
