import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SiteBrandingUpdateRequest, siteBrandingUpdateSchema } from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Public, RequireMfa, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { SiteBrandingService } from './site-branding.service';

@ApiTags('site-branding')
@Controller()
export class SiteBrandingController {
  constructor(
    @Inject(SiteBrandingService) private readonly siteBrandingService: SiteBrandingService,
  ) {}

  @Public()
  @Get('public/site-branding')
  @ApiOperation({ summary: 'Get public site branding and SEO metadata configuration' })
  getPublicSiteBranding() {
    return this.siteBrandingService.getPublicBranding();
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequireMfa()
  @Get('admin/site-branding')
  @ApiOperation({ summary: 'Read current site branding and SEO configuration' })
  getAdminSiteBranding() {
    return this.siteBrandingService.getPublicBranding();
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequireMfa()
  @Put('admin/site-branding')
  @ApiOperation({ summary: 'Update global site branding, logo, favicon, and SEO metadata' })
  updateSiteBranding(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(siteBrandingUpdateSchema)) dto: SiteBrandingUpdateRequest,
    @Req() req: Request,
  ) {
    return this.siteBrandingService.updateBranding(actor, dto, req.ip);
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequireMfa()
  @Post('admin/site-branding/upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Upload a PNG, JPEG, or WebP branding asset (logo, favicon, OG image)' })
  uploadBrandingAsset(@UploadedFile() file?: Express.Multer.File) {
    return this.siteBrandingService.uploadBrandingAsset(file);
  }
}
