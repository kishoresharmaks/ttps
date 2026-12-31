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
  AdminBookingsQuery,
  AdminReviewsQuery,
  BOOKING_HOLD_MINUTES,
  CustomerBookingsQuery,
  MAX_ACTIVE_HOLDS,
  OpsQrBookingsQuery,
  OwnerBookingsQuery,
  PublicReviewsQuery,
  REHOLD_COOLDOWN_MINUTES,
  RequestPhoneOtpRequest,
  VerifyPhoneOtpRequest,
  VerifyRazorpayPaymentRequest,
  calculateBookingAmounts,
  calculateRefundAmountPaise,
  CancelBookingRequest,
  ConfirmSandboxPaymentRequest,
  CreateBookingRequest,
  CreateBookingReviewRequest,
  ModerateBookingReviewRequest,
  PaymentProvider,
  PaymentWebhookPayload,
  QrPassActionRequest,
  UpdateCustomerProfileRequest,
  todayInIndia,
} from '@ttps/shared';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { isSandboxPaymentsEnabled, loadApiEnv } from '../config/env';
import { SmsService, maskPhoneNumber } from '../notifications/sms.adapter';
import { paginateDateIdKeyset } from '../common/cursor-pagination';
import { PrismaService } from '../prisma/prisma.service';
import { BookingExpiryService } from './booking-expiry.service';
import { releaseGroupSlotsTx } from './group-slot-release.helper';
import { GatewayRefundResult, PaymentGatewayRegistry } from './payment-gateway';

@Injectable()
export class BookingsService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(PaymentGatewayRegistry) private readonly gatewayRegistry: PaymentGatewayRegistry,
    @Inject(BookingExpiryService) private readonly expiryService: BookingExpiryService,
    @Inject(SmsService) private readonly smsService: SmsService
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

  private getQrSigningSecret(): string {
    const env = loadApiEnv();
    return (
      env.QR_PASS_SIGNING_SECRET ??
      env.JWT_ACCESS_SECRET ??
      'ttps_dev_qr_signing_secret_change_in_prod'
    );
  }

  private hashPhoneOtp(otp: string, userId: string, phone: string): string {
    const secret = process.env['JWT_ACCESS_SECRET'] ?? 'ttps_otp_dev_hmac';
    return crypto
      .createHmac('sha256', secret)
      .update(`${otp}:${userId}:${phone}`)
      .digest('hex');
  }

  computeQrSignature(passCode: string): string {
    return crypto.createHmac('sha256', this.getQrSigningSecret()).update(passCode).digest('hex');
  }

  private verifyQrSignature(passCode: string, signature: string): boolean {
    const expected = this.computeQrSignature(passCode);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  private assertOpsMfaIfPrivileged(actor: AuthenticatedUser): void {
    const isOps = actor.roles.includes('STAFF') || actor.roles.includes('ADMIN');
    if (isOps && !actor.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Staff and Admin accounts must verify MFA before scanning QR passes',
      });
    }
  }

  private checkIdempotentReplay(
    existing: {
      customerUserId: string;
      farmId: string;
      experienceId: string;
      slotId: string;
      guestCount: number;
      payments: Array<unknown>;
    },
    customerUserId: string,
    dto: CreateBookingRequest
  ) {
    if (existing.customerUserId !== customerUserId) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_CONFLICT',
        message: 'Idempotency key belongs to a different account',
      });
    }
    if (
      existing.farmId !== dto.farmId ||
      existing.experienceId !== dto.experienceId ||
      existing.slotId !== dto.slotId ||
      existing.guestCount !== dto.guestCount
    ) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_REUSED',
        message: 'Idempotency key was already used with a different booking payload',
      });
    }
    return {
      idempotentReplay: true,
      booking: existing,
      payment: existing.payments[0] ?? null,
    };
  }

  async createBooking(customerUserId: string, dto: CreateBookingRequest, meta: RequestMeta) {
    const prisma = this.requireDb();

    // Idempotent replay check before touching locks or gateway
    const existing = await prisma.booking.findUnique({
      where: { idempotencyKey: dto.idempotencyKey },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
        farm: { select: { id: true, name: true, nameTa: true, slug: true } },
        experience: { select: { id: true, titleEn: true, titleTa: true } },
        slot: true,
        qrPass: true,
      },
    });
    if (existing) {
      return this.checkIdempotentReplay(existing, customerUserId, dto);
    }

    const requestedSlotIds = Array.from(
      new Set(dto.slotIds && dto.slotIds.length > 0 ? dto.slotIds : [dto.slotId])
    );

    const [farm, experience, requestedSlots, config, customer] = await Promise.all([
      prisma.farm.findUnique({
        where: { id: dto.farmId },
        include: { district: { select: { id: true, state: true } } },
      }),
      prisma.experience.findUnique({ where: { id: dto.experienceId } }),
      prisma.availabilitySlot.findMany({
        where: { id: { in: requestedSlotIds } },
        orderBy: [{ slotDate: 'asc' }, { startTime: 'asc' }],
      }),
      prisma.platformCommercialConfig.findUnique({ where: { id: 'default' } }),
      prisma.user.findUnique({ where: { id: customerUserId }, select: { emailVerifiedAt: true, phoneVerifiedAt: true } }),
    ]);

    if (dto.provider === 'OFFLINE') {
      if (!config?.payOnArrivalEnabled) {
        throw new ForbiddenException({ code: 'PAY_ON_ARRIVAL_DISABLED', message: 'Pay on Arrival is currently unavailable' });
      }
      if (!customer?.emailVerifiedAt || (config.smsOtpEnabled && !customer.phoneVerifiedAt)) {
        throw new ForbiddenException({ code: 'VERIFICATION_REQUIRED', message: 'Verify your email and required phone number before reserving' });
      }
    }

    if (!farm || farm.status !== 'PUBLISHED' || farm.district.state !== 'LIVE') {
      throw new BadRequestException({
        code: 'FARM_NOT_BOOKABLE',
        message: 'Bookings are allowed only for published farms in LIVE districts',
      });
    }
    if (!experience || experience.farmId !== farm.id || !experience.isActive) {
      throw new BadRequestException({
        code: 'EXPERIENCE_NOT_BOOKABLE',
        message: 'Selected experience is unavailable on this farm',
      });
    }
    if (
      requestedSlots.length !== requestedSlotIds.length ||
      requestedSlots.some((s) => s.farmId !== farm.id || s.experienceId !== experience.id)
    ) {
      throw new BadRequestException({
        code: 'SLOT_NOT_BOOKABLE',
        message: 'One or more selected slots do not belong to this farm and experience',
      });
    }

    const orderedSlots = [...requestedSlots].sort(
      (a, b) => a.slotDate.getTime() - b.slotDate.getTime()
    );
    const slotDateIsos = orderedSlots.map((s) => s.slotDate.toISOString().slice(0, 10));
    const uniqueDateIsos = Array.from(new Set(slotDateIsos));
    if (uniqueDateIsos.length !== orderedSlots.length) {
      throw new BadRequestException({
        code: 'DUPLICATE_SLOT_DATE',
        message: 'Please select only one slot per visit date',
      });
    }

    // Verify all dates are today/future and form a consecutive range
    const todayIso = todayInIndia();
    if (slotDateIsos.some((d) => d < todayIso)) {
      throw new BadRequestException({
        code: 'SLOT_DATE_PASSED',
        message: 'Bookings cannot be made for past visit dates',
      });
    }
    for (let i = 1; i < orderedSlots.length; i += 1) {
      const prevMs = orderedSlots[i - 1]!.slotDate.getTime();
      const currMs = orderedSlots[i]!.slotDate.getTime();
      const diffDays = Math.round((currMs - prevMs) / 86_400_000);
      if (diffDays !== 1) {
        throw new BadRequestException({
          code: 'NON_CONSECUTIVE_DATES',
          message: 'Multi-date bookings must cover consecutive calendar days with open slots',
        });
      }
    }

    const slot = orderedSlots[0]!;
    const endSlot = orderedSlots[orderedSlots.length - 1]!;
    const slotDateIso = slotDateIsos[0]!;
    const daysCount = orderedSlots.length;
    const minSlotTotalCapacity = Math.min(...orderedSlots.map((s) => s.totalCapacity));
    const effectiveMaxGuests =
      experience.maxGuests && experience.maxGuests > 0
        ? Math.min(experience.maxGuests, minSlotTotalCapacity)
        : minSlotTotalCapacity;

    if (dto.guestCount < experience.minGuests || dto.guestCount > effectiveMaxGuests) {
      throw new BadRequestException({
        code: 'GUEST_COUNT_OUT_OF_RANGE',
        message: `Guest count must be between ${experience.minGuests} and ${effectiveMaxGuests}`,
      });
    }

    // Commit expired holds in their own independent transactions before locking
    for (const s of orderedSlots) {
      await this.expiryService.runExpiry({ farmId: dto.farmId, slotDate: s.slotDate }, prisma);
    }
    await this.expiryService.runExpiry({ customerUserId }, prisma);

    const override = await prisma.partnerCommercialOverride.findUnique({
      where: { partnerUserId: farm.farmerUserId },
    });

    const commissionBps = override?.commissionBps ?? config?.defaultCommissionBps ?? 0;
    const payoutTaxBps = config?.defaultPayoutTaxBps ?? 0;
    const platformFeePaise = override?.platformFeePaise ?? config?.defaultPlatformFeePaise ?? 0;
    const fullRefundNoticeHours = config?.fullRefundNoticeHours ?? 24;
    const partialRefundNoticeHours = config?.partialRefundNoticeHours ?? 6;
    const partialRefundBps = config?.partialRefundBps ?? 5000;

    const amounts = calculateBookingAmounts({
      unitPricePaise: experience.pricePerPersonPaise,
      guestCount: dto.guestCount,
      daysCount,
      commissionBps,
      platformFeePaise,
      taxBps: payoutTaxBps,
    });

    const bookingCode = `TTPS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const order = await this.gatewayRegistry.createOrder(dto.provider, {
      bookingCode,
      amountPaise: amounts.totalPayablePaise,
      currency: 'INR',
    });

    try {
      return await prisma.$transaction(async (tx) => {
        // Strict lock order to avoid deadlocks: customer first, then farm-dates in ascending order
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cust:${customerUserId}`}))`;
        for (const dIso of slotDateIsos) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farmdate:${dto.farmId}:${dIso}`}))`;
        }

        // Repeat idempotency lookup under locks
        const lockedReplay = await tx.booking.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
          include: {
            payments: { orderBy: { createdAt: 'desc' }, take: 1 },
            farm: { select: { id: true, name: true, nameTa: true, slug: true } },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
            bookingSlots: { orderBy: { slotDate: 'asc' }, select: { slotId: true, slotDate: true } },
            qrPass: true,
          },
        });
        if (lockedReplay) {
          return this.checkIdempotentReplay(lockedReplay, customerUserId, dto);
        }

        // Sweep any holds that expired while creating the order
        const slotDates = orderedSlots.map((s) => s.slotDate);
        for (const sDate of slotDates) {
          await this.expiryService.expireStalePendingBookingsInTx(tx, {
            farmId: dto.farmId,
            slotDate: sDate,
          });
          await this.expiryService.expireNoShowArrivalReservationsInTx(tx, {
            farmId: dto.farmId,
            slotDate: sDate,
          });
        }
        await this.expiryService.expireStalePendingBookingsInTx(tx, { customerUserId });
        await this.expiryService.expireNoShowArrivalReservationsInTx(tx, { customerUserId });

        const now = new Date();

        // Check whole-farm date exclusivity across ALL experiences & slots on EVERY date in the range
        const activeOnFarmDate = await tx.booking.findFirst({
          where: {
            farmId: dto.farmId,
            AND: [
              {
                OR: [
                  { slotDate: { in: slotDates } },
                  { bookingSlots: { some: { slotDate: { in: slotDates } } } },
                ],
              },
              {
                OR: [
                  { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
                  { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
                ],
              },
            ],
          },
          select: {
            id: true,
            bookingCode: true,
            customerUserId: true,
            status: true,
            expiresAt: true,
            totalPayablePaise: true,
          },
        });

        if (activeOnFarmDate) {
          if (
            activeOnFarmDate.customerUserId === customerUserId &&
            (activeOnFarmDate.status === 'PENDING_PAYMENT' || activeOnFarmDate.status === 'ARRIVAL_RESERVED')
          ) {
            throw new ConflictException({
              code: 'DUPLICATE_PENDING_BOOKING',
              message: `You already have an unpaid reservation (${activeOnFarmDate.bookingCode}) for this farm overlapping your selected dates. Cancel it first.`,
              details: {
                existingBooking: {
                  id: activeOnFarmDate.id,
                  bookingCode: activeOnFarmDate.bookingCode,
                  status: activeOnFarmDate.status,
                  expiresAt: activeOnFarmDate.expiresAt,
                  totalPayablePaise: activeOnFarmDate.totalPayablePaise,
                },
              },
            });
          }
          if (activeOnFarmDate.customerUserId === customerUserId) {
            throw new ConflictException({
              code: 'CUSTOMER_ALREADY_BOOKED_DATE',
              message: `You already have a booking (${activeOnFarmDate.bookingCode}) for this farm overlapping your selected dates.`,
            });
          }
          throw new ConflictException({
            code: 'FARM_DATE_ALREADY_BOOKED',
            message: `This farm is already booked on one or more of your selected dates. Please choose another date range.`,
          });
        }

        // Whole-farm date exclusivity across multi-day GROUP_QUOTED reservations (Day 1..N)
        const activeGroupSlotOnDate = await tx.groupProgramSlot.findFirst({
          where: {
            farmId: dto.farmId,
            slotDate: { in: slotDates },
            reservedSeats: { gt: 0 },
            groupProgramRequest: {
              checkoutBookings: {
                some: {
                  OR: [
                    { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
                    { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
                  ],
                },
              },
            },
          },
          select: { id: true },
        });
        if (activeGroupSlotOnDate) {
          throw new ConflictException({
            code: 'FARM_DATE_ALREADY_BOOKED',
            message: `This farm is already booked for a group program overlapping your selected dates. Please select another range.`,
          });
        }

        // Enforce active unpaid hold cap per customer (MAX_ACTIVE_HOLDS = 3)
        const activeHoldsCount = await tx.booking.count({
          where: {
            customerUserId,
            status: 'PENDING_PAYMENT',
            expiresAt: { gt: now },
          },
        });
        if (activeHoldsCount >= MAX_ACTIVE_HOLDS) {
          throw new ConflictException({
            code: 'HOLD_LIMIT_REACHED',
            message: `You already have ${MAX_ACTIVE_HOLDS} pending unpaid reservations. Complete payment or cancel one before holding another farm date.`,
            details: { maxActiveHolds: MAX_ACTIVE_HOLDS },
          });
        }

        if (dto.provider === 'OFFLINE') {
          const arrivalReservations = await tx.booking.count({ where: { customerUserId, status: 'ARRIVAL_RESERVED' } });
          const cap = config?.payOnArrivalMaxActivePerCustomer ?? 2;
          if (arrivalReservations >= cap) {
            throw new ConflictException({ code: 'PAY_ON_ARRIVAL_LIMIT_REACHED', message: `You may have at most ${cap} active Pay on Arrival reservations.` });
          }
        }

        // Enforce re-hold cooldown (30m) on any overlapping farm date after an expired hold
        const cooldownCutoff = new Date(now.getTime() - REHOLD_COOLDOWN_MINUTES * 60_000);
        const recentExpired = await tx.booking.findFirst({
          where: {
            customerUserId,
            farmId: dto.farmId,
            OR: [
              { slotDate: { in: slotDates } },
              { bookingSlots: { some: { slotDate: { in: slotDates } } } },
            ],
            status: 'EXPIRED',
            updatedAt: { gt: cooldownCutoff },
          },
          orderBy: { updatedAt: 'desc' },
          select: { updatedAt: true },
        });
        if (recentExpired) {
          const retryAfterAt = new Date(
            recentExpired.updatedAt.getTime() + REHOLD_COOLDOWN_MINUTES * 60_000
          );
          const waitMinutes = Math.max(1, Math.ceil((retryAfterAt.getTime() - now.getTime()) / 60_000));
          throw new ConflictException({
            code: 'REHOLD_COOLDOWN',
            message: `Your previous unpaid hold for ${slotDateIso} expired recently. Please wait ${waitMinutes} minute(s) before re-holding this date.`,
            details: {
              retryAfterAt: retryAfterAt.toISOString(),
              cooldownMinutes: REHOLD_COOLDOWN_MINUTES,
            },
          });
        }

        // Atomic conditional seat reservation across EVERY selected slot
        for (const s of orderedSlots) {
          const updatedRows = await tx.$queryRaw<Array<{ id: string }>>`
            UPDATE "availability_slots"
            SET
              "booked_seats" = "booked_seats" + ${dto.guestCount},
              "status" = CASE
                WHEN "booked_seats" + ${dto.guestCount} >= "total_capacity" THEN 'FULL'::"SlotStatus"
                ELSE "status"
              END,
              "updated_at" = NOW()
            WHERE "id" = ${s.id}::uuid
              AND "farm_id" = ${dto.farmId}::uuid
              AND "experience_id" = ${dto.experienceId}::uuid
              AND "slot_date" = ${s.slotDate}::date
              AND "status" = 'OPEN'::"SlotStatus"
              AND "booked_seats" + ${dto.guestCount} <= "total_capacity"
            RETURNING "id"
          `;

          if (updatedRows.length === 0) {
            throw new ConflictException({
              code: 'SLOT_CAPACITY_EXHAUSTED',
              message: `Selected slot on ${s.slotDate.toISOString().slice(0, 10)} does not have enough available seats or is not open`,
            });
          }
        }

        const expiresAt = dto.provider === 'OFFLINE' ? null : new Date(now.getTime() + BOOKING_HOLD_MINUTES * 60_000);

        const booking = await tx.booking.create({
          data: {
            bookingCode,
            idempotencyKey: dto.idempotencyKey,
            customerUserId,
            farmId: dto.farmId,
            experienceId: dto.experienceId,
            slotId: slot.id,
            slotDate: slot.slotDate,
            endSlotDate: endSlot.slotDate,
            daysCount,
            guestCount: dto.guestCount,
            unitPricePaise: experience.pricePerPersonPaise,
            subtotalPaise: amounts.subtotalPaise,
            platformFeePaise,
            commissionBpsSnapshot: commissionBps,
            platformCommissionPaise: amounts.platformCommissionPaise,
            payoutTaxBps,
            payoutTaxPaise: amounts.taxPaise,
            farmerNetPaise: amounts.farmerNetPaise,
            totalPayablePaise: amounts.totalPayablePaise,
            fullRefundNoticeHours,
            partialRefundNoticeHours,
            partialRefundBps,
            status: dto.provider === 'OFFLINE' ? 'ARRIVAL_RESERVED' : 'PENDING_PAYMENT',
            expiresAt,
            guestNotes: dto.guestNotes ?? null,
            bookingSlots: {
              create: orderedSlots.map((s) => ({
                slotId: s.id,
                farmId: dto.farmId,
                slotDate: s.slotDate,
              })),
            },
          },
          include: {
            farm: { select: { id: true, name: true, nameTa: true, slug: true } },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
            bookingSlots: { orderBy: { slotDate: 'asc' }, select: { slotId: true, slotDate: true } },
          },
        });

        const payment = await tx.payment.create({
          data: {
            bookingId: booking.id,
            provider: dto.provider,
            idempotencyKey: `${dto.idempotencyKey}:pay`,
            providerOrderId: order.providerOrderId,
            amountPaise: amounts.totalPayablePaise,
            currency: 'INR',
            status: 'CREATED',
            rawPayload: order.checkoutPayload as Prisma.InputJsonValue,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: customerUserId,
            actorRole: 'CUSTOMER',
            action: 'BOOKING_CREATED',
            targetType: 'Booking',
            targetId: booking.id,
            newState: {
              bookingCode: booking.bookingCode,
              slotId: dto.slotId,
              slotDate: slotDateIso,
              guestCount: dto.guestCount,
              totalPayablePaise: amounts.totalPayablePaise,
              expiresAt: expiresAt?.toISOString() ?? null,
            },
            ipAddress: meta.ipAddress ?? null,
          },
        });

        if (dto.provider === 'OFFLINE') {
          const passCode = `QR-${booking.bookingCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
          await tx.qrVisitPass.create({ data: { bookingId: booking.id, passCode, signature: this.computeQrSignature(passCode), status: 'ISSUED' } });
        }

        return {
          idempotentReplay: false,
          booking: dto.provider === 'OFFLINE' ? await tx.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { qrPass: true } }) : booking,
          payment,
          checkout: dto.provider === 'OFFLINE' ? { ...order.checkoutPayload, message: 'Reservation confirmed. Payment is due at the farm.' } : order.checkoutPayload,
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
              qrPass: true,
            },
          });
          if (replay) {
            return this.checkIdempotentReplay(replay, customerUserId, dto);
          }
        }
        throw new ConflictException({
          code: 'FARM_DATE_ALREADY_BOOKED',
          message: `This farm is already booked on ${slotDateIso}. Please select another date.`,
        });
      }
      throw error;
    }
  }

  private async settleCapturedPaymentInTx(
    tx: Prisma.TransactionClient,
    paymentId: string,
    providerPaymentId: string,
    rawPayload?: Record<string, unknown>,
    webhookEventId?: string
  ) {
    const initialPayment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      select: { bookingId: true },
    });
    // Serialize against concurrent cancelBooking / expiry sweeps on the same booking row.
    await tx.$executeRaw`SELECT "id" FROM "bookings" WHERE "id" = ${initialPayment.bookingId}::uuid FOR UPDATE`;

    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: {
        booking: {
          include: {
            farm: { select: { farmerUserId: true } },
            qrPass: true,
          },
        },
      },
    });

    if (payment.status === 'CAPTURED' || payment.status === 'REFUNDED') {
      return {
        alreadySettled: true,
        payment,
        booking: payment.booking,
        qrPass: payment.booking.qrPass,
      };
    }

    const isLateCaptureEligible =
      payment.booking.status === 'EXPIRED' ||
      payment.booking.status === 'CANCELLED' ||
      payment.booking.status === 'FAILED';

    const now = new Date();
    const claimedPayment = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "payments"
      SET
        "status" = 'CAPTURED'::"PaymentStatus",
        "provider_payment_id" = ${providerPaymentId},
        "verified_at" = ${now},
        "last_webhook_event_id" = COALESCE(${webhookEventId ?? null}, "last_webhook_event_id"),
        "raw_payload" = COALESCE(${rawPayload ? (JSON.stringify(rawPayload) as unknown as Prisma.InputJsonValue) : null}::jsonb, "raw_payload"),
        "updated_at" = ${now}
      WHERE "id" = ${payment.id}::uuid
        AND (
          "status" IN ('CREATED'::"PaymentStatus", 'AUTHORIZED'::"PaymentStatus")
          OR (
            ${isLateCaptureEligible}::boolean = true
            AND "status" = 'FAILED'::"PaymentStatus"
            AND "provider_payment_id" IS NULL
          )
        )
      RETURNING "id"
    `;

    if (claimedPayment.length === 0) {
      const latestPayment = await tx.payment.findUniqueOrThrow({
        where: { id: payment.id },
        include: { booking: { include: { qrPass: true } } },
      });
      return {
        alreadySettled: true,
        payment: latestPayment,
        booking: latestPayment.booking,
        qrPass: latestPayment.booking.qrPass,
      };
    }

    const updatedPayment = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });

    if (
      payment.booking.status === 'EXPIRED' ||
      payment.booking.status === 'CANCELLED' ||
      payment.booking.status === 'FAILED'
    ) {
      await tx.refund.create({
        data: {
          bookingId: payment.bookingId,
          paymentId: payment.id,
          amountPaise: payment.amountPaise,
          status: 'REQUESTED',
          reason: `Automatic refund queued: payment captured after booking became ${payment.booking.status}`,
          requestedById: payment.booking.customerUserId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorRole: 'SYSTEM',
          action: 'BOOKING_LATE_CAPTURE_REFUND_QUEUED',
          targetType: 'Booking',
          targetId: payment.bookingId,
          newState: { paymentId: payment.id, providerPaymentId, bookingStatus: payment.booking.status },
        },
      });
      return {
        alreadySettled: false,
        lateCaptureRefunded: true,
        payment: updatedPayment,
        booking: payment.booking,
        qrPass: null,
      };
    }

    const settlement = await this.finalizeConfirmedBookingArtifactsInTx(
      tx,
      payment.bookingId,
      payment.id,
      providerPaymentId
    );

    return {
      alreadySettled: false,
      payment: updatedPayment,
      booking: settlement.booking,
      qrPass: settlement.qrPass,
    };
  }

  async finalizeConfirmedBookingArtifactsInTx(
    tx: Prisma.TransactionClient,
    bookingId: string,
    paymentId: string,
    providerPaymentId: string,
    actor?: AuthenticatedUser
  ) {
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: {
        farm: { select: { farmerUserId: true, name: true } },
        qrPass: true,
      },
    });
    const now = new Date();
    const claimed = await tx.booking.updateMany({
      where: {
        id: bookingId,
        status: { in: ['PENDING_PAYMENT', 'ARRIVAL_RESERVED'] },
      },
      data: {
        status: 'CONFIRMED',
        confirmedAt: booking.confirmedAt ?? now,
      },
    });
    if (claimed.count === 0 && booking.status !== 'CONFIRMED') {
      throw new ConflictException({
        code: 'BOOKING_NOT_CONFIRMABLE',
        message: `Booking is in ${booking.status} state and cannot be confirmed`,
      });
    }
    const updatedBooking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });

    const passCode =
      booking.qrPass?.passCode ??
      `QR-${booking.bookingCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const signature = this.computeQrSignature(passCode);

    const qrPass =
      booking.qrPass ??
      (await tx.qrVisitPass.create({
        data: {
          bookingId,
          passCode,
          signature,
          status: 'ISSUED',
        },
      }));

    // Online payments stay in Pending Visit Hold until gate check-in & checkout completes (D-051).

    const notifRows = [
      {
        userId: booking.customerUserId,
        eventType: 'BOOKING_CONFIRMED',
        title: `Booking confirmed — ${booking.farm.name}`,
        body: `Your reservation ${booking.bookingCode} is confirmed. Your QR visit pass is ready.`,
        targetType: 'Booking',
        targetId: bookingId,
        actionUrl: `/en/bookings`,
      },
      {
        userId: booking.farm.farmerUserId,
        eventType: 'NEW_BOOKING_RECEIVED',
        title: `New confirmed booking — ${booking.farm.name}`,
        body: `Booking ${booking.bookingCode} is confirmed and scheduled for your farm.`,
        targetType: 'Booking',
        targetId: bookingId,
        actionUrl: `/farmer/bookings`,
      },
    ];
    await tx.notification.createMany({ data: notifRows });

    if (booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId) {
      await tx.groupProgramRequest.updateMany({
        where: {
          id: booking.groupProgramRequestId,
          status: 'ACCEPTED',
          convertedBookingId: null,
        },
        data: {
          status: 'CONVERTED',
          convertedBookingId: bookingId,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor?.userId ?? null,
        actorRole: actor ? actor.roles.join(',') : 'SYSTEM',
        action: 'BOOKING_PAYMENT_CAPTURED',
        targetType: 'Booking',
        targetId: bookingId,
        newState: {
          paymentId,
          providerPaymentId,
          passCode: qrPass.passCode,
        },
      },
    });

    return { booking: updatedBooking, qrPass };
  }

  private async releaseFailedPaymentInTx(
    tx: Prisma.TransactionClient,
    paymentId: string,
    rawPayload?: Record<string, unknown>
  ) {
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { booking: true },
    });

    if (payment.status === 'FAILED' || payment.booking.status !== 'PENDING_PAYMENT') {
      return { alreadyFailed: true, payment, booking: payment.booking };
    }

    const now = new Date();
    const claimedBooking = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "bookings"
      SET "status" = 'FAILED'::"BookingStatus", "updated_at" = ${now}
      WHERE "id" = ${payment.bookingId}::uuid
        AND "status" = 'PENDING_PAYMENT'::"BookingStatus"
      RETURNING "id"
    `;

    if (claimedBooking.length === 0) {
      const latest = await tx.booking.findUniqueOrThrow({ where: { id: payment.bookingId } });
      return { alreadyFailed: true, payment, booking: latest };
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'FAILED',
        rawPayload: (rawPayload as Prisma.InputJsonValue | undefined) ?? undefined,
      },
    });
    const updatedBooking = await tx.booking.findUniqueOrThrow({ where: { id: payment.bookingId } });

    // Release reserved seats cleanly (executed at most once because booking claim is conditional)
    if (payment.booking.bookingType === 'GROUP_QUOTED' && payment.booking.groupProgramRequestId) {
      await releaseGroupSlotsTx(tx, payment.booking.groupProgramRequestId);
    } else {
      await tx.$executeRaw`
        UPDATE "availability_slots"
        SET
          "booked_seats" = GREATEST(0, "booked_seats" - ${payment.booking.guestCount}),
          "status" = CASE WHEN "status" = 'FULL'::"SlotStatus" THEN 'OPEN'::"SlotStatus" ELSE "status" END,
          "updated_at" = NOW()
        WHERE "id" = ${payment.booking.slotId}::uuid
      `;
    }

    await tx.auditLog.create({
      data: {
        actorRole: 'SYSTEM',
        action: 'BOOKING_PAYMENT_FAILED',
        targetType: 'Booking',
        targetId: payment.bookingId,
        newState: { paymentId: payment.id },
      },
    });

    return { alreadyFailed: false, payment: updatedPayment, booking: updatedBooking };
  }

  async confirmSandboxPayment(
    customerUserId: string,
    bookingId: string,
    dto: ConfirmSandboxPaymentRequest
  ) {
    if (!isSandboxPaymentsEnabled()) {
      throw new ForbiddenException({
        code: 'SANDBOX_PAYMENTS_DISABLED',
        message: 'Sandbox payment endpoint is disabled in this environment',
      });
    }

    const prisma = this.requireDb();
    // Commit expiration first so any error later cannot roll back an expired hold
    await this.expiryService.runExpiry({ bookingId }, prisma);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
        qrPass: true,
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.customerUserId !== customerUserId) {
      throw new ForbiddenException({
        code: 'BOOKING_OWNERSHIP_FORBIDDEN',
        message: 'You cannot modify this booking',
      });
    }

    const payment = booking.payments[0];
    if (!payment || payment.provider !== 'SANDBOX') {
      throw new BadRequestException({
        code: 'SANDBOX_PAYMENT_REQUIRED',
        message: 'Sandbox confirmation is allowed only for SANDBOX payment orders',
      });
    }

    if (booking.status === 'CONFIRMED' && payment.status === 'CAPTURED') {
      return {
        alreadySettled: true,
        payment,
        booking,
        qrPass: booking.qrPass,
      };
    }
    if (
      booking.status === 'EXPIRED' ||
      (booking.status === 'PENDING_PAYMENT' &&
        booking.expiresAt &&
        booking.expiresAt.getTime() <= Date.now())
    ) {
      throw new ConflictException({
        code: 'BOOKING_HOLD_EXPIRED',
        message: 'This 15-minute reservation hold has expired. Please create a new booking.',
      });
    }
    if (booking.status !== 'PENDING_PAYMENT') {
      throw new ConflictException({
        code: 'BOOKING_NOT_PAYABLE',
        message: `Booking in status ${booking.status} cannot be paid`,
      });
    }

    return prisma.$transaction(async (tx) => {
      await this.expiryService.expireStalePendingBookingsInTx(tx, { bookingId });

      if (dto.outcome === 'FAILED') {
        return this.releaseFailedPaymentInTx(tx, payment.id, { sandboxOutcome: 'FAILED' });
      }

      const txNow = new Date();
      // Atomic conditional claim verifying status and expiry window
      const claimed = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE "bookings"
        SET
          "status" = 'CONFIRMED'::"BookingStatus",
          "confirmed_at" = COALESCE("confirmed_at", ${txNow}),
          "updated_at" = ${txNow}
        WHERE "id" = ${bookingId}::uuid
          AND "customer_user_id" = ${customerUserId}::uuid
          AND "status" = 'PENDING_PAYMENT'::"BookingStatus"
          AND ("expires_at" IS NULL OR "expires_at" > ${txNow})
        RETURNING "id"
      `;

      if (claimed.length === 0) {
        const latest = await tx.booking.findUnique({
          where: { id: bookingId },
          include: {
            payments: { orderBy: { createdAt: 'desc' }, take: 1 },
            qrPass: true,
          },
        });
        if (latest?.status === 'CONFIRMED' && latest.payments[0]?.status === 'CAPTURED') {
          return {
            alreadySettled: true,
            payment: latest.payments[0],
            booking: latest,
            qrPass: latest.qrPass,
          };
        }
        if (latest?.status === 'EXPIRED') {
          throw new ConflictException({
            code: 'BOOKING_HOLD_EXPIRED',
            message: 'This 15-minute reservation hold has expired. Please create a new booking.',
          });
        }
        throw new ConflictException({
          code: 'BOOKING_NOT_PAYABLE',
          message: `Booking in status ${latest?.status ?? 'UNKNOWN'} cannot be paid`,
        });
      }

      const providerPaymentId = `pay_sbx_${crypto.randomBytes(6).toString('hex')}`;
      return this.settleCapturedPaymentInTx(tx, payment.id, providerPaymentId, {
        sandboxOutcome: 'CAPTURED',
      });
    });
  }

  async getRazorpayCheckoutSession(customerUserId: string, bookingId: string) {
    const prisma = this.requireDb();
    await this.expiryService.runExpiry({ bookingId }, prisma);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.customerUserId !== customerUserId) {
      throw new ForbiddenException({
        code: 'BOOKING_OWNERSHIP_FORBIDDEN',
        message: 'You cannot pay for another user booking',
      });
    }
    if (
      booking.status === 'EXPIRED' ||
      (booking.status === 'PENDING_PAYMENT' &&
        booking.expiresAt &&
        booking.expiresAt.getTime() <= Date.now())
    ) {
      throw new ConflictException({
        code: 'BOOKING_HOLD_EXPIRED',
        message: 'This 15-minute reservation hold has expired. Please create a new booking.',
      });
    }
    if (booking.status !== 'PENDING_PAYMENT') {
      throw new ConflictException({
        code: 'BOOKING_NOT_PAYABLE',
        message: `Booking in status ${booking.status} cannot start checkout`,
      });
    }

    const payment = booking.payments[0];
    if (!payment || payment.provider !== 'RAZORPAY') {
      throw new BadRequestException({
        code: 'RAZORPAY_PAYMENT_REQUIRED',
        message: 'Razorpay checkout session is available only for RAZORPAY bookings',
      });
    }

    const keyId = process.env['RAZORPAY_KEY_ID'];
    if (!keyId) {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'RAZORPAY_KEY_ID is not configured',
      });
    }

    return {
      mode: 'RAZORPAY',
      keyId,
      orderId: payment.providerOrderId,
      amountPaise: payment.amountPaise,
      currency: payment.currency,
      bookingCode: booking.bookingCode,
      expiresAt: booking.expiresAt,
    };
  }

  async verifyRazorpayPayment(
    customerUserId: string,
    bookingId: string,
    dto: VerifyRazorpayPaymentRequest
  ) {
    const prisma = this.requireDb();
    await this.expiryService.runExpiry({ bookingId }, prisma);

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
        qrPass: true,
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.customerUserId !== customerUserId) {
      throw new ForbiddenException({
        code: 'BOOKING_OWNERSHIP_FORBIDDEN',
        message: 'You cannot verify payment for another user booking',
      });
    }

    const payment = booking.payments[0];
    if (!payment || payment.provider !== 'RAZORPAY') {
      throw new BadRequestException({
        code: 'RAZORPAY_PAYMENT_REQUIRED',
        message: 'Razorpay verification is allowed only for RAZORPAY payment orders',
      });
    }
    if (payment.providerOrderId !== dto.razorpayOrderId) {
      throw new BadRequestException({
        code: 'RAZORPAY_ORDER_MISMATCH',
        message: 'Razorpay order ID does not match the expected booking order',
      });
    }
    if (booking.status === 'CONFIRMED' && payment.status === 'CAPTURED') {
      return {
        alreadySettled: true,
        payment,
        booking,
        qrPass: booking.qrPass,
      };
    }

    if (
      !this.gatewayRegistry.verifyRazorpayCheckoutSignature({
        razorpayOrderId: dto.razorpayOrderId,
        razorpayPaymentId: dto.razorpayPaymentId,
        razorpaySignature: dto.razorpaySignature,
      })
    ) {
      throw new ForbiddenException({
        code: 'INVALID_PAYMENT_SIGNATURE',
        message: 'Razorpay payment signature verification failed',
      });
    }

    // Confirm authoritative provider details outside DB transaction
    const fetched = await this.gatewayRegistry.fetchRazorpayPayment(dto.razorpayPaymentId);
    if (
      fetched.order_id !== payment.providerOrderId ||
      fetched.amount !== booking.totalPayablePaise ||
      fetched.currency !== payment.currency ||
      (fetched.status !== 'captured' && fetched.status !== 'authorized')
    ) {
      throw new ConflictException({
        code: 'RAZORPAY_PAYMENT_MISMATCH',
        message: 'Provider payment details did not match booking order amount, currency, or status',
      });
    }

    return prisma.$transaction(async (tx) => {
      await this.expiryService.expireStalePendingBookingsInTx(tx, { bookingId });

      const txNow = new Date();
      const claimed = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE "bookings"
        SET
          "status" = 'CONFIRMED'::"BookingStatus",
          "confirmed_at" = COALESCE("confirmed_at", ${txNow}),
          "updated_at" = ${txNow}
        WHERE "id" = ${bookingId}::uuid
          AND "customer_user_id" = ${customerUserId}::uuid
          AND "status" = 'PENDING_PAYMENT'::"BookingStatus"
          AND ("expires_at" IS NULL OR "expires_at" > ${txNow})
        RETURNING "id"
      `;

      if (claimed.length === 0) {
        const latest = await tx.booking.findUnique({
          where: { id: bookingId },
          include: {
            payments: { orderBy: { createdAt: 'desc' }, take: 1 },
            qrPass: true,
          },
        });
        if (latest?.status === 'CONFIRMED' && latest.payments[0]?.status === 'CAPTURED') {
          return {
            alreadySettled: true,
            payment: latest.payments[0],
            booking: latest,
            qrPass: latest.qrPass,
          };
        }
        if (latest?.status === 'EXPIRED') {
          throw new ConflictException({
            code: 'BOOKING_HOLD_EXPIRED',
            message: 'This 15-minute reservation hold has expired. Any late capture will be refunded.',
          });
        }
        throw new ConflictException({
          code: 'BOOKING_NOT_PAYABLE',
          message: `Booking in status ${latest?.status ?? 'UNKNOWN'} cannot be confirmed`,
        });
      }

      return this.settleCapturedPaymentInTx(tx, payment.id, dto.razorpayPaymentId, {
        razorpayOrderId: dto.razorpayOrderId,
        razorpayPaymentId: dto.razorpayPaymentId,
        providerStatus: fetched.status,
      });
    });
  }

  async applyRefundGatewayOutcome(
    refundId: string,
    opts: {
      gatewayResult: GatewayRefundResult;
      actor?: AuthenticatedUser;
      manualRefundReference?: string;
      reason?: string;
      ipAddress?: string;
    }
  ) {
    const prisma = this.requireDb();
    return prisma.$transaction(async (tx) =>
      this.applyRefundGatewayOutcomeInTx(tx, refundId, opts)
    );
  }

  async applyRefundGatewayOutcomeInTx(
    tx: Prisma.TransactionClient,
    refundId: string,
    opts: {
      gatewayResult: GatewayRefundResult;
      actor?: AuthenticatedUser;
      manualRefundReference?: string;
      reason?: string;
      ipAddress?: string;
    }
  ) {
    const refund = await tx.refund.findUniqueOrThrow({
      where: { id: refundId },
      include: {
        booking: { include: { farm: { select: { farmerUserId: true } } } },
        payment: true,
      },
    });

    if (refund.paymentId) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payment-refund:${refund.paymentId}`}))`;
    }

    if (refund.status === 'PROCESSED') {
      return refund;
    }

    const now = new Date();
    const { gatewayResult } = opts;

    if (gatewayResult.status === 'pending') {
      const updatedPending = await tx.refund.update({
        where: { id: refundId },
        data: {
          status: 'APPROVED',
          providerRefundId: gatewayResult.providerRefundId,
          providerStatus: 'pending',
          gatewayResponse: gatewayResult.raw as Prisma.InputJsonValue,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: opts.actor?.userId ?? null,
          actorRole: opts.actor ? opts.actor.roles.join(',') : 'SYSTEM',
          action: 'REFUND_INITIATED_PENDING_PROVIDER',
          targetType: 'Refund',
          targetId: refundId,
          oldState: { status: refund.status },
          newState: {
            status: 'APPROVED',
            providerStatus: 'pending',
            providerRefundId: gatewayResult.providerRefundId,
          },
          reason: opts.reason ?? refund.reason,
          ipAddress: opts.ipAddress ?? null,
        },
      });
      return updatedPending;
    }

    if (gatewayResult.status === 'failed') {
      const updatedFailed = await tx.refund.update({
        where: { id: refundId },
        data: {
          status: 'FAILED',
          providerRefundId: gatewayResult.providerRefundId,
          providerStatus: 'failed',
          failureReason: opts.reason ?? 'Provider reported refund failure',
          gatewayResponse: gatewayResult.raw as Prisma.InputJsonValue,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: opts.actor?.userId ?? null,
          actorRole: opts.actor ? opts.actor.roles.join(',') : 'SYSTEM',
          action: 'REFUND_PROVIDER_FAILED',
          targetType: 'Refund',
          targetId: refundId,
          oldState: { status: refund.status },
          newState: {
            status: 'FAILED',
            providerStatus: 'failed',
            providerRefundId: gatewayResult.providerRefundId,
          },
          reason: opts.reason ?? refund.reason,
          ipAddress: opts.ipAddress ?? null,
        },
      });
      return updatedFailed;
    }

    if (refund.paymentId && refund.payment) {
      const alreadyProcessedAgg = await tx.refund.aggregate({
        where: { paymentId: refund.paymentId, status: 'PROCESSED', id: { not: refundId } },
        _sum: { amountPaise: true },
      });
      const alreadyProcessedPaise = alreadyProcessedAgg._sum?.amountPaise ?? 0;
      if (alreadyProcessedPaise + refund.amountPaise > refund.payment.amountPaise) {
        throw new ConflictException({
          code: 'REFUND_EXCEEDS_PAYMENT',
          message: 'Processed refunds would exceed captured payment amount',
        });
      }
    }

    const updatedRefund = await tx.refund.update({
      where: { id: refundId },
      data: {
        status: 'PROCESSED',
        providerRefundId: gatewayResult.providerRefundId,
        providerStatus: 'processed',
        gatewayResponse: gatewayResult.raw as Prisma.InputJsonValue,
        manualRefundReference: opts.manualRefundReference ?? refund.manualRefundReference,
        processedById: opts.actor?.userId ?? refund.processedById,
        processedAt: refund.processedAt ?? now,
      },
    });

    if (refund.paymentId && refund.payment) {
      const totalProcessedForPayment = await tx.refund.aggregate({
        where: { paymentId: refund.paymentId, status: 'PROCESSED' },
        _sum: { amountPaise: true },
      });
      const refundedTotal = totalProcessedForPayment._sum?.amountPaise ?? 0;
      if (refundedTotal >= refund.payment.amountPaise) {
        await tx.payment.update({
          where: { id: refund.paymentId },
          data: { status: 'REFUNDED' },
        });
      }
    }

    const existingBookingCredit = await tx.partnerEarning.findUnique({
      where: {
        bookingId_entryType: {
          bookingId: refund.bookingId,
          entryType: 'BOOKING_CREDIT',
        },
      },
      select: { id: true },
    });

    if (existingBookingCredit) {
      const totalProcessedForBooking = await tx.refund.aggregate({
        where: { bookingId: refund.bookingId, status: 'PROCESSED' },
        _sum: { amountPaise: true },
      });
      const cumulativeBookingRefund = totalProcessedForBooking._sum?.amountPaise ?? 0;
      const debitAmount = Math.min(refund.booking.farmerNetPaise, cumulativeBookingRefund);
      if (debitAmount > 0) {
        await tx.partnerEarning.upsert({
          where: {
            bookingId_entryType: {
              bookingId: refund.bookingId,
              entryType: 'REFUND_DEBIT',
            },
          },
          update: { amountPaise: debitAmount },
          create: {
            farmId: refund.booking.farmId,
            partnerUserId: refund.booking.farm.farmerUserId,
            bookingId: refund.bookingId,
            entryType: 'REFUND_DEBIT',
            amountPaise: debitAmount,
            notes: `Refund ${updatedRefund.id} processed`,
          },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: opts.actor?.userId ?? null,
        actorRole: opts.actor ? opts.actor.roles.join(',') : 'SYSTEM',
        action: 'REFUND_PROCESSED',
        targetType: 'Refund',
        targetId: refundId,
        oldState: { status: refund.status },
        newState: {
          status: 'PROCESSED',
          providerStatus: 'processed',
          providerRefundId: gatewayResult.providerRefundId,
          amountPaise: updatedRefund.amountPaise,
        },
        reason: opts.reason ?? refund.reason,
        ipAddress: opts.ipAddress ?? null,
      },
    });

    return updatedRefund;
  }

  async handlePaymentWebhook(
    providerParam: string,
    signature: string,
    rawBody: string,
    body: PaymentWebhookPayload,
    webhookEventId?: string
  ) {
    const normalizedProvider = providerParam.toUpperCase() as PaymentProvider;
    if (normalizedProvider !== 'SANDBOX' && normalizedProvider !== 'RAZORPAY') {
      throw new BadRequestException({
        code: 'UNSUPPORTED_PAYMENT_PROVIDER',
        message: 'Unsupported payment provider for webhooks',
      });
    }

    if (!this.gatewayRegistry.verifyWebhookSignature(normalizedProvider, rawBody, signature)) {
      throw new ForbiddenException({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Payment webhook signature verification failed',
      });
    }

    const prisma = this.requireDb();
    const eventName = body.event ?? '';

    if (eventName.startsWith('refund.')) {
      const refundEntity = body.payload?.refund?.entity;
      const providerRefundId = refundEntity?.id;
      if (!providerRefundId) {
        throw new BadRequestException({
          code: 'MISSING_REFUND_ID',
          message: 'Refund webhook payload missing refund entity ID',
        });
      }
      const existingRefund = await prisma.refund.findUnique({
        where: { providerRefundId },
        include: { payment: true },
      });
      if (!existingRefund) {
        throw new NotFoundException({
          code: 'REFUND_NOT_FOUND',
          message: 'Matching refund record not found',
        });
      }
      if (existingRefund.payment && existingRefund.payment.provider !== normalizedProvider) {
        throw new ConflictException({
          code: 'PROVIDER_MISMATCH',
          message: 'Refund provider mismatch on webhook',
        });
      }
      if (
        typeof refundEntity?.amount === 'number' &&
        refundEntity.amount !== existingRefund.amountPaise
      ) {
        throw new ConflictException({
          code: 'REFUND_AMOUNT_MISMATCH',
          message: 'Webhook refund amount does not match recorded refund amount',
        });
      }

      const mappedStatus: GatewayRefundResult['status'] = eventName.includes('processed')
        ? 'processed'
        : eventName.includes('failed')
          ? 'failed'
          : 'pending';

      const effectiveRefundWebhookEventId =
        webhookEventId ??
        `sha256:${crypto.createHash('sha256').update(`${normalizedProvider}:${rawBody}`).digest('hex')}`;

      return prisma.$transaction(async (tx) => {
        try {
          await tx.paymentWebhookEvent.create({
            data: {
              provider: normalizedProvider,
              eventId: effectiveRefundWebhookEventId,
              eventType: eventName,
            },
          });
        } catch (err) {
          if (err instanceof PrismaClientKnownRequestError && err.code === 'P2002') {
            return { duplicateEvent: true, alreadyProcessed: true, refund: existingRefund };
          }
          throw err;
        }
        const updatedRefund = await this.applyRefundGatewayOutcomeInTx(tx, existingRefund.id, {
          gatewayResult: {
            providerRefundId,
            status: mappedStatus,
            raw: body as Record<string, unknown>,
          },
          reason: `Reconciled via webhook event ${eventName}`,
        });
        return { refund: updatedRefund };
      });
    }

    const entity = body.payload?.payment?.entity;
    const providerOrderId = body.orderId ?? entity?.order_id;
    const providerPaymentId =
      body.paymentId ?? entity?.id ?? `pay_${crypto.randomBytes(6).toString('hex')}`;

    if (!providerOrderId) {
      throw new BadRequestException({
        code: 'MISSING_ORDER_ID',
        message: 'Webhook payload missing order identifier',
      });
    }

    const payment = await prisma.payment.findUnique({ where: { providerOrderId } });
    if (!payment) {
      throw new NotFoundException({
        code: 'PAYMENT_ORDER_NOT_FOUND',
        message: 'Matching payment order not found',
      });
    }
    if (payment.provider !== normalizedProvider) {
      throw new ConflictException({
        code: 'PROVIDER_MISMATCH',
        message: `Webhook provider ${normalizedProvider} does not match order provider ${payment.provider}`,
      });
    }
    if (typeof entity?.amount === 'number' && entity.amount !== payment.amountPaise) {
      throw new ConflictException({
        code: 'PAYMENT_AMOUNT_MISMATCH',
        message: `Webhook amount (${entity.amount}) does not match expected booking amount (${payment.amountPaise})`,
      });
    }
    if (entity?.currency && entity.currency !== payment.currency) {
      throw new ConflictException({
        code: 'PAYMENT_CURRENCY_MISMATCH',
        message: `Webhook currency (${entity.currency}) does not match ${payment.currency}`,
      });
    }

    return prisma.$transaction(async (tx) => {
      if (webhookEventId) {
        try {
          await tx.paymentWebhookEvent.create({
            data: {
              provider: normalizedProvider,
              eventId: webhookEventId,
              eventType: eventName,
              providerOrderId,
            },
          });
        } catch (err) {
          if (err instanceof PrismaClientKnownRequestError && err.code === 'P2002') {
            return { duplicateEvent: true, alreadySettled: true, payment };
          }
          throw err;
        }
      }

      if (eventName.includes('failed')) {
        return this.releaseFailedPaymentInTx(tx, payment.id, body as Record<string, unknown>);
      }
      if (eventName === 'payment.captured' || eventName === 'order.paid' || !eventName) {
        return this.settleCapturedPaymentInTx(
          tx,
          payment.id,
          providerPaymentId,
          body as Record<string, unknown>,
          webhookEventId
        );
      }

      return { ignoredEvent: true, event: eventName };
    });
  }

  async listCustomerBookings(customerUserId: string, query?: CustomerBookingsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.BookingWhereInput = {
      customerUserId,
      ...(query?.status ? { status: query.status } : {}),
    };
    return paginateDateIdKeyset({
      cursor: query?.cursor,
      direction: query?.direction,
      page: query?.page,
      limit: query?.limit ?? 50,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.booking.findMany({
          where: w as Prisma.BookingWhereInput,
          orderBy: orderBy as Prisma.BookingOrderByWithRelationInput[],
          take,
          skip,
          include: {
            farm: { select: { id: true, slug: true, name: true, nameTa: true, city: true } },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
            qrPass: true,
            payments: { orderBy: { createdAt: 'desc' }, take: 1 },
            refunds: { orderBy: { createdAt: 'desc' } },
            review: true,
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.booking.findFirst({ where: w as Prisma.BookingWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.booking.count({ where: w as Prisma.BookingWhereInput }),
    });
  }

  async getCustomerBooking(customerUserId: string, bookingId: string) {
    const prisma = this.requireDb();
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        farm: { select: { id: true, slug: true, name: true, nameTa: true, city: true } },
        experience: true,
        slot: true,
        qrPass: true,
        payments: { orderBy: { createdAt: 'desc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
        review: true,
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.customerUserId !== customerUserId) {
      throw new ForbiddenException({
        code: 'BOOKING_OWNERSHIP_FORBIDDEN',
        message: 'You do not have access to this booking',
      });
    }
    return booking;
  }

  private runOwnerBookingsQuery(
    prisma: PrismaClient,
    where: Prisma.BookingWhereInput,
    query?: OwnerBookingsQuery
  ) {
    return paginateDateIdKeyset({
      cursor: query?.cursor,
      direction: query?.direction,
      page: query?.page,
      limit: query?.limit ?? 20,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.booking.findMany({
          where: w as Prisma.BookingWhereInput,
          orderBy: orderBy as Prisma.BookingOrderByWithRelationInput[],
          take,
          skip,
          include: {
            customer: { select: { id: true, fullName: true } },
            farm: { select: { id: true, name: true, nameTa: true } },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
            qrPass: { select: { id: true, passCode: true, status: true, checkedInAt: true, checkedOutAt: true } },
            payments: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { provider: true, status: true, amountPaise: true },
            },
            refunds: true,
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.booking.findFirst({ where: w as Prisma.BookingWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.booking.count({ where: w as Prisma.BookingWhereInput }),
    });
  }

  private buildOwnerDateFilters(query?: OwnerBookingsQuery): Prisma.BookingWhereInput[] {
    const filters: Prisma.BookingWhereInput[] = [];
    if (query?.fromDate) {
      filters.push({ slotDate: { gte: new Date(`${query.fromDate}T00:00:00.000Z`) } });
    }
    if (query?.toDate) {
      filters.push({ slotDate: { lte: new Date(`${query.toDate}T00:00:00.000Z`) } });
    }
    return filters;
  }

  async getOwnerBookingsSummary(ownerUserId: string) {
    const prisma = this.requireDb();
    const todayIso = todayInIndia();
    const todayDate = new Date(`${todayIso}T00:00:00.000Z`);
    const baseOwnerFilter: Prisma.BookingWhereInput = { farm: { farmerUserId: ownerUserId } };

    const [
      todayVisitsCount,
      upcomingVisitsCount,
      checkedInNowCount,
      completedVisitsCount,
      arrivalDueAgg,
      nextVisits,
    ] = await Promise.all([
      prisma.booking.count({
        where: {
          ...baseOwnerFilter,
          slotDate: todayDate,
          status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN'] },
        },
      }),
      prisma.booking.count({
        where: {
          ...baseOwnerFilter,
          slotDate: { gt: todayDate },
          status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED'] },
        },
      }),
      prisma.booking.count({
        where: {
          ...baseOwnerFilter,
          status: 'CHECKED_IN',
        },
      }),
      prisma.booking.count({
        where: {
          ...baseOwnerFilter,
          status: 'COMPLETED',
        },
      }),
      prisma.booking.aggregate({
        where: {
          ...baseOwnerFilter,
          status: 'ARRIVAL_RESERVED',
        },
        _count: { id: true },
        _sum: { totalPayablePaise: true },
      }),
      prisma.booking.findMany({
        where: {
          ...baseOwnerFilter,
          slotDate: { gte: todayDate },
          status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN'] },
        },
        orderBy: [{ slotDate: 'asc' }, { createdAt: 'asc' }],
        take: 5,
        include: {
          customer: { select: { id: true, fullName: true } },
          farm: { select: { id: true, name: true, nameTa: true } },
          experience: { select: { id: true, titleEn: true, titleTa: true } },
          slot: { select: { slotDate: true, startTime: true, endTime: true } },
          qrPass: { select: { passCode: true, status: true } },
        },
      }),
    ]);

    return {
      todayDate: todayIso,
      todayVisitsCount,
      upcomingVisitsCount,
      checkedInNowCount,
      completedVisitsCount,
      arrivalDueCount: arrivalDueAgg._count.id,
      arrivalDuePaise: arrivalDueAgg._sum.totalPayablePaise ?? 0,
      nextVisits,
    };
  }

  async listOwnerAllBookings(
    ownerUserId: string,
    query?: OwnerBookingsQuery,
    partnerType?: 'FRANCHISE' | 'INDEPENDENT'
  ) {
    const prisma = this.requireDb();
    if (query?.farmId) {
      const farm = await prisma.farm.findUnique({ where: { id: query.farmId } });
      if (!farm) {
        throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
      }
      if (farm.farmerUserId !== ownerUserId || (partnerType && farm.partnerType !== partnerType)) {
        throw new ForbiddenException({
          code: partnerType ? 'PARTNER_FARM_FORBIDDEN' : 'FARM_OWNERSHIP_FORBIDDEN',
          message: partnerType
            ? 'You do not have access to this partner farm'
            : 'You do not own this farm',
        });
      }
    }

    const andFilters: Prisma.BookingWhereInput[] = [
      { farm: { farmerUserId: ownerUserId, ...(partnerType ? { partnerType } : {}) } },
      ...(query?.farmId ? [{ farmId: query.farmId }] : []),
      ...(query?.status ? [{ status: query.status }] : []),
      ...this.buildOwnerDateFilters(query),
    ];
    if (query?.search) {
      andFilters.push({
        OR: [
          { bookingCode: { contains: query.search, mode: 'insensitive' } },
          { farm: { name: { contains: query.search, mode: 'insensitive' } } },
          { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
          { qrPass: { passCode: { contains: query.search, mode: 'insensitive' } } },
        ],
      });
    }
    return this.runOwnerBookingsQuery(prisma, { AND: andFilters }, query);
  }

  async listOwnerFarmBookings(
    ownerUserId: string,
    farmId: string,
    query?: OwnerBookingsQuery
  ) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({ where: { id: farmId } });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== ownerUserId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_FORBIDDEN',
        message: 'You do not own this farm',
      });
    }

    const andFilters: Prisma.BookingWhereInput[] = [
      { farmId },
      ...(query?.status ? [{ status: query.status }] : []),
      ...this.buildOwnerDateFilters(query),
    ];
    if (query?.search) {
      andFilters.push({
        OR: [
          { bookingCode: { contains: query.search, mode: 'insensitive' } },
          { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
          { qrPass: { passCode: { contains: query.search, mode: 'insensitive' } } },
        ],
      });
    }
    return this.runOwnerBookingsQuery(prisma, { AND: andFilters }, query);
  }

  async cancelBooking(
    actor: AuthenticatedUser,
    bookingId: string,
    dto: CancelBookingRequest,
    mode: boolean | 'ADMIN',
    meta: RequestMeta
  ) {
    const initiatedByOwner = mode === true;
    const initiatedByAdmin = mode === 'ADMIN';
    const prisma = this.requireDb();
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        farm: { select: { farmerUserId: true } },
        slot: true,
        payments: { where: { status: 'CAPTURED' }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (initiatedByAdmin) {
      if (!actor.roles.includes('ADMIN')) {
        throw new ForbiddenException({
          code: 'ADMIN_ROLE_REQUIRED',
          message: 'Admin role required for exceptional booking cancellation',
        });
      }
    } else if (initiatedByOwner) {
      if (booking.farm.farmerUserId !== actor.userId) {
        throw new ForbiddenException({
          code: 'BOOKING_OWNER_FORBIDDEN',
          message: 'Only the farm owner or partner may cancel this booking',
        });
      }
    } else if (booking.customerUserId !== actor.userId) {
      throw new ForbiddenException({
        code: 'BOOKING_OWNERSHIP_FORBIDDEN',
        message: 'You cannot cancel another user booking',
      });
    }

    if (booking.status !== 'PENDING_PAYMENT' && booking.status !== 'ARRIVAL_RESERVED' && booking.status !== 'CONFIRMED') {
      throw new ConflictException({
        code: 'BOOKING_NOT_CANCELLABLE',
        message: `Booking in status ${booking.status} cannot be cancelled`,
      });
    }

    const slotStartIso = `${booking.slot.slotDate.toISOString().slice(0, 10)}T${booking.slot.startTime}:00+05:30`;
    const hoursUntilStart = (new Date(slotStartIso).getTime() - Date.now()) / 3_600_000;

    return prisma.$transaction(async (tx) => {
      // Release stale holds first so cancelling a racing expired booking cannot double-release seats
      await this.expiryService.expireStalePendingBookingsInTx(tx, { bookingId });
      await this.expiryService.expireNoShowArrivalReservationsInTx(tx, { bookingId });

      const txNow = new Date();
      const claimedCancel = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE "bookings"
        SET
          "status" = 'CANCELLED'::"BookingStatus",
          "cancelled_at" = ${txNow},
          "cancelled_by_id" = ${actor.userId}::uuid,
          "cancellation_reason" = ${dto.reason},
          "updated_at" = ${txNow}
        WHERE "id" = ${bookingId}::uuid
          AND "status" IN ('PENDING_PAYMENT'::"BookingStatus", 'ARRIVAL_RESERVED'::"BookingStatus", 'CONFIRMED'::"BookingStatus")
        RETURNING "id"
      `;

      if (claimedCancel.length === 0) {
        const latest = await tx.booking.findUnique({ where: { id: bookingId } });
        throw new ConflictException({
          code: 'BOOKING_NOT_CANCELLABLE',
          message: `Booking in status ${latest?.status ?? 'UNKNOWN'} cannot be cancelled`,
        });
      }

      const updatedBooking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
      // Read captured payment INSIDE the transaction so a racing capture is never missed
      const capturedPayment = await tx.payment.findFirst({
        where: { bookingId, status: 'CAPTURED' },
        orderBy: { createdAt: 'desc' },
      });

      const refundAmountPaise = capturedPayment
        ? calculateRefundAmountPaise({
            totalPayablePaise: booking.totalPayablePaise,
            hoursUntilSlotStart: hoursUntilStart,
            fullRefundNoticeHours: booking.fullRefundNoticeHours,
            partialRefundNoticeHours: booking.partialRefundNoticeHours,
            partialRefundBps: booking.partialRefundBps,
            initiatedByPartnerOrAdmin: initiatedByOwner || initiatedByAdmin,
          })
        : 0;

      await tx.qrVisitPass.updateMany({
        where: { bookingId, status: { in: ['ISSUED', 'CHECKED_IN'] } },
        data: { status: 'REVOKED' },
      });

      if (booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId) {
        await releaseGroupSlotsTx(tx, booking.groupProgramRequestId);
      } else {
        const bsRows = await tx.bookingSlot.findMany({
          where: { bookingId },
          select: { slotId: true },
        });
        const slotIdsToRelease =
          bsRows.length > 0 ? bsRows.map((b) => b.slotId) : [booking.slotId];
        for (const sid of slotIdsToRelease) {
          await tx.$executeRaw`
            UPDATE "availability_slots"
            SET
              "booked_seats" = GREATEST(0, "booked_seats" - ${booking.guestCount}),
              "status" = CASE WHEN "status" = 'FULL'::"SlotStatus" THEN 'OPEN'::"SlotStatus" ELSE "status" END,
              "updated_at" = NOW()
            WHERE "id" = ${sid}::uuid
          `;
        }
      }

      let refund = null;
      if (capturedPayment && refundAmountPaise > 0) {
        refund = await tx.refund.create({
          data: {
            bookingId,
            paymentId: capturedPayment.id,
            amountPaise: refundAmountPaise,
            status: 'REQUESTED',
            reason: dto.reason,
            requestedById: actor.userId,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: initiatedByAdmin ? 'BOOKING_CANCELLED_BY_ADMIN' : 'BOOKING_CANCELLED',
          targetType: 'Booking',
          targetId: bookingId,
          oldState: { status: booking.status },
          newState: {
            status: 'CANCELLED',
            refundAmountPaise,
            refundId: refund?.id ?? null,
          },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      await tx.notification.createMany({
        data: [
          {
            userId: booking.customerUserId,
            eventType: 'BOOKING_CANCELLED',
            title: 'Booking cancelled',
            body: `Your booking ${booking.bookingCode} has been cancelled.${refundAmountPaise > 0 ? ` Refund: ₹${(refundAmountPaise / 100).toFixed(2)}.` : ''}`,
            targetType: 'Booking',
            targetId: bookingId,
            actionUrl: `/en/bookings`,
          },
          {
            userId: booking.farm.farmerUserId,
            eventType: 'BOOKING_CANCELLED',
            title: `Booking cancelled — ${booking.bookingCode}`,
            body: `Reason: ${dto.reason}`,
            targetType: 'Booking',
            targetId: bookingId,
            actionUrl: `/farmer/bookings`,
          },
        ],
      });

      return {
        booking: updatedBooking,
        refund,
      };
    });
  }

  async listAdminBookings(query: AdminBookingsQuery, actor?: AuthenticatedUser) {
    const prisma = this.requireDb();
    const where: Prisma.BookingWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.farmId) where.farmId = query.farmId;

    const isStaffOnly = Boolean(actor && !actor.roles.includes('ADMIN'));
    if (isStaffOnly && query.farmId) {
      const targetFarm = await prisma.farm.findUnique({
        where: { id: query.farmId },
        select: { districtId: true },
      });
      if (targetFarm && !actor!.districtScopes.includes(targetFarm.districtId)) {
        throw new ForbiddenException({
          code: 'DISTRICT_SCOPE_FORBIDDEN',
          message: 'Farm lies outside your assigned staff district scope',
        });
      }
    }
    if (isStaffOnly) {
      const scopes = actor?.districtScopes ?? [];
      where.farm = {
        districtId: {
          in: scopes.length > 0 ? scopes : ['00000000-0000-0000-0000-000000000000'],
        },
        ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
      };
    } else if (query.search) {
      where.OR = [
        { bookingCode: { contains: query.search, mode: 'insensitive' } },
        { farm: { name: { contains: query.search, mode: 'insensitive' } } },
        { customer: { email: { contains: query.search, mode: 'insensitive' } } },
        { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
    if (isStaffOnly && query.search) {
      delete (where.farm as Prisma.FarmWhereInput).name;
      where.AND = [
        {
          farm: {
            districtId: {
              in:
                (actor?.districtScopes.length ?? 0) > 0
                  ? actor!.districtScopes
                  : ['00000000-0000-0000-0000-000000000000'],
            },
          },
        },
        {
          OR: [
            { bookingCode: { contains: query.search, mode: 'insensitive' } },
            { farm: { name: { contains: query.search, mode: 'insensitive' } } },
            { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
          ],
        },
      ];
      delete where.farm;
    }

    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.booking.findMany({
          where: w as Prisma.BookingWhereInput,
          orderBy: orderBy as Prisma.BookingOrderByWithRelationInput[],
          take,
          skip,
          include: {
            customer: {
              select: isStaffOnly
                ? { id: true, fullName: true }
                : { id: true, fullName: true, email: true, phone: true },
            },
            farm: {
              select: {
                id: true,
                name: true,
                nameTa: true,
                slug: true,
                district: { select: { id: true, nameEn: true, nameTa: true } },
              },
            },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: { select: { id: true, slotDate: true, startTime: true, endTime: true } },
            qrPass: { select: { id: true, passCode: true, status: true } },
            refunds: { select: { id: true, amountPaise: true, status: true } },
            review: { select: { id: true, rating: true, comment: true, moderationStatus: true } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.booking.findFirst({ where: w as Prisma.BookingWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.booking.count({ where: w as Prisma.BookingWhereInput }),
    });
  }

  async listAdminReviews(query: AdminReviewsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.BookingReviewWhereInput = query.moderationStatus
      ? { moderationStatus: query.moderationStatus }
      : {};
    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.bookingReview.findMany({
          where: w as Prisma.BookingReviewWhereInput,
          orderBy: orderBy as Prisma.BookingReviewOrderByWithRelationInput[],
          take,
          skip,
          include: {
            farm: { select: { id: true, name: true, slug: true } },
            customer: { select: { id: true, fullName: true, email: true } },
            booking: { select: { id: true, bookingCode: true } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.bookingReview.findFirst({
          where: w as Prisma.BookingReviewWhereInput,
          select: { id: true },
        }),
      count: ({ where: w }) =>
        prisma.bookingReview.count({ where: w as Prisma.BookingReviewWhereInput }),
    });
  }

  async moderateBookingReview(
    actor: AuthenticatedUser,
    reviewId: string,
    dto: ModerateBookingReviewRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.bookingReview.findUnique({ where: { id: reviewId } });
    if (!existing) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Booking review not found' });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.bookingReview.update({
        where: { id: reviewId },
        data: { moderationStatus: dto.status, moderatedById: actor.userId },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'BOOKING_REVIEW_MODERATED',
          targetType: 'BookingReview',
          targetId: reviewId,
          oldState: { moderationStatus: existing.moderationStatus },
          newState: { moderationStatus: dto.status },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return updated;
    });
  }

  private assertGateAccess(
    actor: AuthenticatedUser,
    farm: { farmerUserId: string; districtId: string }
  ) {
    this.assertOpsMfaIfPrivileged(actor);
    const isOwner = farm.farmerUserId === actor.userId;
    const isAdmin = actor.roles.includes('ADMIN');
    const isScopedStaff =
      actor.roles.includes('STAFF') && actor.districtScopes.includes(farm.districtId);

    if (!isOwner && !isAdmin && !isScopedStaff) {
      throw new ForbiddenException({
        code: 'QR_CHECKIN_FORBIDDEN',
        message: 'Only the farm owner/partner or authorized Staff/Admin can verify this QR pass',
      });
    }
  }

  private async resolveQrPassForActor(
    prisma: PrismaClient,
    actor: AuthenticatedUser,
    dto: QrPassActionRequest
  ) {
    this.assertOpsMfaIfPrivileged(actor);
    if (!this.verifyQrSignature(dto.passCode, dto.signature)) {
      throw new ForbiddenException({
        code: 'INVALID_QR_SIGNATURE',
        message: 'QR pass signature verification failed',
      });
    }

    const includeCustomerEmailPhone = actor.roles.includes('ADMIN');
    const qrPass = await prisma.qrVisitPass.findUnique({
      where: { passCode: dto.passCode },
      include: {
        booking: {
          include: {
            farm: {
              select: {
                id: true,
                name: true,
                nameTa: true,
                districtId: true,
                farmerUserId: true,
                district: { select: { id: true, nameEn: true, nameTa: true } },
              },
            },
            customer: {
              select: includeCustomerEmailPhone
                ? { id: true, fullName: true, email: true, phone: true }
                : { id: true, fullName: true },
            },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: true,
            payments: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { id: true, provider: true, status: true, amountPaise: true, receiptReference: true },
            },
          },
        },
      },
    });
    if (!qrPass) {
      throw new NotFoundException({ code: 'QR_PASS_NOT_FOUND', message: 'QR visit pass not found' });
    }

    this.assertGateAccess(actor, qrPass.booking.farm);
    return qrPass;
  }

  private async resolveQrPassByBookingId(
    prisma: PrismaClient,
    actor: AuthenticatedUser,
    bookingId: string
  ) {
    this.assertOpsMfaIfPrivileged(actor);
    const includeCustomerEmailPhone = actor.roles.includes('ADMIN');
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        farm: {
          select: {
            id: true,
            name: true,
            nameTa: true,
            districtId: true,
            farmerUserId: true,
            district: { select: { id: true, nameEn: true, nameTa: true } },
          },
        },
        customer: {
          select: includeCustomerEmailPhone
            ? { id: true, fullName: true, email: true, phone: true }
            : { id: true, fullName: true },
        },
        experience: { select: { id: true, titleEn: true, titleTa: true } },
        slot: true,
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, provider: true, status: true, amountPaise: true, receiptReference: true },
        },
        qrPass: true,
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    this.assertGateAccess(actor, booking.farm);
    if (!booking.qrPass) {
      throw new ConflictException({
        code: 'QR_PASS_NOT_FOUND',
        message: 'This booking does not have an issued QR gate pass yet',
      });
    }
    const { qrPass, ...bookingFields } = booking;
    return {
      ...qrPass,
      booking: bookingFields,
    };
  }

  private computeGateState(params: {
    slotDateIso: string;
    bookingStatus: string;
    hasQrPass: boolean;
    qrPassStatus?: string | null;
  }) {
    const today = todayInIndia();
    const isPastDate = params.slotDateIso < today;
    const isFutureDate = params.slotDateIso > today;
    const isTodayMatch = params.slotDateIso === today;

    const visitCompleted =
      params.bookingStatus === 'COMPLETED' || params.qrPassStatus === 'CHECKED_OUT';
    const isCheckedIn =
      params.bookingStatus === 'CHECKED_IN' && params.qrPassStatus === 'CHECKED_IN';
    const cancelledOrRevoked =
      !params.hasQrPass ||
      params.qrPassStatus === 'REVOKED' ||
      params.bookingStatus === 'CANCELLED' ||
      params.bookingStatus === 'EXPIRED';

    const requiresArrivalPayment =
      !cancelledOrRevoked && !visitCompleted && params.bookingStatus === 'ARRIVAL_RESERVED';

    // Already-checked-in visits stay valid for check-out even on later days (supports multi-day stays).
    const isExpiredDate = !visitCompleted && !cancelledOrRevoked && !isCheckedIn && isPastDate;
    const tooEarlyForCheckIn =
      !visitCompleted && !cancelledOrRevoked && !isCheckedIn && isFutureDate;

    const valid =
      !visitCompleted &&
      !cancelledOrRevoked &&
      !isExpiredDate &&
      (isCheckedIn || isTodayMatch);

    const nextAction:
      | 'COLLECT_ARRIVAL_AND_CHECK_IN'
      | 'COLLECT_ARRIVAL_ONLY'
      | 'CHECK_IN'
      | 'CHECK_OUT'
      | 'NONE' = isCheckedIn
      ? 'CHECK_OUT'
      : tooEarlyForCheckIn
        ? requiresArrivalPayment
          ? 'COLLECT_ARRIVAL_ONLY'
          : 'NONE'
        : !valid
          ? 'NONE'
          : requiresArrivalPayment
            ? 'COLLECT_ARRIVAL_AND_CHECK_IN'
            : params.bookingStatus === 'CONFIRMED' && params.qrPassStatus === 'ISSUED'
              ? 'CHECK_IN'
              : 'NONE';

    return {
      valid,
      visitCompleted,
      tooEarlyForCheckIn,
      isExpiredDate,
      requiresArrivalPayment,
      nextAction,
      scheduledDate: params.slotDateIso,
      isTodayMatch,
    };
  }

  private buildQrVerifyPayload(
    qrPass: Awaited<ReturnType<BookingsService['resolveQrPassForActor']>>
  ) {
    const slotDateIso = qrPass.booking.slotDate.toISOString().slice(0, 10);
    const gate = this.computeGateState({
      slotDateIso,
      bookingStatus: qrPass.booking.status,
      hasQrPass: true,
      qrPassStatus: qrPass.status,
    });

    return {
      valid: gate.valid,
      visitCompleted: gate.visitCompleted,
      tooEarlyForCheckIn: gate.tooEarlyForCheckIn,
      isExpiredDate: gate.isExpiredDate,
      requiresArrivalPayment: gate.requiresArrivalPayment,
      nextAction: gate.nextAction,
      totalPayablePaise: qrPass.booking.totalPayablePaise,
      scheduledDate: gate.scheduledDate,
      isTodayMatch: gate.isTodayMatch,
      qrPass: {
        id: qrPass.id,
        passCode: qrPass.passCode,
        status: qrPass.status,
        checkedInAt: qrPass.checkedInAt,
        checkedOutAt: qrPass.checkedOutAt,
        booking: qrPass.booking,
      },
    };
  }

  private async executeQrCheckIn(
    prisma: PrismaClient,
    actor: AuthenticatedUser,
    qrPass: Awaited<ReturnType<BookingsService['resolveQrPassForActor']>>,
    meta: RequestMeta
  ) {
    const slotDateIso = qrPass.booking.slotDate.toISOString().slice(0, 10);
    const today = todayInIndia();

    if (slotDateIso < today) {
      throw new ConflictException({
        code: 'QR_PASS_DATE_EXPIRED',
        message: `QR pass visit date (${slotDateIso}) has already passed`,
      });
    }

    if (slotDateIso > today) {
      throw new ConflictException({
        code: 'QR_PASS_NOT_YET_VALID',
        message: `Guest check-in opens on the scheduled visit date (${slotDateIso}). Advance check-in is not allowed.`,
      });
    }

    if (qrPass.booking.status === 'ARRIVAL_RESERVED') {
      throw new ConflictException({
        code: 'ARRIVAL_PAYMENT_REQUIRED',
        message: 'Collect the Pay on Arrival balance before checking in this guest',
      });
    }

    if (qrPass.status !== 'ISSUED' || qrPass.booking.status !== 'CONFIRMED') {
      throw new ConflictException({
        code: 'QR_CHECKIN_INVALID_STATE',
        message: `Cannot check in pass with status ${qrPass.status} and booking ${qrPass.booking.status}`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimedPass = await tx.qrVisitPass.updateMany({
        where: { id: qrPass.id, status: 'ISSUED' },
        data: { status: 'CHECKED_IN', checkedInAt: now, checkedInById: actor.userId },
      });
      const claimedBooking = await tx.booking.updateMany({
        where: { id: qrPass.bookingId, status: 'CONFIRMED' },
        data: { status: 'CHECKED_IN' },
      });
      if (claimedPass.count !== 1 || claimedBooking.count !== 1) {
        throw new ConflictException({
          code: 'QR_CHECKIN_INVALID_STATE',
          message: 'QR pass or booking state changed concurrently; cannot check in twice',
        });
      }
      const updatedPass = await tx.qrVisitPass.findUniqueOrThrow({
        where: { id: qrPass.id },
        select: { id: true, passCode: true, status: true, checkedInAt: true, checkedOutAt: true },
      });
      const updatedBooking = await tx.booking.findUniqueOrThrow({ where: { id: qrPass.bookingId } });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'BOOKING_QR_CHECKED_IN',
          targetType: 'Booking',
          targetId: qrPass.bookingId,
          newState: { passCode: qrPass.passCode },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return { qrPass: updatedPass, booking: updatedBooking };
    });
  }

  private async executeQrCheckOut(
    prisma: PrismaClient,
    actor: AuthenticatedUser,
    qrPass: Awaited<ReturnType<BookingsService['resolveQrPassForActor']>>,
    meta: RequestMeta
  ) {
    if (qrPass.status !== 'CHECKED_IN' || qrPass.booking.status !== 'CHECKED_IN') {
      throw new ConflictException({
        code: 'QR_CHECKOUT_INVALID_STATE',
        message: `Cannot check out pass with status ${qrPass.status} and booking ${qrPass.booking.status}`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimedPass = await tx.qrVisitPass.updateMany({
        where: { id: qrPass.id, status: 'CHECKED_IN' },
        data: { status: 'CHECKED_OUT', checkedOutAt: now, checkedOutById: actor.userId },
      });
      const claimedBooking = await tx.booking.updateMany({
        where: { id: qrPass.bookingId, status: 'CHECKED_IN' },
        data: { status: 'COMPLETED' },
      });
      if (claimedPass.count !== 1 || claimedBooking.count !== 1) {
        throw new ConflictException({
          code: 'QR_CHECKOUT_INVALID_STATE',
          message: 'QR pass or booking state changed concurrently; cannot check out twice',
        });
      }

      // Unlock online-captured booking net revenue into Available Payout Balance once visit completes (D-051).
      const capturedOnlinePayment = await tx.payment.findFirst({
        where: {
          bookingId: qrPass.bookingId,
          status: 'CAPTURED',
          provider: { not: 'OFFLINE' },
        },
        select: { id: true },
      });
      if (capturedOnlinePayment && qrPass.booking.farmerNetPaise > 0) {
        await tx.partnerEarning.upsert({
          where: {
            bookingId_entryType: {
              bookingId: qrPass.bookingId,
              entryType: 'BOOKING_CREDIT',
            },
          },
          update: {},
          create: {
            farmId: qrPass.booking.farmId,
            partnerUserId: qrPass.booking.farm.farmerUserId,
            bookingId: qrPass.bookingId,
            entryType: 'BOOKING_CREDIT',
            amountPaise: qrPass.booking.farmerNetPaise,
            notes: `Visit completed for ${qrPass.booking.bookingCode}`,
          },
        });
        const priorRefundsAgg = await tx.refund.aggregate({
          where: { bookingId: qrPass.bookingId, status: 'PROCESSED' },
          _sum: { amountPaise: true },
        });
        const priorRefundTotal = priorRefundsAgg._sum?.amountPaise ?? 0;
        const debitAmount = Math.min(qrPass.booking.farmerNetPaise, priorRefundTotal);
        if (debitAmount > 0) {
          await tx.partnerEarning.upsert({
            where: {
              bookingId_entryType: {
                bookingId: qrPass.bookingId,
                entryType: 'REFUND_DEBIT',
              },
            },
            update: { amountPaise: debitAmount },
            create: {
              farmId: qrPass.booking.farmId,
              partnerUserId: qrPass.booking.farm.farmerUserId,
              bookingId: qrPass.bookingId,
              entryType: 'REFUND_DEBIT',
              amountPaise: debitAmount,
              notes: `Pre-checkout processed refund debit for ${qrPass.booking.bookingCode}`,
            },
          });
        }
      }
      const featureConfig = await tx.platformCommercialConfig.findUnique({ where: { id: 'default' }, select: { loyaltyPointsPer100Inr: true } });
      const points = Math.floor(qrPass.booking.totalPayablePaise / 10_000) * (featureConfig?.loyaltyPointsPer100Inr ?? 0);
      if (points > 0) {
        const account = await tx.loyaltyAccount.upsert({ where: { userId: qrPass.booking.customerUserId }, update: {}, create: { userId: qrPass.booking.customerUserId } });
        const inserted = await tx.loyaltyLedger.createMany({ data: [{ accountId: account.id, bookingId: qrPass.bookingId, entryType: 'EARN_VISIT', pointsDelta: points, description: `Completed visit ${qrPass.booking.bookingCode}` }], skipDuplicates: true });
        if (inserted.count === 1) await tx.loyaltyAccount.update({ where: { id: account.id }, data: { pointsBalance: { increment: points }, lifetimePoints: { increment: points } } });
      }
      const updatedPass = await tx.qrVisitPass.findUniqueOrThrow({
        where: { id: qrPass.id },
        select: { id: true, passCode: true, status: true, checkedInAt: true, checkedOutAt: true },
      });
      const updatedBooking = await tx.booking.findUniqueOrThrow({ where: { id: qrPass.bookingId } });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'BOOKING_QR_CHECKED_OUT',
          targetType: 'Booking',
          targetId: qrPass.bookingId,
          newState: { passCode: qrPass.passCode, bookingStatus: 'COMPLETED' },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return { qrPass: updatedPass, booking: updatedBooking };
    });
  }

  async verifyQrPass(actor: AuthenticatedUser, dto: QrPassActionRequest) {
    const prisma = this.requireDb();
    const qrPass = await this.resolveQrPassForActor(prisma, actor, dto);
    return this.buildQrVerifyPayload(qrPass);
  }

  async checkInQrPass(actor: AuthenticatedUser, dto: QrPassActionRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    const qrPass = await this.resolveQrPassForActor(prisma, actor, dto);
    return this.executeQrCheckIn(prisma, actor, qrPass, meta);
  }

  async checkOutQrPass(actor: AuthenticatedUser, dto: QrPassActionRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    const qrPass = await this.resolveQrPassForActor(prisma, actor, dto);
    return this.executeQrCheckOut(prisma, actor, qrPass, meta);
  }

  async verifyBookingGate(actor: AuthenticatedUser, bookingId: string) {
    const prisma = this.requireDb();
    const qrPass = await this.resolveQrPassByBookingId(prisma, actor, bookingId);
    return this.buildQrVerifyPayload(qrPass);
  }

  async checkInBookingGate(actor: AuthenticatedUser, bookingId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const qrPass = await this.resolveQrPassByBookingId(prisma, actor, bookingId);
    return this.executeQrCheckIn(prisma, actor, qrPass, meta);
  }

  async checkOutBookingGate(actor: AuthenticatedUser, bookingId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const qrPass = await this.resolveQrPassByBookingId(prisma, actor, bookingId);
    return this.executeQrCheckOut(prisma, actor, qrPass, meta);
  }

  async listGateEligibleBookings(actor: AuthenticatedUser, query: OpsQrBookingsQuery) {
    const prisma = this.requireDb();
    this.assertOpsMfaIfPrivileged(actor);
    const todayDate = new Date(`${todayInIndia()}T00:00:00.000Z`);
    const isAdmin = actor.roles.includes('ADMIN');
    const isStaff = !isAdmin && actor.roles.includes('STAFF');

    const andFilters: Prisma.BookingWhereInput[] = [
      { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN'] } },
      { qrPass: { isNot: null } },
      query.scope === 'today' ? { slotDate: todayDate } : { slotDate: { gte: todayDate } },
    ];

    if (query.farmId) {
      const requestedFarm = await prisma.farm.findUnique({
        where: { id: query.farmId },
        select: { farmerUserId: true, districtId: true },
      });
      if (requestedFarm) {
        this.assertGateAccess(actor, requestedFarm);
      }
      andFilters.push({ farmId: query.farmId });
    }
    if (isStaff) {
      andFilters.push({
        farm: {
          districtId: {
            in: actor.districtScopes.length > 0 ? actor.districtScopes : ['00000000-0000-0000-0000-000000000000'],
          },
        },
      });
    } else if (!isAdmin) {
      andFilters.push({ farm: { farmerUserId: actor.userId } });
    }

    if (query.search) {
      andFilters.push({
        OR: [
          { bookingCode: { contains: query.search, mode: 'insensitive' } },
          { farm: { name: { contains: query.search, mode: 'insensitive' } } },
          { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
          { qrPass: { passCode: { contains: query.search, mode: 'insensitive' } } },
        ],
      });
    }

    const where: Prisma.BookingWhereInput = { AND: andFilters };

    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'asc',
      field: 'slotDate',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.booking.findMany({
          where: w as Prisma.BookingWhereInput,
          orderBy: orderBy as Prisma.BookingOrderByWithRelationInput[],
          take,
          skip,
          select: {
            id: true,
            bookingCode: true,
            status: true,
            guestCount: true,
            slotDate: true,
            totalPayablePaise: true,
            createdAt: true,
            customer: { select: { id: true, fullName: true } },
            farm: {
              select: {
                id: true,
                name: true,
                nameTa: true,
                district: { select: { id: true, nameEn: true, nameTa: true } },
              },
            },
            experience: { select: { id: true, titleEn: true, titleTa: true } },
            slot: { select: { id: true, slotDate: true, startTime: true, endTime: true } },
            qrPass: {
              select: { id: true, passCode: true, status: true, checkedInAt: true, checkedOutAt: true },
            },
            payments: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { provider: true, status: true, amountPaise: true },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.booking.findFirst({ where: w as Prisma.BookingWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.booking.count({ where: w as Prisma.BookingWhereInput }),
    });
  }

  async getGateBookingDetails(actor: AuthenticatedUser, bookingId: string) {
    const prisma = this.requireDb();
    this.assertOpsMfaIfPrivileged(actor);
    const isAdmin = actor.roles.includes('ADMIN');

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        farm: {
          select: {
            id: true,
            name: true,
            nameTa: true,
            slug: true,
            districtId: true,
            farmerUserId: true,
            district: { select: { id: true, nameEn: true, nameTa: true } },
          },
        },
        customer: {
          select: isAdmin
            ? { id: true, fullName: true, email: true, phone: true }
            : { id: true, fullName: true },
        },
        experience: { select: { id: true, titleEn: true, titleTa: true, durationMinutes: true } },
        slot: { select: { id: true, slotDate: true, startTime: true, endTime: true } },
        qrPass: {
          select: { id: true, passCode: true, status: true, checkedInAt: true, checkedOutAt: true },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            provider: true,
            status: true,
            amountPaise: true,
            receiptReference: true,
            createdAt: true,
          },
        },
        refunds: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, amountPaise: true, status: true, reason: true, createdAt: true },
        },
        review: {
          select: { id: true, rating: true, comment: true, moderationStatus: true, createdAt: true },
        },
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    this.assertGateAccess(actor, booking.farm);

    const slotDateIso = booking.slotDate.toISOString().slice(0, 10);
    const gate = this.computeGateState({
      slotDateIso,
      bookingStatus: booking.status,
      hasQrPass: Boolean(booking.qrPass),
      qrPassStatus: booking.qrPass?.status,
    });

    return {
      booking,
      gate: {
        hasQrPass: Boolean(booking.qrPass),
        ...gate,
      },
    };
  }

  async collectArrivalPayment(actor: AuthenticatedUser, bookingId: string, dto: import('@ttps/shared').CollectArrivalPaymentRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { farm: { include: { district: true } }, payments: { orderBy: { createdAt: 'desc' }, take: 1 }, qrPass: true } });
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    const privilegedOps = actor.roles.includes('STAFF') || actor.roles.includes('ADMIN');
    const allowed = booking.farm.farmerUserId === actor.userId || actor.roles.includes('ADMIN') ||
      (actor.roles.includes('STAFF') && actor.districtScopes.includes(booking.farm.districtId));
    if (!allowed) throw new ForbiddenException({ code: 'ARRIVAL_COLLECTION_FORBIDDEN', message: 'You are not authorized to collect payment for this farm' });
    if (privilegedOps && !actor.mfaVerified) throw new ForbiddenException({ code: 'MFA_REQUIRED', message: 'Staff and Admin must verify MFA for gate payment collection' });
    const payment = booking.payments[0];
    if (booking.status !== 'ARRIVAL_RESERVED' || payment?.provider !== 'OFFLINE' || payment.status !== 'CREATED') {
      throw new ConflictException({ code: 'ARRIVAL_PAYMENT_INVALID_STATE', message: 'This reservation is not awaiting Pay on Arrival collection' });
    }
    const slotDateIso = booking.slotDate.toISOString().slice(0, 10);
    if (slotDateIso < todayInIndia()) {
      throw new ConflictException({
        code: 'ARRIVAL_PAYMENT_DATE_EXPIRED',
        message: `Visit date (${slotDateIso}) has already passed; Pay on Arrival can no longer be collected.`,
      });
    }
    if (dto.amountPaise !== booking.totalPayablePaise || dto.amountPaise !== payment.amountPaise) {
      throw new BadRequestException({ code: 'ARRIVAL_AMOUNT_MISMATCH', message: 'Collected amount must match the reservation total exactly' });
    }
    return prisma.$transaction(async (tx) => {
      const claimed = await tx.booking.updateMany({ where: { id: booking.id, status: 'ARRIVAL_RESERVED' }, data: { status: 'CONFIRMED', confirmedAt: new Date(), arrivalPaymentMethod: dto.method, arrivalReceiptReference: dto.receiptReference, arrivalCollectedAt: new Date(), arrivalCollectedById: actor.userId } });
      const paid = await tx.payment.updateMany({ where: { id: payment.id, status: 'CREATED', provider: 'OFFLINE' }, data: { status: 'CAPTURED', receiptReference: dto.receiptReference, receivedAt: new Date(), reconciledById: actor.userId, reconciledReason: dto.reason, verifiedAt: new Date() } });
      if (claimed.count !== 1 || paid.count !== 1) throw new ConflictException({ code: 'ARRIVAL_PAYMENT_ALREADY_COLLECTED', message: 'Reservation state changed; refresh and verify the receipt' });
      // Pay on Arrival cash/UPI was collected directly by the host at gate, so only TTPS commission receivable is recorded (D-051).
      if (booking.platformCommissionPaise > 0) await tx.commissionReceivable.upsert({ where: { bookingId }, update: {}, create: { bookingId, farmId: booking.farmId, partnerUserId: booking.farm.farmerUserId, amountPaise: booking.platformCommissionPaise } });
      if (!booking.qrPass) {
        const passCode = `QR-${booking.bookingCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        await tx.qrVisitPass.create({ data: { bookingId, passCode, signature: this.computeQrSignature(passCode), status: 'ISSUED' } });
      }
      await tx.auditLog.create({ data: { actorUserId: actor.userId, actorRole: actor.roles.join(','), action: 'ARRIVAL_PAYMENT_COLLECTED', targetType: 'Booking', targetId: bookingId, oldState: { bookingStatus: 'ARRIVAL_RESERVED', paymentStatus: 'CREATED' }, newState: { bookingStatus: 'CONFIRMED', paymentStatus: 'CAPTURED', method: dto.method, amountPaise: dto.amountPaise, receiptReference: dto.receiptReference, commissionReceivablePaise: booking.platformCommissionPaise }, reason: dto.reason, ipAddress: meta.ipAddress ?? null } });
      return { booking: await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { qrPass: true, payments: true } }) };
    });
  }

  async createBookingReview(
    customerUserId: string,
    bookingId: string,
    dto: CreateBookingReviewRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { review: true },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.customerUserId !== customerUserId) {
      throw new ForbiddenException({
        code: 'BOOKING_OWNERSHIP_FORBIDDEN',
        message: 'Only the booking customer can submit a review',
      });
    }
    if (booking.status !== 'COMPLETED') {
      throw new ConflictException({
        code: 'REVIEW_REQUIRES_COMPLETED_VISIT',
        message: 'Reviews can only be submitted after visit completion',
      });
    }
    if (booking.review) {
      throw new ConflictException({
        code: 'BOOKING_ALREADY_REVIEWED',
        message: 'A review has already been submitted for this booking',
      });
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const review = await tx.bookingReview.create({
          data: {
            bookingId,
            farmId: booking.farmId,
            customerUserId,
            rating: dto.rating,
            comment: dto.comment ?? null,
            moderationStatus: 'PUBLISHED',
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: customerUserId,
            actorRole: 'CUSTOMER',
            action: 'BOOKING_REVIEW_CREATED',
            targetType: 'BookingReview',
            targetId: review.id,
            newState: { bookingId, farmId: booking.farmId, rating: dto.rating },
            ipAddress: meta.ipAddress ?? null,
          },
        });
        const reviewFarm = await tx.farm.findUnique({
          where: { id: booking.farmId },
          select: { farmerUserId: true },
        });
        if (reviewFarm) {
          await tx.notification.create({
            data: {
              userId: reviewFarm.farmerUserId,
              eventType: 'NEW_REVIEW_RECEIVED',
              title: `New ${dto.rating}-star review received`,
              body: dto.comment
                ? `"${dto.comment.slice(0, 120)}"`
                : `A guest rated their visit ${dto.rating}/5 stars.`,
              targetType: 'BookingReview',
              targetId: review.id,
              actionUrl: `/farmer/farms/${booking.farmId}/reviews`,
            },
          });
        }
        return review;
      });
    } catch (err) {
      if (err instanceof PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException({
          code: 'BOOKING_ALREADY_REVIEWED',
          message: 'A review has already been submitted for this booking',
        });
      }
      throw err;
    }
  }

  async getCustomerProfile(customerUserId: string) {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({
      where: { id: customerUserId },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        preferredLocale: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        createdAt: true,
      },
    });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Customer account not found' });
    }
    const sms = await this.smsService.getDiagnostics();
    return {
      ...user,
      phoneEditable: sms.effectiveEnabled,
      smsProviderMode: this.smsService.getProviderMode(),
      phoneEditDisabledReason: sms.adminEnabled ? (sms.configured ? null : 'GATEWAY_NOT_CONFIGURED') : 'DISABLED_BY_ADMIN',
    };
  }

  async requestPhoneChangeOtp(
    customerUserId: string,
    dto: RequestPhoneOtpRequest,
    meta: RequestMeta
  ) {
    const sms = await this.smsService.getDiagnostics();
    if (!sms.effectiveEnabled) {
      throw new ServiceUnavailableException({
        code: sms.adminEnabled ? 'SMS_NOT_CONFIGURED' : 'SMS_DISABLED_BY_ADMIN',
        message: sms.adminEnabled ? 'SMS OTP delivery is not configured yet' : 'SMS OTP is disabled by an administrator',
      });
    }

    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({
      where: { id: customerUserId },
      select: { id: true, preferredLocale: true, phone: true },
    });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Customer account not found' });
    }
    if (user.phone === dto.phone) {
      throw new ConflictException({
        code: 'PHONE_UNCHANGED',
        message: 'This phone number is already linked to your account',
      });
    }

    const existingOwner = await prisma.user.findUnique({
      where: { phone: dto.phone },
      select: { id: true },
    });
    if (existingOwner && existingOwner.id !== customerUserId) {
      throw new ConflictException({
        code: 'PHONE_ALREADY_IN_USE',
        message: 'This phone number is already associated with another account',
      });
    }

    const latestRecent = await prisma.phoneOtpChallenge.findFirst({
      where: {
        userId: customerUserId,
        purpose: 'CHANGE_PHONE',
        createdAt: { gt: new Date(Date.now() - 60_000) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (latestRecent) {
      throw new ConflictException({
        code: 'OTP_COOLDOWN_ACTIVE',
        message: 'Please wait 60 seconds before requesting another verification code',
      });
    }

    const otp = String(crypto.randomInt(100_000, 1_000_000));
    const codeHash = this.hashPhoneOtp(otp, customerUserId, dto.phone);
    const expiresAt = new Date(Date.now() + 10 * 60_000);

    const challenge = await prisma.$transaction(async (tx) => {
      await tx.phoneOtpChallenge.updateMany({
        where: { userId: customerUserId, purpose: 'CHANGE_PHONE', usedAt: null },
        data: { usedAt: new Date() },
      });
      return tx.phoneOtpChallenge.create({
        data: {
          userId: customerUserId,
          phone: dto.phone,
          purpose: 'CHANGE_PHONE',
          codeHash,
          expiresAt,
        },
      });
    });

    try {
      await this.smsService.sendVerificationOtp({
        toE164: dto.phone,
        otp,
        locale: user.preferredLocale === 'ta' ? 'ta' : 'en',
      });
    } catch (error) {
      await prisma.phoneOtpChallenge.deleteMany({ where: { id: challenge.id } }).catch(() => {});
      throw error;
    }

    await prisma.auditLog.create({
      data: {
        actorUserId: customerUserId,
        actorRole: 'CUSTOMER',
        action: 'PHONE_OTP_REQUESTED',
        targetType: 'User',
        targetId: customerUserId,
        newState: { maskedPhone: maskPhoneNumber(dto.phone) },
        ipAddress: meta.ipAddress ?? null,
      },
    });

    return {
      sent: true,
      maskedPhone: maskPhoneNumber(dto.phone),
      expiresInSeconds: 600,
    };
  }

  async verifyPhoneChangeOtp(
    customerUserId: string,
    dto: VerifyPhoneOtpRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const outcome = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone-otp:${customerUserId}`}))`;
      const challenge = await tx.phoneOtpChallenge.findFirst({
        where: {
          userId: customerUserId,
          purpose: 'CHANGE_PHONE',
          phone: dto.phone,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!challenge) {
        return { kind: 'NOT_FOUND' as const };
      }
      if (challenge.attempts >= challenge.maxAttempts) {
        await tx.phoneOtpChallenge.update({
          where: { id: challenge.id },
          data: { usedAt: new Date() },
        });
        return { kind: 'EXCEEDED' as const };
      }

      const candidateHash = this.hashPhoneOtp(dto.otp, customerUserId, dto.phone);
      const a = Buffer.from(challenge.codeHash, 'utf8');
      const b = Buffer.from(candidateHash, 'utf8');
      const match = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!match) {
        const nextAttempts = challenge.attempts + 1;
        await tx.phoneOtpChallenge.update({
          where: { id: challenge.id },
          data: {
            attempts: nextAttempts,
            ...(nextAttempts >= challenge.maxAttempts ? { usedAt: new Date() } : {}),
          },
        });
        return {
          kind: nextAttempts >= challenge.maxAttempts ? ('EXCEEDED' as const) : ('MISMATCH' as const),
        };
      }

      const conflict = await tx.user.findUnique({
        where: { phone: dto.phone },
        select: { id: true },
      });
      if (conflict && conflict.id !== customerUserId) {
        throw new ConflictException({
          code: 'PHONE_ALREADY_IN_USE',
          message: 'This phone number is already associated with another account',
        });
      }

      await tx.phoneOtpChallenge.update({
        where: { id: challenge.id },
        data: { usedAt: new Date() },
      });
      const updated = await tx.user.update({
        where: { id: customerUserId },
        data: { phone: dto.phone, phoneVerifiedAt: new Date() },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          preferredLocale: true,
          emailVerifiedAt: true,
          phoneVerifiedAt: true,
          createdAt: true,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: customerUserId,
          actorRole: 'CUSTOMER',
          action: 'CUSTOMER_PHONE_VERIFIED',
          targetType: 'User',
          targetId: customerUserId,
          newState: { maskedPhone: maskPhoneNumber(dto.phone) },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      const sms = await this.smsService.getDiagnostics();
      return {
        kind: 'OK' as const,
        result: {
          ...updated,
          phoneEditable: sms.effectiveEnabled,
          smsProviderMode: this.smsService.getProviderMode(),
          phoneEditDisabledReason: sms.adminEnabled ? (sms.configured ? null : 'GATEWAY_NOT_CONFIGURED') : 'DISABLED_BY_ADMIN',
        },
      };
    });

    if (outcome.kind === 'NOT_FOUND') {
      throw new BadRequestException({
        code: 'INVALID_OR_EXPIRED_OTP',
        message: 'No active verification code found for this phone number',
      });
    }
    if (outcome.kind === 'EXCEEDED') {
      throw new ForbiddenException({
        code: 'OTP_ATTEMPTS_EXCEEDED',
        message: 'Maximum OTP verification attempts exceeded. Request a new code.',
      });
    }
    if (outcome.kind === 'MISMATCH') {
      throw new BadRequestException({
        code: 'INVALID_PHONE_OTP',
        message: 'Incorrect verification code',
      });
    }
    return outcome.result;
  }

  async updateCustomerProfile(
    customerUserId: string,
    dto: UpdateCustomerProfileRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.user.findUnique({
      where: { id: customerUserId },
      select: { id: true, fullName: true, preferredLocale: true },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Customer account not found' });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: customerUserId },
        data: {
          fullName: dto.fullName,
          preferredLocale: dto.preferredLocale,
        },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          preferredLocale: true,
          emailVerifiedAt: true,
          phoneVerifiedAt: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: customerUserId,
          actorRole: 'CUSTOMER',
          action: 'CUSTOMER_PROFILE_UPDATED',
          targetType: 'User',
          targetId: customerUserId,
          oldState: {
            fullName: existing.fullName,
            preferredLocale: existing.preferredLocale,
          },
          newState: {
            fullName: updated.fullName,
            preferredLocale: updated.preferredLocale,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      const sms = await this.smsService.getDiagnostics();
      return {
        ...updated,
        phoneEditable: sms.effectiveEnabled,
        smsProviderMode: this.smsService.getProviderMode(),
        phoneEditDisabledReason: sms.adminEnabled ? (sms.configured ? null : 'GATEWAY_NOT_CONFIGURED') : 'DISABLED_BY_ADMIN',
      };
    });
  }

  async listPublicFarmReviews(slug: string, query?: PublicReviewsQuery) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findFirst({
      where: { slug, status: 'PUBLISHED', district: { state: 'LIVE' } },
      select: { id: true },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'PUBLIC_FARM_NOT_FOUND', message: 'Farm not found' });
    }

    const baseWhere: Prisma.BookingReviewWhereInput = { farmId: farm.id, moderationStatus: 'PUBLISHED' };
    const [reviewsPage, ratingStats, ratingBreakdownRows] = await Promise.all([
      paginateDateIdKeyset({
        cursor: query?.cursor,
        direction: query?.direction,
        page: query?.page,
        limit: query?.limit ?? 10,
        sortOrder: 'desc',
        field: 'createdAt',
        baseWhere: baseWhere as Record<string, unknown>,
        findMany: ({ where: w, orderBy, take, skip }) =>
          prisma.bookingReview.findMany({
            where: w as Prisma.BookingReviewWhereInput,
            orderBy: orderBy as Prisma.BookingReviewOrderByWithRelationInput[],
            take,
            skip,
            select: {
              id: true,
              rating: true,
              comment: true,
              hostReply: true,
              hostRepliedAt: true,
              createdAt: true,
              customer: { select: { fullName: true } },
            },
          }),
        findFirst: ({ where: w }) =>
          prisma.bookingReview.findFirst({
            where: w as Prisma.BookingReviewWhereInput,
            select: { id: true },
          }),
      }),
      prisma.bookingReview.aggregate({
        where: baseWhere,
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.bookingReview.groupBy({
        by: ['rating'],
        where: baseWhere,
        _count: { _all: true },
      }),
    ]);

    const ratingBreakdown: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    for (const row of ratingBreakdownRows) {
      const star = Math.min(5, Math.max(1, row.rating));
      ratingBreakdown[star] = row._count._all;
    }

    const total = ratingStats._count._all;
    const averageRating =
      total > 0 && ratingStats._avg.rating !== null
        ? Number(ratingStats._avg.rating.toFixed(2))
        : null;

    return {
      total,
      averageRating,
      ratingBreakdown,
      reviews: reviewsPage.items.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        hostReply: r.hostReply,
        hostRepliedAt: r.hostRepliedAt,
        reviewerName: r.customer.fullName || 'Verified Visitor',
        createdAt: r.createdAt,
      })),
      pagination: {
        ...reviewsPage.pagination,
        total,
      },
    };
  }
}
