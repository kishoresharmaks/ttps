import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RoleBoundariesController } from './role-boundaries.controller';

@Module({
  imports: [AuthModule],
  controllers: [RoleBoundariesController],
})
export class PortalsModule {}
