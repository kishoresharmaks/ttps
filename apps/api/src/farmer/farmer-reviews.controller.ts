import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  FarmerReviewModerationRequest,
  farmerReviewModerationSchema,
  FarmerReviewReplyRequest,
  farmerReviewReplySchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('farmer-reviews')
@ApiBearerAuth()
@RequireRoles('FARMER')
@Controller('farmer/farms/:farmId/reviews')
export class FarmerReviewsController {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  private requireDb() {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  private async requireOwnedFarm(farmId: string, farmerUserId: string) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      select: { id: true, name: true, farmerUserId: true },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== farmerUserId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_REQUIRED',
        message: 'You can only manage reviews for your own farms',
      });
    }
    return farm;
  }

  @Get()
  @ApiOperation({ summary: 'List all reviews, rating summary, and 5-1 star breakdown for an owned farm' })
  async listFarmReviews(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string
  ) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedFarm(farmId, user.userId);

    const reviews = await prisma.bookingReview.findMany({
      where: { farmId },
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { fullName: true } },
        booking: { select: { bookingCode: true, createdAt: true } },
      },
    });

    const published = reviews.filter((r) => r.moderationStatus === 'PUBLISHED');
    const breakdown: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    for (const r of published) {
      sum += r.rating;
      const star = Math.min(5, Math.max(1, r.rating));
      breakdown[star] = (breakdown[star] ?? 0) + 1;
    }

    const averageRating =
      published.length > 0 ? Math.round((sum / published.length) * 10) / 10 : null;

    return {
      farm: { id: farm.id, name: farm.name },
      summary: {
        averageRating,
        totalReviews: reviews.length,
        publishedCount: published.length,
        hiddenCount: reviews.length - published.length,
        breakdown,
      },
      items: reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        hostReply: r.hostReply,
        hostRepliedAt: r.hostRepliedAt,
        moderationStatus: r.moderationStatus,
        createdAt: r.createdAt,
        customerName: r.customer.fullName || 'Verified Guest',
        bookingCode: r.booking.bookingCode,
        visitDate: r.booking.createdAt,
      })),
    };
  }

  @Post(':reviewId/reply')
  @HttpCode(200)
  @ApiOperation({ summary: 'Post or update an official host reply on a review for an owned farm' })
  async replyToReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body(new ZodValidationPipe(farmerReviewReplySchema)) dto: FarmerReviewReplyRequest,
    @Req() req: Request
  ) {
    const prisma = this.requireDb();
    await this.requireOwnedFarm(farmId, user.userId);

    const existing = await prisma.bookingReview.findUnique({ where: { id: reviewId } });
    if (!existing || existing.farmId !== farmId) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found for this farm' });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.bookingReview.update({
        where: { id: reviewId },
        data: {
          hostReply: dto.reply,
          hostRepliedAt: new Date(),
          hostRepliedById: user.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.userId,
          actorRole: 'FARMER',
          action: 'FARMER_REVIEW_REPLIED',
          targetType: 'BookingReview',
          targetId: reviewId,
          oldState: { hostReply: existing.hostReply },
          newState: { hostReply: dto.reply, farmId },
          ipAddress: req.ip ?? null,
        },
      });

      return updated;
    });
  }

  @Patch(':reviewId/moderation')
  @ApiOperation({ summary: 'Hide or unhide a review on an owned farm (audited for Admin oversight)' })
  async moderateReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body(new ZodValidationPipe(farmerReviewModerationSchema)) dto: FarmerReviewModerationRequest,
    @Req() req: Request
  ) {
    const prisma = this.requireDb();
    await this.requireOwnedFarm(farmId, user.userId);

    const existing = await prisma.bookingReview.findUnique({ where: { id: reviewId } });
    if (!existing || existing.farmId !== farmId) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found for this farm' });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.bookingReview.update({
        where: { id: reviewId },
        data: {
          moderationStatus: dto.moderationStatus,
          moderatedById: user.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.userId,
          actorRole: 'FARMER',
          action: 'FARMER_REVIEW_MODERATION_UPDATED',
          targetType: 'BookingReview',
          targetId: reviewId,
          oldState: { moderationStatus: existing.moderationStatus },
          newState: { moderationStatus: dto.moderationStatus, farmId },
          ipAddress: req.ip ?? null,
        },
      });

      return updated;
    });
  }
}
