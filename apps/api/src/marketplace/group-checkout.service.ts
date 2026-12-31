import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  BOOKING_HOLD_MINUTES,
  CheckoutGroupProgramRequest,
  todayInIndia,
} from '@ttps/shared';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { BookingExpiryService } from './booking-expiry.service';
import { BookingsService } from './bookings.service';
import { GroupAvailabilityService } from './group-availability.service';
import { PaymentGatewayRegistry } from './payment-gateway';

@Injectable()
export class GroupCheckoutService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(BookingExpiryService) private readonly expiryService: BookingExpiryService,
    @Inject(GroupAvailabilityService) private readonly groupAvailability: GroupAvailabilityService,
    @Inject(PaymentGatewayRegistry) private readonly gatewayRegistry: PaymentGatewayRegistry,
    @Inject(BookingsService) private readonly bookingsService: BookingsService,
  ) {}

  private requireDb(): PrismaClient {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  private assertIdempotentReplayMatch(
    existing: {
      customerUserId: string;
      bookingType: string;
      groupProgramRequestId: string | null;
      payments: Array<{ rawPayload: unknown }>;
    },
    customerUserId: string,
    requestId: string,
  ) {
    if (existing.customerUserId !== customerUserId) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_CONFLICT',
        message: 'Idempotency key belongs to a different account',
      });
    }
    if (existing.bookingType !== 'GROUP_QUOTED' || existing.groupProgramRequestId !== requestId) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'Idempotency key was already used for a different booking',
      });
    }

    const latestPayment = existing.payments[0] ?? null;
    return {
      idempotentReplay: true,
      reusedPendingCheckout: false,
      booking: existing,
      payment: latestPayment,
      checkout: (latestPayment?.rawPayload as Record<string, unknown> | null) ?? null,
    };
  }

  async checkoutGroupProgramRequest(
    customerUserId: string,
    requestId: string,
    dto: CheckoutGroupProgramRequest,
    meta: RequestMeta,
  ) {
    const prisma = this.requireDb();

    const preLockReplay = await prisma.booking.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
        farm: { select: { id: true, name: true, nameTa: true, slug: true } },
        experience: { select: { id: true, titleEn: true, titleTa: true } },
        slot: true,
        qrPass: true,
      },
    });
    if (preLockReplay) {
      return this.assertIdempotentReplayMatch(preLockReplay, customerUserId, requestId);
    }

    const [requestPre, config, customer] = await Promise.all([
      prisma.groupProgramRequest.findUnique({
        where: { id: requestId },
        include: {
          farm: { include: { district: { select: { id: true, state: true } } } },
          slots: {
            include: { slot: { include: { experience: true } } },
            orderBy: [{ slotDate: 'asc' }, { slotId: 'asc' }],
          },
        },
      }),
      prisma.platformCommercialConfig.findUnique({ where: { id: 'default' } }),
      prisma.user.findUnique({
        where: { id: customerUserId },
        select: { emailVerifiedAt: true, phoneVerifiedAt: true },
      }),
    ]);

    if (!requestPre) {
      throw new NotFoundException({
        code: 'GROUP_PROGRAM_REQUEST_NOT_FOUND',
        message: 'Group program request not found',
      });
    }

    if (requestPre.customerUserId !== customerUserId) {
      throw new ForbiddenException({
        code: 'GROUP_PROGRAM_ACCESS_DENIED',
        message: 'You do not have access to this group program request',
      });
    }

    if (dto.provider === 'OFFLINE') {
      if (!config?.payOnArrivalEnabled) {
        throw new ForbiddenException({
          code: 'PAY_ON_ARRIVAL_DISABLED',
          message: 'Pay on Arrival is currently unavailable',
        });
      }
      if (!customer?.emailVerifiedAt || (config.smsOtpEnabled && !customer.phoneVerifiedAt)) {
        throw new ForbiddenException({
          code: 'VERIFICATION_REQUIRED',
          message: 'Verify your email and required phone number before reserving',
        });
      }
    }

    if (!requestPre.farm || requestPre.farm.status !== 'PUBLISHED' || requestPre.farm.district.state !== 'LIVE') {
      throw new BadRequestException({
        code: 'FARM_NOT_BOOKABLE',
        message: 'Bookings are allowed only for published farms in LIVE districts',
      });
    }

    const startDateIso = requestPre.preferredStartDate.toISOString().slice(0, 10);
    if (startDateIso < todayInIndia()) {
      throw new BadRequestException({
        code: 'SLOT_DATE_PASSED',
        message: 'Group bookings cannot be initiated for past start dates',
      });
    }

    const override = await prisma.partnerCommercialOverride.findUnique({
      where: { partnerUserId: requestPre.farm.farmerUserId },
    });

    // Pre-order validation & active-hold short-circuit so we do not create unnecessary gateway orders
    if (requestPre.status !== 'ACCEPTED' || requestPre.convertedBookingId !== null) {
      throw new ConflictException({
        code: 'GROUP_REQUEST_NOT_ACCEPTED',
        message: `Group program request must be ACCEPTED and unconverted (current status: ${requestPre.status})`,
      });
    }
    if (!requestPre.quotedTotalPaise || requestPre.quotedTotalPaise <= 0) {
      throw new BadRequestException({
        code: 'INVALID_GROUP_QUOTATION',
        message: 'Group program request does not have a valid positive quotation amount',
      });
    }
    const preNow = new Date();
    if (requestPre.quoteExpiresAt && requestPre.quoteExpiresAt.getTime() <= preNow.getTime()) {
      throw new ConflictException({
        code: 'GROUP_QUOTE_EXPIRED',
        message: 'This group quotation has expired and can no longer be checked out',
      });
    }
    if (requestPre.slots.length === 0) {
      throw new BadRequestException({
        code: 'GROUP_SLOTS_NOT_CONFIGURED',
        message: 'No availability slots are linked to this group quotation',
      });
    }

    await this.expiryService.runExpiry({ customerUserId }, prisma);

    const preActive = await prisma.booking.findFirst({
      where: {
        groupProgramRequestId: requestPre.id,
        OR: [
          { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
          { status: 'PENDING_PAYMENT', expiresAt: { gt: new Date() } },
        ],
      },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
        farm: { select: { id: true, name: true, nameTa: true, slug: true } },
        experience: { select: { id: true, titleEn: true, titleTa: true } },
        slot: true,
        qrPass: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (preActive) {
      if (preActive.status === 'PENDING_PAYMENT') {
        const existingPayment = preActive.payments[0] ?? null;
        return {
          idempotentReplay: true,
          reusedPendingCheckout: true,
          booking: preActive,
          payment: existingPayment,
          checkout: (existingPayment?.rawPayload as Record<string, unknown> | null) ?? null,
        };
      }
      throw new ConflictException({
        code: 'GROUP_REQUEST_ALREADY_BOOKED',
        message: `Group program request already has an active booking (${preActive.bookingCode})`,
      });
    }

    const bookingCode = `TTPS-GRP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const order = await this.gatewayRegistry.createOrder(dto.provider, {
      bookingCode,
      amountPaise: requestPre.quotedTotalPaise,
      currency: 'INR',
    });

    try {
      return await prisma.$transaction(async (tx) => {
        // Strict lock order: customer first, then farm-date locks inside reserveGroupSlotsInTx
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cust:${customerUserId}`}))`;

        const lockedReplay = await tx.booking.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
          include: {
            payments: { orderBy: { createdAt: 'desc' }, take: 1 },
            farm: { select: { id: true, name: true, nameTa: true, slug: true } },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
          },
        });
        if (lockedReplay) {
          return this.assertIdempotentReplayMatch(lockedReplay, customerUserId, requestId);
        }

        // Release any expired holds belonging to this customer before checking active bookings
        await this.expiryService.expireStalePendingBookingsInTx(tx, { customerUserId });

        const request = await tx.groupProgramRequest.findUnique({
          where: { id: requestId },
          include: {
            slots: {
              include: { slot: true },
              orderBy: [{ slotDate: 'asc' }, { slotId: 'asc' }],
            },
          },
        });

        if (!request) {
          throw new NotFoundException({
            code: 'GROUP_PROGRAM_REQUEST_NOT_FOUND',
            message: 'Group program request not found',
          });
        }
        if (request.customerUserId !== customerUserId) {
          throw new ForbiddenException({
            code: 'GROUP_PROGRAM_ACCESS_DENIED',
            message: 'You do not have access to this group program request',
          });
        }
        if (request.status !== 'ACCEPTED' || request.convertedBookingId !== null) {
          throw new ConflictException({
            code: 'GROUP_REQUEST_NOT_ACCEPTED',
            message: `Group program request must be ACCEPTED and unconverted (current status: ${request.status})`,
          });
        }
        if (!request.quotedTotalPaise || request.quotedTotalPaise <= 0) {
          throw new BadRequestException({
            code: 'INVALID_GROUP_QUOTATION',
            message: 'Group program request does not have a valid positive quotation amount',
          });
        }

        const now = new Date();
        if (request.quoteExpiresAt && request.quoteExpiresAt.getTime() <= now.getTime()) {
          throw new ConflictException({
            code: 'GROUP_QUOTE_EXPIRED',
            message: 'This group quotation has expired and can no longer be checked out',
          });
        }

        // Prevent multiple active bookings for the same request; reuse active unpaid hold if present
        const activeForRequest = await tx.booking.findFirst({
          where: {
            groupProgramRequestId: request.id,
            OR: [
              { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
              { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
            ],
          },
          include: {
            payments: { orderBy: { createdAt: 'desc' }, take: 1 },
            farm: { select: { id: true, name: true, nameTa: true, slug: true } },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
            qrPass: true,
          },
          orderBy: { createdAt: 'desc' },
        });

        if (activeForRequest) {
          if (activeForRequest.status === 'PENDING_PAYMENT') {
            const existingPayment = activeForRequest.payments[0] ?? null;
            return {
              idempotentReplay: true,
              reusedPendingCheckout: true,
              booking: activeForRequest,
              payment: existingPayment,
              checkout: (existingPayment?.rawPayload as Record<string, unknown> | null) ?? null,
            };
          }
          throw new ConflictException({
            code: 'GROUP_REQUEST_ALREADY_BOOKED',
            message: `Group program request already has an active booking (${activeForRequest.bookingCode})`,
          });
        }

        if (dto.provider === 'OFFLINE') {
          const arrivalReservations = await tx.booking.count({
            where: { customerUserId, status: 'ARRIVAL_RESERVED' },
          });
          const cap = config?.payOnArrivalMaxActivePerCustomer ?? 2;
          if (arrivalReservations >= cap) {
            throw new ConflictException({
              code: 'PAY_ON_ARRIVAL_LIMIT_REACHED',
              message: `You may have at most ${cap} active Pay on Arrival reservations.`,
            });
          }
        }

        if (request.slots.length === 0) {
          throw new BadRequestException({
            code: 'GROUP_SLOTS_NOT_CONFIGURED',
            message: 'No availability slots are linked to this group quotation',
          });
        }

        const slotIds = request.slots.map((s) => s.slotId);
        const linkedSlots = await tx.availabilitySlot.findMany({
          where: { id: { in: slotIds } },
          include: { experience: { select: { id: true, isActive: true, farmId: true } } },
        });
        if (linkedSlots.length !== slotIds.length) {
          throw new BadRequestException({
            code: 'GROUP_SLOTS_INVALID',
            message: 'One or more linked availability slots no longer exist',
          });
        }
        for (const ls of linkedSlots) {
          if (!ls.experience.isActive || ls.experience.farmId !== request.farmId) {
            throw new BadRequestException({
              code: 'EXPERIENCE_NOT_BOOKABLE',
              message: 'Selected experience is unavailable on this farm',
            });
          }
        }

        // Reserve all slots across the entire approved date range atomically
        // (acquires farmdate locks in sorted order, sweeps stale holds, validates conflicts & capacity)
        await this.groupAvailability.reserveGroupSlotsInTx(tx, {
          groupProgramRequestId: request.id,
          farmId: request.farmId,
          preferredStartDate: request.preferredStartDate,
          preferredEndDate: request.preferredEndDate,
          estimatedGuests: request.estimatedGuests,
        });

        const primaryGroupSlot = request.slots[0]!;
        const primarySlot = linkedSlots.find((ls) => ls.id === primaryGroupSlot.slotId)!;

        // All-inclusive quotation pricing: customer pays exact quotedTotalPaise, zero extra platform fee
        const totalPayablePaise = request.quotedTotalPaise;
        const subtotalPaise = totalPayablePaise;
        const platformFeePaise = 0;
        const commissionBps = override?.commissionBps ?? config?.defaultCommissionBps ?? 0;
        const payoutTaxBps = config?.defaultPayoutTaxBps ?? 0;
        const platformCommissionPaise = Math.round((totalPayablePaise * commissionBps) / 10_000);
        const payoutTaxPaise = Math.round((totalPayablePaise * payoutTaxBps) / 10_000);
        const farmerNetPaise = Math.max(0, totalPayablePaise - platformCommissionPaise - payoutTaxPaise);
        const unitPricePaise = Math.floor(totalPayablePaise / request.estimatedGuests);

        const fullRefundNoticeHours = config?.fullRefundNoticeHours ?? 24;
        const partialRefundNoticeHours = config?.partialRefundNoticeHours ?? 6;
        const partialRefundBps = config?.partialRefundBps ?? 5000;

        const expiresAt =
          dto.provider === 'OFFLINE'
            ? null
            : new Date(now.getTime() + BOOKING_HOLD_MINUTES * 60_000);
        const bookingStatus = dto.provider === 'OFFLINE' ? 'ARRIVAL_RESERVED' : 'PENDING_PAYMENT';

        const booking = await tx.booking.create({
          data: {
            bookingCode,
            idempotencyKey: dto.idempotencyKey,
            customerUserId,
            farmId: request.farmId,
            experienceId: primarySlot.experienceId,
            slotId: primarySlot.id,
            slotDate: primarySlot.slotDate,
            guestCount: request.estimatedGuests,
            unitPricePaise,
            subtotalPaise,
            platformFeePaise,
            commissionBpsSnapshot: commissionBps,
            platformCommissionPaise,
            payoutTaxBps,
            payoutTaxPaise,
            farmerNetPaise,
            totalPayablePaise,
            fullRefundNoticeHours,
            partialRefundNoticeHours,
            partialRefundBps,
            status: bookingStatus,
            bookingType: 'GROUP_QUOTED',
            groupProgramRequestId: request.id,
            expiresAt,
            guestNotes: dto.guestNotes ?? null,
          },
          include: {
            farm: { select: { id: true, name: true, nameTa: true, slug: true } },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
          },
        });

        const payment = await tx.payment.create({
          data: {
            bookingId: booking.id,
            provider: dto.provider,
            idempotencyKey: `${dto.idempotencyKey}:pay`,
            providerOrderId: order.providerOrderId,
            amountPaise: totalPayablePaise,
            currency: 'INR',
            status: 'CREATED',
            rawPayload: order.checkoutPayload as Prisma.InputJsonValue,
          },
        });

        if (dto.provider === 'OFFLINE') {
          const passCode = `QR-${booking.bookingCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
          await tx.qrVisitPass.create({
            data: {
              bookingId: booking.id,
              passCode,
              signature: this.bookingsService.computeQrSignature(passCode),
              status: 'ISSUED',
            },
          });

          const converted = await tx.groupProgramRequest.updateMany({
            where: {
              id: request.id,
              status: 'ACCEPTED',
              convertedBookingId: null,
            },
            data: {
              status: 'CONVERTED',
              convertedBookingId: booking.id,
            },
          });
          if (converted.count !== 1) {
            throw new ConflictException({
              code: 'GROUP_REQUEST_CONVERSION_FAILED',
              message: 'Group program request could not be converted atomically',
            });
          }
        }

        await tx.auditLog.create({
          data: {
            actorUserId: customerUserId,
            actorRole: 'CUSTOMER',
            action: 'GROUP_PROGRAM_CHECKOUT_INITIATED',
            targetType: 'Booking',
            targetId: booking.id,
            newState: {
              bookingCode: booking.bookingCode,
              bookingType: 'GROUP_QUOTED',
              groupProgramRequestId: request.id,
              totalPayablePaise,
              platformFeePaise,
              provider: dto.provider,
              status: bookingStatus,
              expiresAt: expiresAt?.toISOString() ?? null,
            },
            ipAddress: meta.ipAddress ?? null,
          },
        });

        const finalBooking =
          dto.provider === 'OFFLINE'
            ? await tx.booking.findUniqueOrThrow({
                where: { id: booking.id },
                include: {
                  farm: { select: { id: true, name: true, nameTa: true, slug: true } },
                  experience: { select: { id: true, titleEn: true, titleTa: true } },
                  slot: true,
                  qrPass: true,
                },
              })
            : booking;

        return {
          idempotentReplay: false,
          reusedPendingCheckout: false,
          booking: finalBooking,
          payment,
          checkout:
            dto.provider === 'OFFLINE'
              ? { ...order.checkoutPayload, message: 'Group reservation confirmed. Payment is due at the farm.' }
              : order.checkoutPayload,
        };
      });
    } catch (error) {
      if (error instanceof PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = String(error.meta?.target ?? '');
        if (target.includes('idempotency')) {
          const replay = await prisma.booking.findUnique({
            where: { idempotencyKey: dto.idempotencyKey },
            include: {
              payments: { orderBy: { createdAt: 'desc' }, take: 1 },
              farm: { select: { id: true, name: true, nameTa: true, slug: true } },
              experience: { select: { id: true, titleEn: true, titleTa: true } },
              slot: true,
            },
          });
          if (replay) {
            return this.assertIdempotentReplayMatch(replay, customerUserId, requestId);
          }
        }
        throw new ConflictException({
          code: 'GROUP_CHECKOUT_CONFLICT',
          message: 'This farm or quotation already has a conflicting booking',
        });
      }
      throw error;
    }
  }
}
