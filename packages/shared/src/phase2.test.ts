import { describe, expect, it } from 'vitest';
import {
  BOOKING_HOLD_MINUTES,
  MAX_ACTIVE_HOLDS,
  REHOLD_COOLDOWN_MINUTES,
  calculateBookingAmounts,
  calculateRefundAmountPaise,
  formatBpsToPercentInput,
  formatPaiseToRupeesInput,
  isBookingHoldingDate,
  parsePercentToBps,
  parseQrPassInput,
  parseRupeesToPaise,
  todayInIndia,
  updateAvailabilitySlotSchema,
  updateCommercialConfigSchema,
  updateCustomerProfileSchema,
  updatePayoutStatusSchema,
  upsertUserPayoutProfileSchema,
  formatPayoutDestinationSummary,
  adminPlatformRevenueQuerySchema,
  BOOKING_TYPES,
  GROUP_QUOTE_VALIDITY_HOURS,
  checkoutGroupProgramSchema,
  computeGroupQuoteExpiry,
  enumerateDatesInRange,
  respondGroupProgramRequestSchema,
} from './phase2';
import { updateCatalogueItemSchema } from './admin-ops';
import { deleteDistrictSchema, updateDistrictSchema } from './districts';
import { cursorPaginationQuerySchema } from './pagination';

describe('Phase 2 commercial math & refund calculations', () => {
  it('computes commission and platform fees accurately with zero-percent default', () => {
    expect(
      calculateBookingAmounts({
        unitPricePaise: 50_000,
        guestCount: 3,
        commissionBps: 0,
        platformFeePaise: 0,
      })
    ).toEqual({
      daysCount: 1,
      subtotalPaise: 150_000,
      platformCommissionPaise: 0,
      taxPaise: 0,
      farmerNetPaise: 150_000,
      totalPayablePaise: 150_000,
    });

    expect(
      calculateBookingAmounts({
        unitPricePaise: 100_000,
        guestCount: 2,
        commissionBps: 1200,
        platformFeePaise: 5000,
        taxBps: 100,
      })
    ).toEqual({
      daysCount: 1,
      subtotalPaise: 200_000,
      platformCommissionPaise: 24_000,
      taxPaise: 2_000,
      farmerNetPaise: 174_000,
      totalPayablePaise: 205_000,
    });
  });

  it('computes refund amounts from snapshotted cancellation policy windows', () => {
    const base = {
      totalPayablePaise: 200_000,
      fullRefundNoticeHours: 24,
      partialRefundNoticeHours: 6,
      partialRefundBps: 5000,
    };

    expect(calculateRefundAmountPaise({ ...base, hoursUntilSlotStart: 30 })).toBe(200_000);
    expect(calculateRefundAmountPaise({ ...base, hoursUntilSlotStart: 12 })).toBe(100_000);
    expect(calculateRefundAmountPaise({ ...base, hoursUntilSlotStart: 2 })).toBe(0);
    expect(
      calculateRefundAmountPaise({
        ...base,
        hoursUntilSlotStart: 1,
        initiatedByPartnerOrAdmin: true,
      })
    ).toBe(200_000);
  });

  it('evaluates date-holding states, hold constants, and Asia/Kolkata calendar date across UTC midnight', () => {
    expect(BOOKING_HOLD_MINUTES).toBe(15);
    expect(MAX_ACTIVE_HOLDS).toBe(3);
    expect(REHOLD_COOLDOWN_MINUTES).toBe(30);

    const now = new Date('2026-12-16T10:00:00.000Z');
    const future = new Date('2026-12-16T10:15:00.000Z');
    const past = new Date('2026-12-16T09:59:59.000Z');

    expect(isBookingHoldingDate('CONFIRMED', null, now)).toBe(true);
    expect(isBookingHoldingDate('CHECKED_IN', null, now)).toBe(true);
    expect(isBookingHoldingDate('COMPLETED', null, now)).toBe(true);
    expect(isBookingHoldingDate('CANCELLED', future, now)).toBe(false);
    expect(isBookingHoldingDate('EXPIRED', future, now)).toBe(false);
    expect(isBookingHoldingDate('FAILED', future, now)).toBe(false);
    expect(isBookingHoldingDate('PENDING_PAYMENT', future, now)).toBe(true);
    expect(isBookingHoldingDate('PENDING_PAYMENT', past, now)).toBe(false);
    expect(isBookingHoldingDate('PENDING_PAYMENT', null, now)).toBe(false);

    // 2026-12-16 20:00 UTC is already 2026-12-17 01:30 IST (00:00-05:30 IST window)
    const istNextDay = new Date('2026-12-16T20:00:00.000Z');
    expect(todayInIndia(istNextDay)).toBe('2026-12-17');

    expect(
      updateCustomerProfileSchema.safeParse({ fullName: 'Meenakshi', preferredLocale: 'ta' }).success
    ).toBe(true);
    expect(
      updateCustomerProfileSchema.safeParse({ fullName: 'A', preferredLocale: 'en' }).success
    ).toBe(false);
  });

  it('parses decimal-string rupees and percentages without floating-point rounding drift', () => {
    expect(parseRupeesToPaise('19.99')).toEqual({ ok: true, value: 1999 });
    expect(parseRupeesToPaise('250')).toEqual({ ok: true, value: 25000 });
    expect(parseRupeesToPaise('10.5')).toEqual({ ok: true, value: 1050 });
    expect(parseRupeesToPaise('12.345').ok).toBe(false);
    expect(parseRupeesToPaise('-5').ok).toBe(false);
    expect(parseRupeesToPaise('abc').ok).toBe(false);
    expect(parseRupeesToPaise('5001', { maxPaise: 500_000 }).ok).toBe(false);

    expect(parsePercentToBps('5.25', { maxBps: 5000 })).toEqual({ ok: true, value: 525 });
    expect(parsePercentToBps('50', { maxBps: 5000 })).toEqual({ ok: true, value: 5000 });
    expect(parsePercentToBps('50.01', { maxBps: 5000 }).ok).toBe(false);
    expect(parsePercentToBps('5.125').ok).toBe(false);

    expect(formatPaiseToRupeesInput(1999)).toBe('19.99');
    expect(formatPaiseToRupeesInput(2500)).toBe('25');
    expect(formatBpsToPercentInput(525)).toBe('5.25');
    expect(formatBpsToPercentInput(500)).toBe('5');

    // Window ordering and required audit reason validation
    expect(
      updateCommercialConfigSchema.safeParse({
        defaultCommissionBps: 525,
        defaultPlatformFeePaise: 2500,
        fullRefundNoticeHours: 12,
        partialRefundNoticeHours: 24,
        partialRefundBps: 5000,
        reason: 'Valid reason',
      }).success
    ).toBe(false);

    expect(
      updateCommercialConfigSchema.safeParse({
        defaultCommissionBps: 525,
        defaultPlatformFeePaise: 2500,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
        reason: 'x',
      }).success
    ).toBe(false);
  });

  it('parses scanned/pasted QR pass payloads across JSON, query, and pipe/newline formats', () => {
    const sig = 'a1b2c3d4e5f6a7b8c9d0';
    expect(parseQrPassInput(`{"passCode":"QR-TTPS-101","signature":"${sig}"}`)).toEqual({
      ok: true,
      passCode: 'QR-TTPS-101',
      signature: sig,
    });
    expect(parseQrPassInput(`ttps://gate?passCode=QR-TTPS-102&signature=${sig}`)).toEqual({
      ok: true,
      passCode: 'QR-TTPS-102',
      signature: sig,
    });
    expect(parseQrPassInput(`QR-TTPS-103|${sig}`)).toEqual({
      ok: true,
      passCode: 'QR-TTPS-103',
      signature: sig,
    });
    expect(parseQrPassInput('QR-TTPS-104')).toEqual({
      ok: false,
      reason: 'MISSING_SIGNATURE',
    });
    expect(parseQrPassInput('{"foo":"bar"}')).toEqual({
      ok: false,
      reason: 'INVALID_FORMAT',
    });
    expect(parseQrPassInput('   ')).toEqual({
      ok: false,
      reason: 'EMPTY',
    });
  });

  it('validates cursor pagination query defaults and direction values', () => {
    expect(cursorPaginationQuerySchema.parse({})).toEqual({
      direction: 'next',
      limit: 25,
    });
    expect(cursorPaginationQuerySchema.parse({ cursor: 'abc123', direction: 'prev', limit: '50' })).toEqual({
      cursor: 'abc123',
      direction: 'prev',
      limit: 50,
    });
    expect(cursorPaginationQuerySchema.safeParse({ direction: 'sideways' }).success).toBe(false);
    expect(cursorPaginationQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });

  it('validates slot edit, district edit/delete, and catalogue edit schemas', () => {
    expect(updateAvailabilitySlotSchema.safeParse({}).success).toBe(false);
    expect(updateAvailabilitySlotSchema.safeParse({ totalCapacity: 12 }).success).toBe(true);
    expect(updateAvailabilitySlotSchema.safeParse({ startTime: 'bad' }).success).toBe(false);

    expect(
      updateDistrictSchema.safeParse({ nameEn: 'Erode', reason: 'Updated official name' }).success
    ).toBe(true);
    expect(updateDistrictSchema.safeParse({ reason: 'Missing fields' }).success).toBe(false);
    expect(deleteDistrictSchema.safeParse({ reason: 'no' }).success).toBe(false);
    expect(deleteDistrictSchema.safeParse({ reason: 'Unused test district' }).success).toBe(true);

    expect(updateCatalogueItemSchema.safeParse({}).success).toBe(false);
    expect(updateCatalogueItemSchema.safeParse({ code: 'Pottery Craft' }).success).toBe(false);
    expect(
      updateCatalogueItemSchema.safeParse({ code: 'pottery-craft', labelEn: 'Pottery' }).success
    ).toBe(true);

    expect(
      upsertUserPayoutProfileSchema.safeParse({
        preferredMethod: 'BANK_TRANSFER',
        accountHolderName: 'Raju Farm',
        bankName: 'Indian Bank',
        accountNumber: '123456789012',
        ifscCode: 'idib000s123',
        panNumber: 'abcde1234f',
      }).success
    ).toBe(true);
    expect(
      upsertUserPayoutProfileSchema.safeParse({
        preferredMethod: 'BANK_TRANSFER',
        accountHolderName: 'Raju Farm',
      }).success
    ).toBe(false);
    expect(
      upsertUserPayoutProfileSchema.safeParse({
        preferredMethod: 'UPI',
        accountHolderName: 'Raju Farm',
        upiId: 'raju@okicici',
      }).success
    ).toBe(true);
    expect(
      formatPayoutDestinationSummary({
        preferredMethod: 'BANK_TRANSFER',
        accountHolderName: 'Raju Farm',
        bankName: 'SBI',
        accountNumber: '987654321012',
        ifscCode: 'SBIN0001234',
      })
    ).toBe('SBI ••••1012 (SBIN0001234)');

    expect(
      updatePayoutStatusSchema.safeParse({
        status: 'APPROVED',
        deductionPaise: 5000,
      }).success
    ).toBe(false);
    expect(
      updatePayoutStatusSchema.safeParse({
        status: 'APPROVED',
        deductionPaise: 5000,
        deductionReason: 'TDS and arrival commission adjustment',
      }).success
    ).toBe(true);

    expect(adminPlatformRevenueQuerySchema.parse({})).toEqual({
      dateField: 'BOOKED_AT',
      direction: 'next',
      limit: 20,
    });
    expect(
      adminPlatformRevenueQuerySchema.safeParse({
        dateField: 'VISIT_DATE',
        fromDate: '2026-12-20',
        toDate: '2026-12-10',
      }).success
    ).toBe(false);
    expect(
      adminPlatformRevenueQuerySchema.safeParse({
        dateField: 'VISIT_DATE',
        partnerType: 'INDEPENDENT',
        fromDate: '2026-12-01',
        toDate: '2026-12-18',
      }).success
    ).toBe(true);
  });

  it('computes 72h group quote expiry and enumerates multi-day date ranges', () => {
    expect(GROUP_QUOTE_VALIDITY_HOURS).toBe(72);
    expect(BOOKING_TYPES).toEqual(['STANDARD', 'GROUP_QUOTED']);

    const issuedAt = new Date('2026-12-18T10:00:00.000Z');
    expect(computeGroupQuoteExpiry(issuedAt).toISOString()).toBe('2026-12-21T10:00:00.000Z');

    expect(enumerateDatesInRange('2026-12-20', '2026-12-20')).toEqual(['2026-12-20']);
    expect(enumerateDatesInRange('2026-12-20', '2026-12-22')).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
    expect(enumerateDatesInRange('2026-12-22', '2026-12-20')).toEqual([]);
  });

  it('rejects missing slotIds on QUOTE and rejects client-supplied quoteExpiresAt or booking prices', () => {
    const validUuid = '11111111-1111-4111-8111-111111111111';
    expect(
      respondGroupProgramRequestSchema.safeParse({
        decision: 'QUOTE',
        quotedTotalPaise: 50_000,
      }).success,
    ).toBe(false);

    expect(
      respondGroupProgramRequestSchema.safeParse({
        decision: 'QUOTE',
        quotedTotalPaise: 50_000,
        slotIds: [validUuid],
        quoteExpiresAt: '2099-01-01T00:00:00.000Z',
      }).success,
    ).toBe(false);

    expect(
      respondGroupProgramRequestSchema.safeParse({
        decision: 'QUOTE',
        quotedTotalPaise: 50_000,
        slotIds: [validUuid],
      }).success,
    ).toBe(true);

    expect(
      checkoutGroupProgramSchema.safeParse({
        idempotencyKey: 'idem-test-123456',
        totalPayablePaise: 100,
      }).success,
    ).toBe(false);
  });
});
