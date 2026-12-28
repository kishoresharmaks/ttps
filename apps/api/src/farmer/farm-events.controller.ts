import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdminUpdateFarmEventStatusRequest,
  CreateFarmEventRequest,
  FARM_EVENT_CATEGORIES,
  FarmEventCategory,
  UpdateFarmEventRequest,
  adminUpdateFarmEventStatusSchema,
  createFarmEventSchema,
  updateFarmEventSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Public, RequireMfa, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { FarmEventsService } from './farm-events.service';

@ApiTags('farm-events')
@Controller()
export class FarmEventsController {
  constructor(
    @Inject(FarmEventsService) private readonly farmEventsService: FarmEventsService,
  ) {}

  @Public()
  @Get('public/events')
  @ApiOperation({ summary: 'List upcoming published farm events from live districts' })
  listPublicEvents(
    @Query('districtId') districtId?: string,
    @Query('farmId') farmId?: string,
    @Query('category') category?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const validCategory =
      category && (FARM_EVENT_CATEGORIES as readonly string[]).includes(category)
        ? (category as FarmEventCategory)
        : undefined;
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
    return this.farmEventsService.listPublicEvents({
      districtId: districtId?.trim() || undefined,
      farmId: farmId?.trim() || undefined,
      category: validCategory,
      limit: Number.isFinite(limit) ? limit : undefined,
    });
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER')
  @Get('farmer/events')
  @ApiOperation({ summary: 'List events belonging to the authenticated farmer' })
  listFarmerEvents(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('farmId') farmId?: string,
  ) {
    return this.farmEventsService.listFarmerEvents(actor, farmId?.trim() || undefined);
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER')
  @Post('farmer/events')
  @ApiOperation({ summary: 'Create a farm event for a farm owned by the farmer' })
  createFarmerEvent(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createFarmEventSchema)) dto: CreateFarmEventRequest,
  ) {
    return this.farmEventsService.createFarmerEvent(actor, dto);
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER')
  @Patch('farmer/events/:id')
  @ApiOperation({ summary: 'Update a farmer-owned event' })
  updateFarmerEvent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body(new ZodValidationPipe(updateFarmEventSchema)) dto: UpdateFarmEventRequest,
  ) {
    return this.farmEventsService.updateFarmerEvent(actor, eventId, dto);
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER')
  @Delete('farmer/events/:id')
  @ApiOperation({ summary: 'Delete a farmer-owned event' })
  deleteFarmerEvent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) eventId: string,
  ) {
    return this.farmEventsService.deleteFarmerEvent(actor, eventId);
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER')
  @Post('farmer/events/upload-photo')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Upload an event cover image (PNG, JPEG, or WebP)' })
  uploadEventPhoto(@UploadedFile() file?: Express.Multer.File) {
    return this.farmEventsService.uploadEventPhoto(file);
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequireMfa()
  @Get('admin/events')
  @ApiOperation({ summary: 'List all farm events for admin moderation' })
  listAdminEvents() {
    return this.farmEventsService.listAdminEvents();
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequireMfa()
  @Patch('admin/events/:id/status')
  @ApiOperation({ summary: 'Moderate/update status of any farm event with audit trail' })
  adminUpdateStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body(new ZodValidationPipe(adminUpdateFarmEventStatusSchema))
    dto: AdminUpdateFarmEventStatusRequest,
    @Req() req: Request,
  ) {
    return this.farmEventsService.adminUpdateStatus(actor, eventId, dto, req.ip);
  }
}
