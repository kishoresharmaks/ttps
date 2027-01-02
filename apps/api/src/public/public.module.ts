import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LegalService } from './legal.service';
import { PublicLeadsController } from './public-leads.controller';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { ShareContextService } from './share-context.service';

@Module({
  imports: [AuthModule],
  controllers: [PublicController, PublicLeadsController],
  providers: [PublicService, ShareContextService, LegalService],
  exports: [PublicService, ShareContextService, LegalService],
})
export class PublicModule {}
