import { existsSync } from 'node:fs';
import path from 'node:path';
import { Controller, Get, Inject, NotFoundException, Optional, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { loadApiEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const SAFE_FILE_PATTERN = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

@ApiTags('media')
@Public()
@Controller('media/files')
export class MediaFilesController {
  constructor(
    @Optional() @Inject(PrismaService) private readonly prismaService?: PrismaService
  ) {}

  @Get('farms/:farmId/:fileName')
  @ApiOperation({ summary: 'Serve locally stored farm media safely (local storage driver only)' })
  async serveLocalFarmPhoto(
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('fileName') fileName: string,
    @Res() res: Response
  ): Promise<void> {
    const env = loadApiEnv();
    if (env.MEDIA_STORAGE_DRIVER !== 'local' || !SAFE_FILE_PATTERN.test(fileName)) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media not found' });
    }

    let isPubliclyCacheable = true;
    const prisma = this.prismaService?.client;
    if (prisma) {
      const storageKey = `farms/${farmId}/${fileName}`;
      const media = await prisma.farmMedia.findFirst({
        where: { farmId, storageKey },
        select: {
          moderationStatus: true,
          farm: { select: { status: true } },
        },
      });
      if (!media || media.moderationStatus === 'REJECTED' || media.farm.status === 'SUSPENDED') {
        throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media not found' });
      }
      isPubliclyCacheable =
        media.moderationStatus === 'APPROVED' && media.farm.status === 'PUBLISHED';
    }

    const baseCandidates = Array.from(
      new Set([
        path.resolve(env.MEDIA_LOCAL_DIR),
        path.resolve(process.cwd(), 'apps/api', env.MEDIA_LOCAL_DIR),
        path.resolve(__dirname, '../../../', env.MEDIA_LOCAL_DIR),
        path.resolve(__dirname, '../../', env.MEDIA_LOCAL_DIR),
      ]),
    );
    const fullPath = baseCandidates
      .map((baseDir) => ({
        baseDir,
        candidate: path.resolve(baseDir, 'farms', farmId, fileName),
      }))
      .find(
        ({ baseDir, candidate }) =>
          candidate.startsWith(`${baseDir}${path.sep}`) && existsSync(candidate),
      )?.candidate;

    if (!fullPath) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media not found' });
    }

    const ext = fileName.split('.').pop() ?? 'jpg';
    res.setHeader('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader(
      'Cache-Control',
      isPubliclyCacheable ? 'public, max-age=31536000, immutable' : 'private, no-store'
    );
    res.sendFile(fullPath);
  }

  @Get('branding/:fileName')
  @ApiOperation({ summary: 'Serve uploaded site branding assets (logo, favicon, OG image)' })
  async serveBrandingAsset(
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ): Promise<void> {
    if (!SAFE_FILE_PATTERN.test(fileName)) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Branding asset not found' });
    }
    const env = loadApiEnv();
    const baseCandidates = Array.from(
      new Set([
        path.resolve(env.MEDIA_LOCAL_DIR),
        path.resolve(process.cwd(), 'apps/api', env.MEDIA_LOCAL_DIR),
        path.resolve(__dirname, '../../../', env.MEDIA_LOCAL_DIR),
        path.resolve(__dirname, '../../', env.MEDIA_LOCAL_DIR),
      ]),
    );
    const fullPath = baseCandidates
      .map((baseDir) => ({
        baseDir,
        candidate: path.resolve(baseDir, 'branding', fileName),
      }))
      .find(
        ({ baseDir, candidate }) =>
          candidate.startsWith(`${baseDir}${path.sep}`) && existsSync(candidate),
      )?.candidate;

    if (!fullPath) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Branding asset not found' });
    }

    const ext = fileName.split('.').pop() ?? 'png';
    res.setHeader('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(fullPath);
  }

  @Get('events/:fileName')
  @ApiOperation({ summary: 'Serve uploaded farm event cover photos' })
  async serveEventPhoto(
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ): Promise<void> {
    if (!SAFE_FILE_PATTERN.test(fileName)) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Event photo not found' });
    }
    const env = loadApiEnv();
    const baseCandidates = Array.from(
      new Set([
        path.resolve(env.MEDIA_LOCAL_DIR),
        path.resolve(process.cwd(), 'apps/api', env.MEDIA_LOCAL_DIR),
        path.resolve(__dirname, '../../../', env.MEDIA_LOCAL_DIR),
        path.resolve(__dirname, '../../', env.MEDIA_LOCAL_DIR),
      ]),
    );
    const fullPath = baseCandidates
      .map((baseDir) => ({
        baseDir,
        candidate: path.resolve(baseDir, 'events', fileName),
      }))
      .find(
        ({ baseDir, candidate }) =>
          candidate.startsWith(`${baseDir}${path.sep}`) && existsSync(candidate),
      )?.candidate;

    if (!fullPath) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Event photo not found' });
    }

    const ext = fileName.split('.').pop() ?? 'jpg';
    res.setHeader('Content-Type', MIME_BY_EXT[ext] ?? 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(fullPath);
  }
}
