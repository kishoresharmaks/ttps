import crypto from 'node:crypto';
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MAX_FARM_PHOTO_BYTES } from '@ttps/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequireMfa, RequireRoles } from '../auth/decorators';
import { validateFarmPhotoBuffer } from '../media/image-validator';
import { MEDIA_STORAGE, type MediaStorage } from '../media/media-storage.interface';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('activity-images')
@ApiBearerAuth()
@Controller()
export class ActivityImageController {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage
  ) {}

  @RequireRoles('FARMER')
  @Post('farmer/farms/:farmId/activities/image')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload an activity image (4:3 landscape recommended, JPEG/PNG/WebP) for an owned farm',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_FARM_PHOTO_BYTES + 1024 * 1024,
        files: 1,
      },
    })
  )
  async uploadFarmerActivityImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined
  ) {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    const farm = await this.prismaService.client.farm.findUnique({
      where: { id: farmId },
      select: { id: true, farmerUserId: true },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== user.userId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_REQUIRED',
        message: 'You can only upload activity images for your own farms',
      });
    }
    if (!file?.buffer) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Attach an image file in the "file" field',
      });
    }

    const validated = validateFarmPhotoBuffer(file.buffer);
    const key = `activities/${farmId}/${crypto.randomUUID()}.${validated.extension}`;
    const stored = await this.storage.putObject({
      key,
      buffer: file.buffer,
      contentType: validated.mimeType,
    });

    return {
      url: stored.url,
      storageKey: stored.key,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
    };
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/catalogues/image')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload a catalogue/activity preset image (4:3 landscape recommended, JPEG/PNG/WebP)',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_FARM_PHOTO_BYTES + 1024 * 1024,
        files: 1,
      },
    })
  )
  async uploadAdminCatalogueImage(@UploadedFile() file: { buffer?: Buffer } | undefined) {
    if (!file?.buffer) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Attach an image file in the "file" field',
      });
    }

    const validated = validateFarmPhotoBuffer(file.buffer);
    const key = `catalogues/${crypto.randomUUID()}.${validated.extension}`;
    const stored = await this.storage.putObject({
      key,
      buffer: file.buffer,
      contentType: validated.mimeType,
    });

    return {
      url: stored.url,
      storageKey: stored.key,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
    };
  }
}
