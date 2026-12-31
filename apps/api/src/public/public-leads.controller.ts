import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  NotFoundException,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RecordFarmLeadRequest, recordFarmLeadSchema } from '@ttps/shared';
import type { Request } from 'express';
import { Public } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('public-leads')
@Controller('public/farms')
export class PublicLeadsController {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(JwtService) private readonly jwtService: JwtService
  ) {}

  private async resolveOptionalCustomer(req: Request): Promise<{
    id: string;
    fullName: string | null;
    phone: string | null;
    email: string | null;
  } | null> {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;

    try {
      const payload = await this.jwtService.verifyAsync<{ sub?: string; sid?: string }>(token);
      if (!payload.sub || !payload.sid || !this.prismaService.client) return null;

      const session = await this.prismaService.client.session.findUnique({
        where: { id: payload.sid },
        select: {
          revokedAt: true,
          expiresAt: true,
          user: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              email: true,
              status: true,
              userRoles: { where: { role: { code: 'CUSTOMER' } }, select: { id: true } },
            },
          },
        },
      });
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt < new Date() ||
        session.user.status !== 'ACTIVE' ||
        session.user.id !== payload.sub ||
        session.user.userRoles.length === 0
      ) {
        return null;
      }
      return {
        id: session.user.id,
        fullName: session.user.fullName,
        phone: session.user.phone,
        email: session.user.email,
      };
    } catch {
      return null;
    }
  }

  private async reverseGeocodeCity(latitude?: number, longitude?: number): Promise<string | null> {
    if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=10`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'TTPS-Platform/1.0 (https://thathathotam.com)' },
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        address?: {
          city?: string;
          town?: string;
          village?: string;
          county?: string;
          state_district?: string;
          state?: string;
        };
      };
      const addr = data.address;
      if (!addr) return null;
      const primary =
        addr.city || addr.town || addr.village || addr.state_district || addr.county || null;
      if (primary && addr.state && primary !== addr.state) {
        return `${primary}, ${addr.state}`;
      }
      return primary || addr.state || null;
    } catch {
      return null;
    }
  }

  @Public()
  @Post('lead')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Record a registered customer visit or guest call/WhatsApp lead and notify the farm owner in-app',
  })
  async recordFarmLead(
    @Body(new ZodValidationPipe(recordFarmLeadSchema)) dto: RecordFarmLeadRequest,
    @Req() req: Request
  ) {
    const prisma = this.prismaService.client;
    if (!prisma) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }

    const farm = await prisma.farm.findFirst({
      where: { id: dto.farmId, status: 'PUBLISHED' },
      select: {
        id: true,
        name: true,
        farmerUserId: true,
        districtId: true,
        district: { select: { nameEn: true } },
      },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'PUBLIC_FARM_NOT_FOUND', message: 'Farm not found' });
    }

    const customer = await this.resolveOptionalCustomer(req);

    // Guests only notify on call/WhatsApp contact intent with captured details
    if (!customer) {
      if (dto.action === 'profile_viewed') {
        return { ok: true, notified: false, reason: 'GUEST_PROFILE_VIEW' };
      }
      if (!dto.guestName?.trim() || !dto.guestPhone?.trim() || !dto.guestLocation?.trim()) {
        throw new BadRequestException({
          code: 'GUEST_CONTACT_DETAILS_REQUIRED',
          message: 'Please provide your name, mobile number, and location before connecting.',
        });
      }
    }

    // Prevent owner self-notifications when previewing their own farm
    if (customer && customer.id === farm.farmerUserId) {
      return { ok: true, notified: false, reason: 'SELF_VISIT' };
    }

    // Deduplicate logged-in profile views to max 1 per customer per farm per 24h
    if (dto.action === 'profile_viewed' && customer) {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const existing = await prisma.notification.findFirst({
        where: {
          userId: farm.farmerUserId,
          eventType: 'FARM_PROFILE_VIEWED',
          targetId: farm.id,
          createdAt: { gte: since },
          metadata: { path: ['customerUserId'], equals: customer.id },
        },
        select: { id: true },
      });
      if (existing) {
        return { ok: true, notified: false, reason: 'DEDUPLICATED_24H' };
      }
    }

    const visitorName = customer?.fullName?.trim() || dto.guestName?.trim() || 'Registered Member';
    const visitorPhone = customer?.phone?.trim() || dto.guestPhone?.trim() || null;
    const visitorEmail = customer?.email?.trim() || null;
    const resolvedLocation =
      dto.guestLocation?.trim() ||
      (await this.reverseGeocodeCity(dto.latitude, dto.longitude)) ||
      null;
    const visitorLocation = resolvedLocation;

    const eventType =
      dto.action === 'call_clicked'
        ? 'FARM_CALL_LEAD'
        : dto.action === 'whatsapp_clicked'
          ? 'FARM_WHATSAPP_LEAD'
          : 'FARM_PROFILE_VIEWED';

    const actionTitle =
      dto.action === 'call_clicked'
        ? `Call Inquiry — ${farm.name}`
        : dto.action === 'whatsapp_clicked'
          ? `WhatsApp Inquiry — ${farm.name}`
          : `New Visitor — ${farm.name}`;

    const actionVerb =
      dto.action === 'call_clicked'
        ? 'clicked Call for'
        : dto.action === 'whatsapp_clicked'
          ? 'clicked WhatsApp for'
          : 'visited your farm page for';

    const contactLine = visitorPhone
      ? `Phone: ${visitorPhone}`
      : visitorEmail
        ? `Email: ${visitorEmail}`
        : 'Registered account';

    const locationPhrase = visitorLocation ? ` from ${visitorLocation}` : '';
    const body = `${visitorName}${locationPhrase} ${actionVerb} ${farm.name}. ${contactLine}`;

    await prisma.notification.create({
      data: {
        userId: farm.farmerUserId,
        eventType,
        title: actionTitle,
        body,
        targetType: 'Farm',
        targetId: farm.id,
        actionUrl: '/farmer/notifications',
        metadata: {
          action: dto.action,
          platform: dto.platform,
          isLoggedIn: Boolean(customer),
          customerUserId: customer?.id ?? null,
          visitorName,
          visitorPhone,
          visitorEmail,
          visitorLocation,
          farmId: farm.id,
          farmName: farm.name,
        },
      },
    });

    await prisma.analyticsEvent
      .create({
        data: {
          eventType:
            dto.action === 'call_clicked'
              ? 'call_clicked'
              : dto.action === 'whatsapp_clicked'
                ? 'whatsapp_clicked'
                : 'farm_profile_viewed',
          farmId: farm.id,
          districtId: farm.districtId,
          platform: dto.platform,
          metadata: {
            isLoggedIn: Boolean(customer),
            hasVisitorPhone: Boolean(visitorPhone),
          },
        },
      })
      .catch(() => {});

    return { ok: true, notified: true, eventType };
  }
}
