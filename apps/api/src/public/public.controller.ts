import { Body, Controller, Get, Inject, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  AdminAnalyticsQuery,
  adminAnalyticsQuerySchema,
  isAnalyticsDateRangeWithinLimit,
  PublicFarmsQuery,
  publicFarmsQuerySchema,
  RecordPublicAnalyticsEventRequest,
  recordPublicAnalyticsEventSchema,
} from '@ttps/shared';
import { z } from 'zod';
import type { Response } from 'express';
import { Public, RequireMfa, RequirePermissions, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PublicService } from './public.service';
import { ANALYTICS_REPORT_CATEGORIES, buildAnalyticsReportCsv } from './analytics-report';

const analyticsExportQuerySchema = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  districtId: z.string().uuid().optional(),
  category: z.enum(ANALYTICS_REPORT_CATEGORIES).default('overview'),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  message: 'Analytics start date (from) must be on or before end date (to)',
}).refine((value) => isAnalyticsDateRangeWithinLimit(value.from, value.to), {
  message: 'Analytics export date range cannot exceed 366 days',
});

@ApiTags('public-discovery')
@Controller('public')
export class PublicController {
  constructor(@Inject(PublicService) private readonly publicService: PublicService) {}

  @Public()
  @Get('farms')
  @ApiOperation({
    summary: 'List published farms strictly within LIVE districts for public discovery',
  })
  listFarms(@Query(new ZodValidationPipe(publicFarmsQuerySchema)) query: PublicFarmsQuery) {
    return this.publicService.listPublicFarms(query);
  }

  @Public()
  @Get('farms/:slug')
  @ApiOperation({
    summary: 'Get public farm profile by slug (excludes private farmer email/phone & unapproved media)',
  })
  getFarmBySlug(@Param('slug') slug: string) {
    return this.publicService.getPublicFarmBySlug(slug);
  }

  @Public()
  @Get('catalogues')
  @ApiOperation({ summary: 'List active bilingual reference catalogue presets' })
  listCatalogues() {
    return this.publicService.listActiveCatalogues();
  }

  @Public()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('analytics/events')
  @ApiOperation({
    summary: 'Record Phase 1 discovery and contact-intent events (call/WhatsApp = intent only)',
  })
  recordAnalyticsEvent(
    @Body(new ZodValidationPipe(recordPublicAnalyticsEventSchema))
    dto: RecordPublicAnalyticsEventRequest
  ) {
    return this.publicService.recordAnalyticsEvent(dto);
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('audit.read')
  @RequireMfa()
  @Get('analytics/summary')
  @ApiOperation({ summary: 'Authoritative discovery, intent, farm lifecycle, and marketplace BI metrics (Admin only)' })
  getAnalyticsSummary(
    @Query(new ZodValidationPipe(adminAnalyticsQuerySchema)) query: AdminAnalyticsQuery
  ) {
    return this.publicService.getAnalyticsSummary(query);
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('audit.read')
  @RequireMfa()
  @Get('analytics/export.csv')
  async exportAnalyticsCsv(@Query(new ZodValidationPipe(analyticsExportQuerySchema)) query: z.infer<typeof analyticsExportQuerySchema>, @Res() res: Response) {
    const summary = await this.publicService.getAnalyticsSummary(query);
    const csv = buildAnalyticsReportCsv(summary, query.category);
    const filename = query.category === 'overview' ? 'ttps-analytics.csv' : `ttps-${query.category}-report.csv`;
    res.status(200).type('text/csv; charset=utf-8').setHeader('Content-Disposition', `attachment; filename="${filename}"`).send(csv);
  }
}
