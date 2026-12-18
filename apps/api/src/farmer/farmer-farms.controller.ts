import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateFarmDraftRequest,
  createFarmDraftSchema,
  FarmerDddpRequest,
  farmerDddpRequestSchema,
  ReplaceFarmActivitiesRequest,
  replaceFarmActivitiesSchema,
  ReplaceFarmFacilitiesRequest,
  replaceFarmFacilitiesSchema,
  ReplaceFarmFoodItemsRequest,
  replaceFarmFoodItemsSchema,
  RespondToFarmRevisionRequest,
  respondToFarmRevisionSchema,
  UpdateFarmDetailsRequest,
  updateFarmDetailsSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequirePermissions, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { FarmerFarmsService } from './farmer-farms.service';
import { FarmerLifecycleService } from './farmer-lifecycle.service';

@ApiTags('farmer-farms')
@ApiBearerAuth()
@RequireRoles('FARMER')
@Controller('farmer/farms')
export class FarmerFarmsController {
  constructor(
    @Inject(FarmerFarmsService) private readonly farmerFarmsService: FarmerFarmsService,
    @Inject(FarmerLifecycleService) private readonly farmerLifecycleService: FarmerLifecycleService
  ) {}

  @RequirePermissions('farm.read.own')
  @Get()
  @ApiOperation({ summary: 'List all farms owned by the authenticated Farmer' })
  listOwnFarms(@CurrentUser() user: AuthenticatedUser) {
    return this.farmerFarmsService.listOwnFarms(user.userId);
  }

  @RequirePermissions('farm.create')
  @Post()
  @ApiOperation({ summary: 'Create a new farm draft in an eligible district' })
  createDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createFarmDraftSchema)) dto: CreateFarmDraftRequest,
    @Req() req: Request
  ) {
    return this.farmerFarmsService.createDraft(user.userId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.read.own')
  @Get('analytics')
  @ApiOperation({
    summary: 'Get aggregate discovery view and contact-intent metrics for owned farms',
  })
  getOwnFarmsAnalytics(@CurrentUser() user: AuthenticatedUser) {
    return this.farmerFarmsService.getOwnFarmsAnalytics(user.userId);
  }

  @RequirePermissions('farm.read.own')
  @Get(':id')
  @ApiOperation({ summary: 'Get full details of a farm owned by the authenticated Farmer' })
  getOwnFarm(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) farmId: string) {
    return this.farmerFarmsService.getOwnFarm(user.userId, farmId);
  }

  @RequirePermissions('farm.update.own')
  @Patch(':id')
  @ApiOperation({ summary: 'Update details of an owned farm draft (or create revision if published)' })
  updateDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(updateFarmDetailsSchema)) dto: UpdateFarmDetailsRequest,
    @Req() req: Request
  ) {
    return this.farmerFarmsService.updateDetails(user.userId, farmId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.update.own')
  @Put(':id/activities')
  @ApiOperation({ summary: 'Replace activities list for an owned farm draft' })
  replaceActivities(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(replaceFarmActivitiesSchema)) dto: ReplaceFarmActivitiesRequest,
    @Req() req: Request
  ) {
    return this.farmerFarmsService.replaceActivities(user.userId, farmId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.update.own')
  @Put(':id/facilities')
  @ApiOperation({ summary: 'Replace facilities list for an owned farm draft' })
  replaceFacilities(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(replaceFarmFacilitiesSchema)) dto: ReplaceFarmFacilitiesRequest,
    @Req() req: Request
  ) {
    return this.farmerFarmsService.replaceFacilities(user.userId, farmId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.update.own')
  @Put(':id/food-items')
  @ApiOperation({ summary: 'Replace food menu items for an owned farm draft' })
  replaceFoodItems(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(replaceFarmFoodItemsSchema)) dto: ReplaceFarmFoodItemsRequest,
    @Req() req: Request
  ) {
    return this.farmerFarmsService.replaceFoodItems(user.userId, farmId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.update.own')
  @Post(':id/revisions/:revisionId/respond')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Accept or decline a DDDP coordinator edit recommendation on an owned farm',
  })
  respondToRecommendedRevision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Param('revisionId', ParseUUIDPipe) revisionId: string,
    @Body(new ZodValidationPipe(respondToFarmRevisionSchema)) dto: RespondToFarmRevisionRequest,
    @Req() req: Request
  ) {
    return this.farmerFarmsService.respondToRecommendedRevision(
      user.userId,
      farmId,
      revisionId,
      dto,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      }
    );
  }

  @RequirePermissions('farm.read.own')
  @Get(':id/preview')
  @ApiOperation({ summary: 'Preview owned farm listing and submission readiness' })
  getPreview(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) farmId: string) {
    return this.farmerLifecycleService.getPreview(user.userId, farmId);
  }

  @RequirePermissions('farm.submit')
  @Post(':id/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Submit owned DRAFT or CORRECTION_REQUESTED farm for verification' })
  submitFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Req() req: Request
  ) {
    return this.farmerLifecycleService.submitFarm(user.userId, farmId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.read.own')
  @Get(':id/status')
  @ApiOperation({ summary: 'View lifecycle status and verification reviews' })
  getStatus(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) farmId: string) {
    return this.farmerLifecycleService.getFarmStatus(user.userId, farmId);
  }

  @RequirePermissions('farm.pause.own')
  @Post(':id/pause')
  @HttpCode(200)
  @ApiOperation({ summary: 'Pause an owned PUBLISHED farm listing' })
  pauseFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Req() req: Request
  ) {
    return this.farmerLifecycleService.pauseFarm(user.userId, farmId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.pause.own')
  @Post(':id/resume')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resume an owned farm previously paused by the same farmer' })
  resumeFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Req() req: Request
  ) {
    return this.farmerLifecycleService.resumeFarm(user.userId, farmId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.create')
  @Post(':id/resubmit-draft')
  @ApiOperation({ summary: 'Clone a REJECTED farm into a new DRAFT copy' })
  cloneRejectedToDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Req() req: Request
  ) {
    return this.farmerLifecycleService.cloneRejectedToDraft(user.userId, farmId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('dddp.request')
  @Post(':id/dddp-request')
  @ApiOperation({ summary: 'Submit a farmer DDDP field-support request for an owned farm' })
  requestDddpSupport(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(farmerDddpRequestSchema)) dto: FarmerDddpRequest,
    @Req() req: Request
  ) {
    return this.farmerLifecycleService.requestDddpSupport(user.userId, farmId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
