import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MAX_FARM_PHOTO_BYTES } from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequirePermissions, RequireRoles } from '../auth/decorators';
import { FarmerMediaService } from './farmer-media.service';

@ApiTags('farmer-media')
@ApiBearerAuth()
@RequireRoles('FARMER')
@Controller('farmer/farms/:farmId/media')
export class FarmerMediaController {
  constructor(
    @Inject(FarmerMediaService) private readonly farmerMediaService: FarmerMediaService
  ) {}

  @RequirePermissions('farm.update.own')
  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a validated JPEG, PNG, or WebP photo for an owned farm' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_FARM_PHOTO_BYTES + 1024 * 1024,
        files: 1,
      },
    })
  )
  uploadPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('isCover') isCoverRaw: string | undefined,
    @Req() req: Request
  ) {
    if (!file) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Photo file field ("file") is required',
      });
    }

    const setAsCover = isCoverRaw === 'true' || isCoverRaw === '1';
    return this.farmerMediaService.uploadPhoto(user.userId, farmId, file.buffer, setAsCover, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.update.own')
  @Patch(':mediaId/cover')
  @ApiOperation({ summary: 'Set an uploaded photo as the farm cover image' })
  setCoverPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Req() req: Request
  ) {
    return this.farmerMediaService.setCoverPhoto(user.userId, farmId, mediaId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @RequirePermissions('farm.update.own')
  @Delete(':mediaId')
  @ApiOperation({ summary: 'Delete an uploaded photo from an owned editable farm' })
  deletePhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Req() req: Request
  ) {
    return this.farmerMediaService.deletePhoto(user.userId, farmId, mediaId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
