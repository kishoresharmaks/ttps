import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateDddpFieldNoteRequest,
  createDddpFieldNoteSchema,
  MAX_FARM_PHOTO_BYTES,
  UpdateFarmDetailsRequest,
  updateFarmDetailsSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DddpService } from './dddp.service';

@ApiTags('dddp-portal')
@ApiBearerAuth()
@RequireRoles('DDDP')
@Controller('dddp')
export class DddpController {
  constructor(@Inject(DddpService) private readonly dddpService: DddpService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get active DDDP profile and assigned district' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.dddpService.getProfile(user.userId);
  }

  @Get('directory')
  @ApiOperation({ summary: 'Get DDDP profile, district rollout stats, peer DDDPs, and verified district farms' })
  getDirectory(@CurrentUser() user: AuthenticatedUser) {
    return this.dddpService.getDistrictDirectory(user.userId);
  }

  @Get('requests')
  @ApiOperation({ summary: 'List read-only farmer DDDP support requests within the DDDP assigned district' })
  listSupportRequests(@CurrentUser() user: AuthenticatedUser) {
    return this.dddpService.listDistrictSupportRequests(user.userId);
  }

  @Get('history')
  @ApiOperation({ summary: 'List DDDP assignment history and field support activity trail' })
  getHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.dddpService.getAssignmentAndActivityHistory(user.userId);
  }

  @Get('farms')
  @ApiOperation({ summary: 'List actively assigned farms in this DDDP district with readiness' })
  listAssignedFarms(@CurrentUser() user: AuthenticatedUser) {
    return this.dddpService.listAssignedFarms(user.userId);
  }

  @Get('farms/:id')
  @ApiOperation({ summary: 'Inspect an actively assigned farm, readiness checklist, and field notes' })
  getAssignedFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string
  ) {
    return this.dddpService.getAssignedFarmDetail(user.userId, farmId);
  }

  @Get('farms/:id/notes')
  @ApiOperation({ summary: 'List private DDDP field notes for an assigned farm' })
  listFieldNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string
  ) {
    return this.dddpService.listFieldNotes(user.userId, farmId);
  }

  @Post('farms/:id/notes')
  @ApiOperation({ summary: 'Add a private DDDP field note for an assigned farm' })
  addFieldNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(createDddpFieldNoteSchema)) dto: CreateDddpFieldNoteRequest,
    @Req() req: Request
  ) {
    return this.dddpService.addFieldNote(user.userId, farmId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('farms/:id/recommended-edits')
  @ApiOperation({ summary: 'Submit recommended profile edits as a PENDING revision for review' })
  submitRecommendedEdits(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(updateFarmDetailsSchema)) dto: UpdateFarmDetailsRequest,
    @Req() req: Request
  ) {
    return this.dddpService.submitRecommendedEdits(user.userId, farmId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('farms/:id/media')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a recommended photo (PENDING moderation) for an assigned farm' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_FARM_PHOTO_BYTES + 1024 * 1024,
        files: 1,
      },
    })
  )
  uploadRecommendedPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
    @Req() req: Request
  ) {
    if (!file?.buffer) {
      throw new BadRequestException({
        code: 'PHOTO_FILE_REQUIRED',
        message: 'Attach an image file in the "file" field',
      });
    }
    return this.dddpService.uploadRecommendedPhoto(user.userId, farmId, file.buffer, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
