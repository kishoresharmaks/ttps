import { Body, Controller, Get, Inject, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  FarmerRegisterRequest,
  farmerRegisterSchema,
  UpdateFarmerProfileRequest,
  updateFarmerProfileSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Public, RequirePermissions, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { FarmerService } from './farmer.service';

@ApiTags('farmer')
@Controller('farmer')
export class FarmerController {
  constructor(@Inject(FarmerService) private readonly farmerService: FarmerService) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a Farmer account with required terms acceptance' })
  register(
    @Body(new ZodValidationPipe(farmerRegisterSchema)) dto: FarmerRegisterRequest,
    @Req() req: Request
  ) {
    return this.farmerService.registerFarmer(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER')
  @RequirePermissions('farm.read.own')
  @Get('profile')
  @ApiOperation({ summary: 'Get authenticated Farmer profile and farm summary' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.farmerService.getProfile(user.userId);
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER')
  @RequirePermissions('farm.update.own')
  @Patch('profile')
  @ApiOperation({ summary: 'Update authenticated Farmer profile' })
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateFarmerProfileSchema)) dto: UpdateFarmerProfileRequest,
    @Req() req: Request
  ) {
    return this.farmerService.updateProfile(user.userId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
