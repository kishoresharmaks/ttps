import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdminCampaignActionRequest,
  adminCampaignActionSchema,
  AdminCampaignCompensationRequest,
  adminCampaignCompensationSchema,
  AdminTokenAdjustmentRequest,
  adminTokenAdjustmentSchema,
  CancelPromotionCampaignRequest,
  cancelPromotionCampaignSchema,
  CreatePromotionCampaignRequest,
  createPromotionCampaignSchema,
  CreatePromotionLevelRequest,
  createPromotionLevelSchema,
  CreateTokenPackRequest,
  createTokenPackSchema,
  CreateTokenPurchaseOrderRequest,
  createTokenPurchaseOrderSchema,
  RecordFarmClickRequest,
  recordFarmClickSchema,
  RecordSearchImpressionRequest,
  recordSearchImpressionSchema,
  UpdatePromotionConfigRequest,
  updatePromotionConfigSchema,
  UpdatePromotionLevelRequest,
  updatePromotionLevelSchema,
  UpdateTokenPackRequest,
  updateTokenPackSchema,
  UpsertPromotionRateOverrideRequest,
  upsertPromotionRateOverrideSchema,
  VerifyTokenPurchaseRequest,
  verifyTokenPurchaseSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import { Prisma } from '../../generated/prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, Public, RequireMfa, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { PromotionAnalyticsService } from './promotion-analytics.service';
import { PromotionCampaignService } from './promotion-campaign.service';
import { TokenPurchaseService } from './token-purchase.service';
import { TokenWalletService } from './token-wallet.service';

@ApiTags('promotions-and-wallet')
@ApiBearerAuth()
@Controller()
export class PromotionsController {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(TokenWalletService) private readonly walletService: TokenWalletService,
    @Inject(TokenPurchaseService) private readonly purchaseService: TokenPurchaseService,
    @Inject(PromotionCampaignService) private readonly campaignService: PromotionCampaignService,
    @Inject(PromotionAnalyticsService) private readonly analyticsService: PromotionAnalyticsService
  ) {}

  // ---------------------------------------------------------------------------
  // Farmer Token Wallet & Purchases
  // ---------------------------------------------------------------------------

  @RequireRoles('FARMER')
  @Get('farmer/tokens/wallet')
  @ApiOperation({ summary: 'Get authenticated farmer token wallet balances and recent ledger' })
  getWallet(@CurrentUser() user: AuthenticatedUser) {
    return this.walletService.getWalletSummary(user.userId);
  }

  @RequireRoles('FARMER')
  @Get('farmer/tokens/packs')
  @ApiOperation({ summary: 'List active Admin-configured token packs' })
  listPacks() {
    return this.purchaseService.listActivePacks();
  }

  @RequireRoles('FARMER')
  @Post('farmer/tokens/purchases/order')
  @ApiOperation({ summary: 'Create a one-time Razorpay order for a token pack' })
  createPurchaseOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTokenPurchaseOrderSchema))
    dto: CreateTokenPurchaseOrderRequest
  ) {
    return this.purchaseService.createPurchaseOrder(user.userId, dto);
  }

  @RequireRoles('FARMER')
  @Post('farmer/tokens/purchases/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Verify Razorpay payment server-side and credit tokens idempotently' })
  verifyPurchase(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyTokenPurchaseSchema)) dto: VerifyTokenPurchaseRequest
  ) {
    return this.purchaseService.verifyPurchase(user.userId, dto);
  }

  @RequireRoles('FARMER')
  @Get('farmer/tokens/transactions')
  @ApiOperation({ summary: 'List immutable token ledger transactions for the farmer' })
  listTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') rawLimit?: string
  ) {
    return this.walletService.getWalletTransactions(user.userId, Number(rawLimit) || 50);
  }

  // ---------------------------------------------------------------------------
  // Farmer Farm Promotions
  // ---------------------------------------------------------------------------

  @RequireRoles('FARMER')
  @Get('farmer/promotions/config')
  @ApiOperation({ summary: 'Get promotion config, active levels, and LIVE targeting districts' })
  async getFarmerPromotionConfig() {
    const prisma = this.walletService.requireDb();
    const [config, levels, districts] = await Promise.all([
      this.campaignService.getConfig(),
      this.campaignService.listPromotionLevels(false),
      prisma.district.findMany({
        where: { state: 'LIVE' },
        orderBy: { nameEn: 'asc' },
        select: { id: true, code: true, nameEn: true, nameTa: true, stateName: true },
      }),
    ]);
    return { config, levels, districts };
  }

  @RequireRoles('FARMER')
  @Post('farmer/promotions/campaigns')
  @ApiOperation({ summary: 'Create and reserve tokens for a farm promotion campaign' })
  createCampaign(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPromotionCampaignSchema))
    dto: CreatePromotionCampaignRequest
  ) {
    return this.campaignService.createCampaign(user.userId, dto);
  }

  @RequireRoles('FARMER')
  @Get('farmer/promotions/campaigns')
  @ApiOperation({ summary: 'List promotion campaigns owned by the authenticated farmer' })
  listFarmerCampaigns(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: string
  ) {
    return this.campaignService.listFarmerCampaigns(user.userId, status);
  }

  @RequireRoles('FARMER')
  @Get('farmer/promotions/campaigns/:id')
  @ApiOperation({ summary: 'Get single campaign details & performance analytics' })
  getFarmerCampaignAnalytics(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) campaignId: string
  ) {
    return this.analyticsService.getCampaignAnalytics(campaignId, user.userId);
  }

  @RequireRoles('FARMER')
  @Post('farmer/promotions/campaigns/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel a promotion campaign and refund unconsumed reserved tokens' })
  cancelCampaign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) campaignId: string,
    @Body(new ZodValidationPipe(cancelPromotionCampaignSchema))
    dto: CancelPromotionCampaignRequest
  ) {
    return this.campaignService.cancelCampaignByFarmer(user.userId, campaignId, dto.reason);
  }

  // ---------------------------------------------------------------------------
  // Razorpay Webhook (Token Purchases)
  // ---------------------------------------------------------------------------

  @Public()
  @Post('promotions/webhooks/razorpay')
  @HttpCode(200)
  @ApiOperation({ summary: 'Idempotent Razorpay webhook endpoint for token purchases' })
  handleRazorpayWebhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-razorpay-signature') signature?: string
  ) {
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body ?? {});
    return this.purchaseService.handleRazorpayWebhook(rawBody, signature);
  }

  // ---------------------------------------------------------------------------
  // Public Traffic Tracking (Impressions & Clicks — zero token charge)
  // ---------------------------------------------------------------------------

  @Public()
  @Post('public/promotions/impression')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record deduplicated search impressions (bot-filtered)' })
  recordImpressions(
    @Body(new ZodValidationPipe(recordSearchImpressionSchema)) dto: RecordSearchImpressionRequest,
    @Headers('user-agent') userAgent?: string
  ) {
    return this.analyticsService.recordImpressions(dto, userAgent);
  }

  @Public()
  @Post('public/promotions/click')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record sponsored/organic farm click (bot-filtered)' })
  recordClick(
    @Body(new ZodValidationPipe(recordFarmClickSchema)) dto: RecordFarmClickRequest,
    @Headers('user-agent') userAgent?: string
  ) {
    return this.analyticsService.recordClick(dto, userAgent);
  }

  // ---------------------------------------------------------------------------
  // Admin Monetization Console (MFA + ADMIN role strictly required)
  // ---------------------------------------------------------------------------

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/token-packs')
  adminListTokenPacks() {
    const prisma = this.walletService.requireDb();
    return prisma.tokenPack.findMany({ orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }] });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/monetization/token-packs')
  adminCreateTokenPack(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTokenPackSchema)) dto: CreateTokenPackRequest
  ) {
    const prisma = this.walletService.requireDb();
    return prisma.$transaction(async (tx) => {
      const pack = await tx.tokenPack.create({ data: dto });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'TOKEN_PACK_CREATED',
          targetType: 'TokenPack',
          targetId: pack.id,
          newState: dto as Prisma.InputJsonValue,
        },
      });
      return pack;
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Patch('admin/monetization/token-packs/:id')
  adminUpdateTokenPack(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateTokenPackSchema)) dto: UpdateTokenPackRequest
  ) {
    const prisma = this.walletService.requireDb();
    return prisma.$transaction(async (tx) => {
      const pack = await tx.tokenPack.update({ where: { id }, data: dto });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'TOKEN_PACK_UPDATED',
          targetType: 'TokenPack',
          targetId: id,
          newState: dto as Prisma.InputJsonValue,
        },
      });
      return pack;
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/wallets')
  adminListWallets() {
    const prisma = this.walletService.requireDb();
    return prisma.tokenWallet.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: {
        farmer: { select: { id: true, fullName: true, email: true, phone: true } },
      },
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/purchases')
  adminListPurchases() {
    const prisma = this.walletService.requireDb();
    return prisma.tokenPurchase.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        farmer: { select: { id: true, fullName: true, email: true } },
        tokenPack: { select: { id: true, name: true } },
      },
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/ledger')
  adminListLedger() {
    const prisma = this.walletService.requireDb();
    return prisma.tokenLedger.findMany({
      orderBy: { createdAt: 'desc' },
      take: 150,
      include: {
        wallet: {
          include: {
            farmer: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/monetization/adjustments')
  adminAdjustTokens(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(adminTokenAdjustmentSchema)) dto: AdminTokenAdjustmentRequest,
    @Req() req: Request
  ) {
    return this.walletService.adminAdjustBalance(actor, dto, req.ip);
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/promotion-levels')
  adminListPromotionLevels() {
    return this.campaignService.listPromotionLevels(true);
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/monetization/promotion-levels')
  adminCreatePromotionLevel(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPromotionLevelSchema)) dto: CreatePromotionLevelRequest
  ) {
    const prisma = this.walletService.requireDb();
    return prisma.$transaction(async (tx) => {
      const level = await tx.promotionLevel.create({
        data: {
          ...dto,
          configuration: (dto.configuration ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'PROMOTION_LEVEL_CREATED',
          targetType: 'PromotionLevel',
          targetId: level.id,
          newState: dto as Prisma.InputJsonValue,
        },
      });
      return level;
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Patch('admin/monetization/promotion-levels/:id')
  adminUpdatePromotionLevel(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePromotionLevelSchema)) dto: UpdatePromotionLevelRequest
  ) {
    const prisma = this.walletService.requireDb();
    return prisma.$transaction(async (tx) => {
      const level = await tx.promotionLevel.update({
        where: { id },
        data: {
          ...dto,
          configuration: (dto.configuration ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'PROMOTION_LEVEL_UPDATED',
          targetType: 'PromotionLevel',
          targetId: id,
          newState: dto as Prisma.InputJsonValue,
        },
      });
      return level;
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/monetization/rate-overrides')
  adminUpsertRateOverride(
    @Body(new ZodValidationPipe(upsertPromotionRateOverrideSchema))
    dto: UpsertPromotionRateOverrideRequest
  ) {
    const prisma = this.walletService.requireDb();
    return prisma.promotionRateOverride.create({
      data: {
        promotionLevelId: dto.promotionLevelId,
        districtId: dto.districtId,
        dailyTokenRate: dto.dailyTokenRate,
        effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date(),
        effectiveUntil: dto.effectiveUntil ? new Date(dto.effectiveUntil) : null,
        isActive: dto.isActive,
      },
      include: { district: { select: { nameEn: true } }, promotionLevel: { select: { name: true } } },
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Delete('admin/monetization/rate-overrides/:id')
  adminDeleteRateOverride(@Param('id', ParseUUIDPipe) id: string) {
    const prisma = this.walletService.requireDb();
    return prisma.promotionRateOverride.delete({ where: { id } });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/config')
  adminGetConfig() {
    return this.campaignService.getConfig();
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Patch('admin/monetization/config')
  adminUpdateConfig(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(updatePromotionConfigSchema)) dto: UpdatePromotionConfigRequest
  ) {
    const prisma = this.walletService.requireDb();
    return prisma.$transaction(async (tx) => {
      await this.campaignService.getConfig();
      const updated = await tx.promotionConfig.update({
        where: { id: 'default' },
        data: {
          ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
          ...(dto.maxSponsoredSlots !== undefined ? { maxSponsoredSlots: dto.maxSponsoredSlots } : {}),
          ...(dto.allowedDurations !== undefined
            ? { allowedDurations: dto.allowedDurations as Prisma.InputJsonValue }
            : {}),
          ...(dto.maxDurationDays !== undefined ? { maxDurationDays: dto.maxDurationDays } : {}),
          ...(dto.minQualityScore !== undefined ? { minQualityScore: dto.minQualityScore } : {}),
          ...(dto.allowScheduledStart !== undefined
            ? { allowScheduledStart: dto.allowScheduledStart }
            : {}),
          ...(dto.organicWeights !== undefined
            ? { organicWeights: dto.organicWeights as Prisma.InputJsonValue }
            : {}),
          updatedById: actor.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'PROMOTION_CONFIG_UPDATED',
          targetType: 'PromotionConfig',
          targetId: 'default',
          newState: dto as Prisma.InputJsonValue,
        },
      });
      return updated;
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/campaigns')
  adminListCampaigns(@Query('status') status?: string) {
    const prisma = this.walletService.requireDb();
    return prisma.promotionCampaign.findMany({
      where: status && status !== 'ALL' ? { status: status as never } : {},
      orderBy: { createdAt: 'desc' },
      take: 150,
      include: {
        farm: { select: { id: true, name: true, slug: true } },
        farmer: { select: { id: true, fullName: true, email: true } },
        promotionLevel: { select: { id: true, name: true, code: true } },
        targetDistrict: { select: { id: true, nameEn: true } },
        _count: { select: { searchImpressions: true, farmClicks: true } },
      },
    });
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/monetization/campaigns/:id/action')
  @HttpCode(200)
  adminManageCampaign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) campaignId: string,
    @Body(new ZodValidationPipe(adminCampaignActionSchema)) dto: AdminCampaignActionRequest
  ) {
    return this.campaignService.adminManageCampaign(actor, campaignId, dto);
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/monetization/campaigns/:id/compensate')
  @HttpCode(200)
  adminCompensateCampaign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) campaignId: string,
    @Body(new ZodValidationPipe(adminCampaignCompensationSchema))
    dto: AdminCampaignCompensationRequest
  ) {
    return this.campaignService.adminCompensateCampaign(actor, campaignId, dto);
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/monetization/report')
  adminGetMonetizationReport() {
    return this.analyticsService.getAdminMonetizationReport();
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/monetization/settlements/run')
  @HttpCode(200)
  adminRunSettlement() {
    return this.campaignService.settleDueCampaigns();
  }
}
