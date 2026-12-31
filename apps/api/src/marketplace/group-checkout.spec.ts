import 'reflect-metadata';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import type { BookingExpiryService } from './booking-expiry.service';
import type { BookingsService } from './bookings.service';
import type { GroupAvailabilityService } from './group-availability.service';
import { GroupCheckoutService } from './group-checkout.service';
import type { PaymentGatewayRegistry } from './payment-gateway';

describe('GroupCheckoutService (unit)', () => {
  const makeService = (
    prismaOverride: Record<string, unknown>,
    gatewayOverride?: Partial<PaymentGatewayRegistry>,
  ) => {
    const prismaService = { client: prismaOverride } as unknown as PrismaService;
    const expiryService = {
      runExpiry: vi.fn().mockResolvedValue(0),
      expireStalePendingBookingsInTx: vi.fn().mockResolvedValue(0),
      expireNoShowArrivalReservationsInTx: vi.fn().mockResolvedValue(0),
    } as unknown as BookingExpiryService;
    const groupAvailability = {
      reserveGroupSlotsInTx: vi.fn().mockResolvedValue({ reservedSlotIds: [], coveredDates: [] }),
    } as unknown as GroupAvailabilityService;
    const gatewayRegistry = {
      createOrder: vi.fn().mockResolvedValue({
        providerOrderId: 'order_rzp_test_1',
        checkoutPayload: { mode: 'RAZORPAY', keyId: 'rzp_test_key', orderId: 'order_rzp_test_1' },
      }),
      ...gatewayOverride,
    } as unknown as PaymentGatewayRegistry;
    const bookingsService = {
      computeQrSignature: vi.fn().mockReturnValue('qr_sig_test'),
    } as unknown as BookingsService;
    return new GroupCheckoutService(
      prismaService,
      expiryService,
      groupAvailability,
      gatewayRegistry,
      bookingsService,
    );
  };

  it('propagates gateway unavailability cleanly when Razorpay order creation fails', async () => {
    const futureDate = new Date(Date.now() + 7 * 86_400_000);
    const service = makeService(
      {
        booking: {
          findUnique: vi.fn().mockResolvedValue(null),
          findFirst: vi.fn().mockResolvedValue(null),
        },
        groupProgramRequest: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'req-1',
            customerUserId: 'cust-1',
            farmId: 'farm-1',
            status: 'ACCEPTED',
            convertedBookingId: null,
            quotedTotalPaise: 500_000,
            quoteExpiresAt: new Date(Date.now() + 3_600_000),
            preferredStartDate: futureDate,
            preferredEndDate: futureDate,
            estimatedGuests: 10,
            farm: { farmerUserId: 'farmer-1', status: 'PUBLISHED', district: { id: 'd1', state: 'LIVE' } },
            slots: [{ id: 'gs-1', slotId: 'slot-1', farmId: 'farm-1', slotDate: futureDate }],
          }),
        },
        platformCommercialConfig: { findUnique: vi.fn().mockResolvedValue(null) },
        user: { findUnique: vi.fn().mockResolvedValue({ emailVerifiedAt: new Date(), phoneVerifiedAt: null }) },
        partnerCommercialOverride: { findUnique: vi.fn().mockResolvedValue(null) },
      },
      {
        createOrder: vi.fn().mockRejectedValue(
          new ServiceUnavailableException({ code: 'RAZORPAY_NOT_CONFIGURED', message: 'Missing keys' }),
        ),
      },
    );

    await expect(
      service.checkoutGroupProgramRequest(
        'cust-1',
        'req-1',
        { idempotencyKey: 'idem-unit-123456', provider: 'RAZORPAY' },
        {},
      ),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('rejects idempotency key belonging to another customer or another booking type', async () => {
    const serviceOtherUser = makeService({
      booking: {
        findUnique: vi.fn().mockResolvedValue({
          customerUserId: 'other-cust',
          bookingType: 'GROUP_QUOTED',
          groupProgramRequestId: 'req-1',
          payments: [],
        }),
      },
    });
    await expect(
      serviceOtherUser.checkoutGroupProgramRequest(
        'cust-1',
        'req-1',
        { idempotencyKey: 'idem-unit-123456', provider: 'SANDBOX' },
        {},
      ),
    ).rejects.toThrow(ConflictException);

    const serviceStandardBooking = makeService({
      booking: {
        findUnique: vi.fn().mockResolvedValue({
          customerUserId: 'cust-1',
          bookingType: 'STANDARD',
          groupProgramRequestId: null,
          payments: [],
        }),
      },
    });
    await expect(
      serviceStandardBooking.checkoutGroupProgramRequest(
        'cust-1',
        'req-1',
        { idempotencyKey: 'idem-unit-123456', provider: 'SANDBOX' },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects missing request or non-owner customer', async () => {
    const serviceMissing = makeService({
      booking: { findUnique: vi.fn().mockResolvedValue(null) },
      groupProgramRequest: { findUnique: vi.fn().mockResolvedValue(null) },
      platformCommercialConfig: { findUnique: vi.fn().mockResolvedValue(null) },
      user: { findUnique: vi.fn().mockResolvedValue(null) },
    });
    await expect(
      serviceMissing.checkoutGroupProgramRequest(
        'cust-1',
        'req-1',
        { idempotencyKey: 'idem-unit-123456', provider: 'SANDBOX' },
        {},
      ),
    ).rejects.toThrow(NotFoundException);

    const serviceNonOwner = makeService({
      booking: { findUnique: vi.fn().mockResolvedValue(null) },
      groupProgramRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-1',
          customerUserId: 'other-cust',
        }),
      },
      platformCommercialConfig: { findUnique: vi.fn().mockResolvedValue(null) },
      user: { findUnique: vi.fn().mockResolvedValue(null) },
    });
    await expect(
      serviceNonOwner.checkoutGroupProgramRequest(
        'cust-1',
        'req-1',
        { idempotencyKey: 'idem-unit-123456', provider: 'SANDBOX' },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
