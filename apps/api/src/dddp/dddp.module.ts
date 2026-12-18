import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { DddpController } from './dddp.controller';
import { DddpService } from './dddp.service';

@Module({
  imports: [MediaModule],
  controllers: [DddpController],
  providers: [DddpService],
  exports: [DddpService],
})
export class DddpModule {}
