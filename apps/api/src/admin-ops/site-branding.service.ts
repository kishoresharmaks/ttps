import crypto from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DEFAULT_SITE_BRANDING,
  SiteBrandingConfigDto,
  SiteBrandingUpdateRequest,
} from '@ttps/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { loadApiEnv } from '../config/env';
import { validateFarmPhotoBuffer } from '../media/image-validator';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SiteBrandingService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  async getPublicBranding(): Promise<SiteBrandingConfigDto> {
    const prisma = this.prismaService.client;
    if (!prisma) {
      return DEFAULT_SITE_BRANDING;
    }
    try {
      const row = await prisma.siteBrandingConfig.findUnique({ where: { id: 'default' } });
      if (!row) {
        return DEFAULT_SITE_BRANDING;
      }
      return {
        siteTitle: row.siteTitle,
        portalTitle: row.portalTitle,
        metaDescription: row.metaDescription,
        metaKeywords: row.metaKeywords,
        logoUrl: row.logoUrl,
        faviconUrl: row.faviconUrl,
        ogImageUrl: row.ogImageUrl,
        canonicalBaseUrl: row.canonicalBaseUrl,
        updatedAt: row.updatedAt.toISOString(),
      };
    } catch {
      return DEFAULT_SITE_BRANDING;
    }
  }

  async updateBranding(
    actor: AuthenticatedUser,
    dto: SiteBrandingUpdateRequest,
    ipAddress?: string,
  ): Promise<SiteBrandingConfigDto> {
    const prisma = this.prismaService.client;
    if (!prisma) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.siteBrandingConfig.upsert({
        where: { id: 'default' },
        update: {
          siteTitle: dto.siteTitle,
          portalTitle: dto.portalTitle,
          metaDescription: dto.metaDescription,
          metaKeywords: dto.metaKeywords?.trim() || null,
          logoUrl: dto.logoUrl ?? null,
          faviconUrl: dto.faviconUrl ?? null,
          ogImageUrl: dto.ogImageUrl ?? null,
          canonicalBaseUrl: dto.canonicalBaseUrl ?? null,
          updatedById: actor.userId,
        },
        create: {
          id: 'default',
          siteTitle: dto.siteTitle,
          portalTitle: dto.portalTitle,
          metaDescription: dto.metaDescription,
          metaKeywords: dto.metaKeywords?.trim() || null,
          logoUrl: dto.logoUrl ?? null,
          faviconUrl: dto.faviconUrl ?? null,
          ogImageUrl: dto.ogImageUrl ?? null,
          canonicalBaseUrl: dto.canonicalBaseUrl ?? null,
          updatedById: actor.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'SITE_BRANDING_UPDATED',
          targetType: 'SiteBrandingConfig',
          targetId: 'default',
          newState: {
            siteTitle: saved.siteTitle,
            portalTitle: saved.portalTitle,
            logoUrl: saved.logoUrl,
            faviconUrl: saved.faviconUrl,
            ogImageUrl: saved.ogImageUrl,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return saved;
    });

    return {
      siteTitle: updated.siteTitle,
      portalTitle: updated.portalTitle,
      metaDescription: updated.metaDescription,
      metaKeywords: updated.metaKeywords,
      logoUrl: updated.logoUrl,
      faviconUrl: updated.faviconUrl,
      ogImageUrl: updated.ogImageUrl,
      canonicalBaseUrl: updated.canonicalBaseUrl,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async uploadBrandingAsset(file?: Express.Multer.File): Promise<{ url: string; mimeType: string }> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Upload a PNG, JPEG, or WebP image file',
      });
    }

    const validated = validateFarmPhotoBuffer(file.buffer);
    const fileName = `${crypto.randomUUID()}.${validated.extension}`;

    const env = loadApiEnv();
    const targetDir = path.resolve(env.MEDIA_LOCAL_DIR, 'branding');
    await mkdir(targetDir, { recursive: true });
    await writeFile(path.join(targetDir, fileName), file.buffer);

    return {
      url: `/media/files/branding/${fileName}`,
      mimeType: validated.mimeType,
    };
  }
}
