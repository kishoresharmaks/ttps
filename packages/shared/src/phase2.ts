import { z } from 'zod';
import { cursorPaginationQueryFields } from './pagination';

export const BOOKING_STATUSES = [
  'PENDING_PAYMENT',
  'ARRIVAL_RESERVED',
  'CONFIRMED',
  'CHECKED_IN',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'FAILED',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_HOLD_MINUTES = 15 as const;
export const MAX_ACTIVE_HOLDS = 3 as const;
export const REHOLD_COOLDOWN_MINUTES = 30 as const;
export const GROUP_QUOTE_VALIDITY_HOURS = 72 as const;

export const BOOKING_TYPES = ['STANDARD', 'GROUP_QUOTED'] as const;
export type BookingType = (typeof BOOKING_TYPES)[number];

export function computeGroupQuoteExpiry(issuedAt: Date = new Date()): Date {
  return new Date(issuedAt.getTime() + GROUP_QUOTE_VALIDITY_HOURS * 3_600_000);
}

export function enumerateDatesInRange(startIso: string, endIso: string): string[] {
  const start = new Date(`${startIso.slice(0, 10)}T00:00:00.000Z`);
  const end = new Date(`${endIso.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) {
    return [];
  }
  const dates: string[] = [];
  for (let ms = start.getTime(); ms <= end.getTime(); ms += 86_400_000) {
    dates.push(new Date(ms).toISOString().slice(0, 10));
  }
  return dates;
}

export const updateCustomerProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  preferredLocale: z.enum(['en', 'ta']),
});

export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function isBookingHoldingDate(
  status: BookingStatus,
  expiresAt: Date | string | null | undefined,
  now: Date = new Date()
): boolean {
  if (status === 'CONFIRMED' || status === 'CHECKED_IN' || status === 'COMPLETED') {
    return true;
  }
  if (status === 'PENDING_PAYMENT') {
    if (!expiresAt) return false;
    const expiryMs = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime();
    return Number.isFinite(expiryMs) && expiryMs > now.getTime();
  }
  if (status === 'ARRIVAL_RESERVED') return true;
  return false;
}

export const PAYMENT_PROVIDERS = ['SANDBOX', 'RAZORPAY', 'OFFLINE'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const updateCommercialConfigSchema = z
  .object({
    defaultCommissionBps: z.number().int().min(0).max(5000),
    defaultPayoutTaxBps: z.number().int().min(0).max(2000).default(0),
    defaultPlatformFeePaise: z.number().int().min(0).max(500_000),
    fullRefundNoticeHours: z.number().int().min(0).max(720),
    partialRefundNoticeHours: z.number().int().min(0).max(720),
    partialRefundBps: z.number().int().min(0).max(10_000),
    reason: z.string().trim().min(3).max(500),
  })
  .refine((v) => v.partialRefundNoticeHours <= v.fullRefundNoticeHours, {
    message: 'Partial refund notice hours cannot exceed full refund notice hours',
  });

export const updatePlatformFeatureConfigSchema = z.object({
  smsOtpEnabled: z.boolean().optional(),
  payOnArrivalEnabled: z.boolean().optional(),
  payOnArrivalMaxActivePerCustomer: z.number().int().min(1).max(10).optional(),
  loyaltyPointsPer100Inr: z.number().int().min(0).max(100_000).optional(),
  reason: z.string().trim().min(3).max(500),
}).refine(
  ({ smsOtpEnabled, payOnArrivalEnabled, payOnArrivalMaxActivePerCustomer, loyaltyPointsPer100Inr }) =>
    smsOtpEnabled !== undefined || payOnArrivalEnabled !== undefined ||
    payOnArrivalMaxActivePerCustomer !== undefined || loyaltyPointsPer100Inr !== undefined,
  { message: 'At least one platform feature setting must be provided' }
);

export const experienceCategories = [
  'FARM_VISIT', 'PATTI_SAMAYAL', 'FARM_STAY', 'WORK_AT_FARM',
  'NATURAL_LIVING', 'GROUP_PROGRAM', 'SEASONAL',
] as const;
export type ExperienceCategory = (typeof experienceCategories)[number];

export const upsertPartnerCommercialOverrideSchema = z.object({
  commissionBps: z.number().int().min(0).max(5000),
  platformFeePaise: z.number().int().min(0).max(500_000).default(0),
  notes: z.string().trim().max(500).optional(),
  reason: z.string().trim().min(3).max(500),
});

export const deletePartnerCommercialOverrideSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const createExperienceSchema = z
  .object({
    titleEn: z.string().trim().min(2).max(160),
    titleTa: z.string().trim().max(160).optional(),
    descriptionEn: z.string().trim().max(2000).optional(),
    descriptionTa: z.string().trim().max(2000).optional(),
    pricePerPersonPaise: z.number().int().positive().max(10_000_000),
    durationMinutes: z.number().int().min(15).max(1440).default(120),
    minGuests: z.number().int().min(1).max(500).default(1),
    maxGuests: z.number().int().min(1).max(500).default(20),
    category: z.enum(experienceCategories).default('FARM_VISIT'),
    durationDays: z.number().int().min(1).max(365).default(1),
    validFrom: z.string().date().optional(),
    validTo: z.string().date().optional(),
    seasonalNotes: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.maxGuests >= v.minGuests, {
    message: 'Max guests must be greater than or equal to min guests',
  })
  .refine((v) => !v.validFrom || !v.validTo || v.validTo >= v.validFrom, {
    message: 'Experience end date must be on or after its start date',
  });

export const updateExperienceSchema = z.object({
  titleEn: z.string().trim().min(2).max(160).optional(),
  titleTa: z.string().trim().max(160).nullable().optional(),
  descriptionEn: z.string().trim().max(2000).nullable().optional(),
  descriptionTa: z.string().trim().max(2000).nullable().optional(),
  pricePerPersonPaise: z.number().int().positive().max(10_000_000).optional(),
  durationMinutes: z.number().int().min(15).max(1440).optional(),
  minGuests: z.number().int().min(1).max(500).optional(),
  maxGuests: z.number().int().min(1).max(500).optional(),
  isActive: z.boolean().optional(),
  category: z.enum(experienceCategories).optional(),
  durationDays: z.number().int().min(1).max(365).optional(),
  validFrom: z.string().date().nullable().optional(),
  validTo: z.string().date().nullable().optional(),
  seasonalNotes: z.string().trim().max(1000).nullable().optional(),
});

export const createAvailabilitySlotSchema = z
  .object({
    experienceId: z.string().uuid(),
    slotDate: z.string().date(),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour format'),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour format'),
    totalCapacity: z.number().int().positive().max(10_000),
  })
  .refine((v) => v.endTime > v.startTime, {
    message: 'Slot end time must be after start time',
  });

export const createBulkAvailabilitySlotsSchema = z.object({
  experienceId: z.string().uuid(),
  fromDate: z.string().date(),
  toDate: z.string().date(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  totalCapacity: z.number().int().positive().max(10_000),
}).refine(v => v.toDate >= v.fromDate, { message: 'End date must be on or after start date' })
  .refine(v => v.endTime > v.startTime, { message: 'End time must be after start time' })
  .refine(v => (new Date(`${v.toDate}T00:00:00Z`).getTime() - new Date(`${v.fromDate}T00:00:00Z`).getTime()) / 86_400_000 <= 90, { message: 'Bulk generation is limited to a 90-day window' });

export const updateSlotStatusSchema = z.object({
  status: z.enum(['OPEN', 'PAUSED', 'CANCELLED']),
});

export const updateAvailabilitySlotSchema = z
  .object({
    experienceId: z.string().uuid().optional(),
    slotDate: z.string().date().optional(),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour format').optional(),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour format').optional(),
    totalCapacity: z.number().int().positive().max(10_000).optional(),
  })
  .refine(
    (v) =>
      v.experienceId !== undefined ||
      v.slotDate !== undefined ||
      v.startTime !== undefined ||
      v.endTime !== undefined ||
      v.totalCapacity !== undefined,
    { message: 'At least one slot field must be provided' }
  );

export const createBookingSchema = z.object({
  farmId: z.string().uuid(),
  experienceId: z.string().uuid(),
  slotId: z.string().uuid(),
  slotIds: z.array(z.string().uuid()).min(1).max(30).optional(),
  guestCount: z.number().int().positive().max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
  provider: z.enum(PAYMENT_PROVIDERS).default('SANDBOX'),
  guestNotes: z.string().trim().max(1000).optional(),
});

export const collectArrivalPaymentSchema = z.object({
  amountPaise: z.number().int().positive().max(100_000_000),
  method: z.enum(['CASH', 'FARM_UPI']),
  receiptReference: z.string().trim().min(3).max(120),
  reason: z.string().trim().min(3).max(500),
});

export const settleCommissionReceivableSchema = z.object({
  settlementReference: z.string().trim().min(3).max(120),
  reason: z.string().trim().min(3).max(500),
});

export const createGroupProgramRequestSchema = z.object({
  farmId: z.string().uuid(),
  programType: z.enum(['SCHOOL', 'CORPORATE', 'COMMUNITY']),
  preferredStartDate: z.string().date(),
  preferredEndDate: z.string().date(),
  estimatedGuests: z.number().int().positive().max(5000),
  requirements: z.string().trim().max(2000).optional(),
}).refine((v) => v.preferredEndDate >= v.preferredStartDate, {
  message: 'Preferred end date must be on or after start date',
});

export const respondGroupProgramRequestSchema = z
  .object({
    decision: z.enum(['QUOTE', 'DECLINE']),
    quotedTotalPaise: z.number().int().positive().max(100_000_000).optional(),
    slotIds: z.array(z.string().uuid()).min(1).max(60).optional(),
    hostNotes: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine((v) => v.decision !== 'QUOTE' || v.quotedTotalPaise !== undefined, {
    message: 'A quoted total is required when sending a quote',
  })
  .refine((v) => v.decision !== 'QUOTE' || (v.slotIds?.length ?? 0) > 0, {
    message: 'At least one availability slot must be selected when sending a quote',
  });

export const declineGroupProgramRequestSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const checkoutGroupProgramSchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(120),
    provider: z.enum(PAYMENT_PROVIDERS).default('SANDBOX'),
    guestNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const createCustomerTripSchema = z.object({
  title: z.string().trim().min(2).max(120),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
  notes: z.string().trim().max(2000).optional(),
}).refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
  message: 'Trip end date must be on or after its start date',
});

export const addCustomerTripStopSchema = z.object({
  farmId: z.string().uuid(),
  plannedDate: z.string().date().optional(),
  experienceId: z.string().uuid().optional(),
});

export const reorderCustomerTripStopsSchema = z.object({
  stopIds: z.array(z.string().uuid()).min(1).max(100),
});

export const confirmSandboxPaymentSchema = z.object({
  outcome: z.enum(['CAPTURED', 'FAILED']).default('CAPTURED'),
});

export const verifyRazorpayPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().min(4).max(120),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(16).max(256),
});

export const reconcileOfflinePaymentSchema = z.object({
  receiptReference: z.string().trim().min(3).max(120),
  amountPaise: z.number().int().positive().max(100_000_000),
  currency: z.literal('INR').default('INR'),
  receivedAt: z.string().datetime(),
  reason: z.string().trim().min(3).max(500),
});

export const paymentWebhookSchema = z
  .object({
    event: z.string().trim().min(1).max(120),
    orderId: z.string().trim().min(1).max(120).optional(),
    paymentId: z.string().trim().min(1).max(120).optional(),
    payload: z
      .object({
        payment: z
          .object({
            entity: z
              .object({
                id: z.string().optional(),
                order_id: z.string().optional(),
                status: z.string().optional(),
                amount: z.number().int().optional(),
                currency: z.string().optional(),
              })
              .passthrough()
              .optional(),
          })
          .passthrough()
          .optional(),
        refund: z
          .object({
            entity: z
              .object({
                id: z.string().optional(),
                payment_id: z.string().optional(),
                status: z.string().optional(),
                amount: z.number().int().optional(),
              })
              .passthrough()
              .optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const qrPassActionSchema = z.object({
  passCode: z.string().trim().min(6).max(120),
  signature: z.string().trim().min(16).max(256),
});

export const createBookingReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});

export const processRefundSchema = z
  .object({
    decision: z.enum(['PROCESSED', 'REJECTED']),
    amountPaise: z.number().int().positive().max(100_000_000).optional(),
    manualRefundReference: z.string().trim().min(3).max(120).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (v) => v.decision !== 'REJECTED' || (typeof v.reason === 'string' && v.reason.trim().length >= 3),
    { message: 'Reason is required when rejecting a refund' }
  );

export const createManualRefundSchema = z.object({
  amountPaise: z.number().int().positive().max(100_000_000),
  reason: z.string().trim().min(3).max(500),
});

export const createPayoutSchema = z.object({
  partnerUserId: z.string().uuid(),
  referenceNote: z.string().trim().max(500).optional(),
});

export const PAYOUT_SETTLEMENT_METHODS = ['MANUAL_BANK_TRANSFER', 'UPI', 'TEST_SANDBOX'] as const;
export type PayoutSettlementMethod = (typeof PAYOUT_SETTLEMENT_METHODS)[number];

export const PAYOUT_PROFILE_METHODS = ['BANK_TRANSFER', 'UPI'] as const;
export type PayoutProfileMethod = (typeof PAYOUT_PROFILE_METHODS)[number];

export const upsertUserPayoutProfileSchema = z
  .object({
    preferredMethod: z.enum(PAYOUT_PROFILE_METHODS),
    accountHolderName: z.string().trim().min(2, 'Account holder name is required').max(120),
    bankName: z.string().trim().max(120).nullable().optional(),
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{9,18}$/, 'Bank account number must be 9 to 18 digits')
      .nullable()
      .optional(),
    ifscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC code must be 11 characters (e.g. HDFC0001234)')
      .nullable()
      .optional(),
    upiId: z
      .string()
      .trim()
      .regex(/^[\w.-]{2,}@[a-zA-Z0-9.-]{2,}$/, 'Enter a valid UPI ID (e.g. farmname@upi)')
      .nullable()
      .optional(),
    panNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'PAN must match standard 10-character format (e.g. ABCDE1234F)')
      .nullable()
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.preferredMethod === 'BANK_TRANSFER') {
      if (!v.bankName || v.bankName.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bankName'],
          message: 'Bank name is required for Bank Transfer payouts',
        });
      }
      if (!v.accountNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['accountNumber'],
          message: 'Bank account number is required for Bank Transfer payouts',
        });
      }
      if (!v.ifscCode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ifscCode'],
          message: 'IFSC code is required for Bank Transfer payouts',
        });
      }
    }
    if (v.preferredMethod === 'UPI' && !v.upiId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['upiId'],
        message: 'UPI ID is required for UPI payouts',
      });
    }
  });

export function maskAccountNumber(accountNumber: string | null | undefined): string | null {
  if (!accountNumber) return null;
  const trimmed = accountNumber.trim();
  if (trimmed.length <= 4) return trimmed;
  return `••••${trimmed.slice(-4)}`;
}

export function formatPayoutDestinationSummary(profile: {
  preferredMethod: string;
  accountHolderName: string;
  bankName?: string | null;
  accountNumber?: string | null;
  ifscCode?: string | null;
  upiId?: string | null;
}): string {
  if (profile.preferredMethod === 'UPI' && profile.upiId) {
    return `UPI: ${profile.upiId} (${profile.accountHolderName})`;
  }
  const masked = maskAccountNumber(profile.accountNumber) ?? 'Bank Account';
  return `${profile.bankName || 'Bank'} ${masked}${profile.ifscCode ? ` (${profile.ifscCode})` : ''}`;
}

export const requestOwnerPayoutSchema = z.object({
  referenceNote: z.string().trim().max(300).optional(),
});

export const ownerRevenueQuerySchema = z
  .object({
    farmId: z.string().uuid().optional(),
    partnerType: z.enum(['FRANCHISE', 'INDEPENDENT']).optional(),
    fromDate: z.string().date().optional(),
    toDate: z.string().date().optional(),
    ...cursorPaginationQueryFields(20, 100),
  })
  .refine((v) => !v.fromDate || !v.toDate || v.toDate >= v.fromDate, {
    message: 'toDate must be on or after fromDate',
  });

export const ADMIN_REVENUE_DATE_FIELDS = ['BOOKED_AT', 'VISIT_DATE'] as const;
export type AdminRevenueDateField = (typeof ADMIN_REVENUE_DATE_FIELDS)[number];

export const adminPartnerFinanceDetailQuerySchema = z
  .object({
    fromDate: z.string().date().optional(),
    toDate: z.string().date().optional(),
    ...cursorPaginationQueryFields(20, 100),
  })
  .refine((v) => !v.fromDate || !v.toDate || v.toDate >= v.fromDate, {
    message: 'toDate must be on or after fromDate',
  });

export const adminPlatformRevenueQuerySchema = z
  .object({
    dateField: z.enum(ADMIN_REVENUE_DATE_FIELDS).default('BOOKED_AT'),
    fromDate: z.string().date().optional(),
    toDate: z.string().date().optional(),
    districtId: z.string().uuid().optional(),
    partnerType: z.enum(['NONE', 'FRANCHISE', 'INDEPENDENT']).optional(),
    provider: z.enum(PAYMENT_PROVIDERS).optional(),
    status: z.enum(BOOKING_STATUSES).optional(),
    search: z.string().trim().max(120).optional(),
    ...cursorPaginationQueryFields(20, 100),
  })
  .refine((v) => !v.fromDate || !v.toDate || v.toDate >= v.fromDate, {
    message: 'toDate must be on or after fromDate',
  });

export const updatePayoutStatusSchema = z
  .object({
    status: z.enum(['APPROVED', 'PAID', 'HELD', 'FAILED']),
    referenceNote: z.string().trim().max(500).optional(),
    settlementMethod: z.enum(PAYOUT_SETTLEMENT_METHODS).optional(),
    settlementReference: z.string().trim().min(4).max(120).optional(),
    deductionPaise: z.number().int().min(0).max(100_000_000).optional(),
    deductionReason: z.string().trim().max(500).optional(),
    offsetReceivableIds: z.array(z.string().uuid()).max(50).optional(),
  })
  .refine(
    (v) =>
      v.status !== 'PAID' ||
      (Boolean(v.settlementMethod) && Boolean(v.settlementReference && v.settlementReference.length >= 4)),
    { message: 'Settlement method and reference are required before marking a payout PAID' }
  )
  .refine(
    (v) =>
      ((v.deductionPaise ?? 0) === 0 && (!v.offsetReceivableIds || v.offsetReceivableIds.length === 0)) ||
      (typeof v.deductionReason === 'string' && v.deductionReason.trim().length >= 3),
    { message: 'Enter an audit reason (min 3 characters) when applying deductions or commission offsets' }
  );

export const delegateAdminPermissionSchema = z.object({
  permissionKey: z.enum(['finance.read', 'finance.refund', 'finance.payout', 'commercial.manage']),
  enabled: z.boolean(),
  reason: z.string().trim().min(3).max(500),
});

export const PAYMENT_STATUSES = ['CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED'] as const;
export type PaymentStatusCode = (typeof PAYMENT_STATUSES)[number];

export const REFUND_STATUSES = ['REQUESTED', 'APPROVED', 'PROCESSED', 'FAILED', 'REJECTED'] as const;
export type RefundStatusCode = (typeof REFUND_STATUSES)[number];

export const PAYOUT_STATUSES = ['PENDING', 'APPROVED', 'PAID', 'HELD', 'FAILED'] as const;
export type PayoutStatusCode = (typeof PAYOUT_STATUSES)[number];

export const adminFinancePaymentsQuerySchema = z.object({
  provider: z.enum(PAYMENT_PROVIDERS).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  bookingStatus: z.enum(BOOKING_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const adminFinanceRefundsQuerySchema = z.object({
  status: z.enum(REFUND_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const adminFinancePayoutsQuerySchema = z.object({
  status: z.enum(PAYOUT_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const adminFinanceReceivablesQuerySchema = z.object({
  status: z.enum(['OUTSTANDING', 'SETTLED']).optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const adminFinanceSearchPageQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const customerBookingsQuerySchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const ownerBookingsQuerySchema = z
  .object({
    farmId: z.string().uuid().optional(),
    status: z.enum(BOOKING_STATUSES).optional(),
    search: z.string().trim().max(120).optional(),
    fromDate: z.string().date().optional(),
    toDate: z.string().date().optional(),
    ...cursorPaginationQueryFields(20, 100),
  })
  .refine((v) => !v.fromDate || !v.toDate || v.toDate >= v.fromDate, {
    message: 'toDate must be on or after fromDate',
  });

export const opsQrBookingsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  scope: z.enum(['today', 'active']).default('active'),
  farmId: z.string().uuid().optional(),
  ...cursorPaginationQueryFields(10, 50),
});

export type QrPassParseResult =
  | { ok: true; passCode: string; signature: string }
  | { ok: false; reason: 'EMPTY' | 'MISSING_SIGNATURE' | 'INVALID_FORMAT' };

export function parseQrPassInput(raw: string): QrPassParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: 'EMPTY' };
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        const passCode = typeof record['passCode'] === 'string' ? record['passCode'].trim() : '';
        const signature = typeof record['signature'] === 'string' ? record['signature'].trim() : '';
        if (passCode.length >= 6 && signature.length >= 16) {
          return { ok: true, passCode, signature };
        }
        return { ok: false, reason: passCode.length >= 6 ? 'MISSING_SIGNATURE' : 'INVALID_FORMAT' };
      }
      return { ok: false, reason: 'INVALID_FORMAT' };
    } catch {
      return { ok: false, reason: 'INVALID_FORMAT' };
    }
  }

  if (trimmed.includes('passCode=') && trimmed.includes('signature=')) {
    const queryPart = trimmed.includes('?') ? trimmed.slice(trimmed.indexOf('?') + 1) : trimmed;
    const pairs = queryPart.split('&');
    let passCode = '';
    let signature = '';
    for (const pair of pairs) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx <= 0) continue;
      const k = pair.slice(0, eqIdx).trim();
      const rawVal = pair.slice(eqIdx + 1).trim();
      let decoded = rawVal;
      try {
        decoded = decodeURIComponent(rawVal.replace(/\+/g, ' '));
      } catch {
        decoded = rawVal;
      }
      if (k === 'passCode') passCode = decoded.trim();
      if (k === 'signature') signature = decoded.trim();
    }
    if (passCode.length >= 6 && signature.length >= 16) {
      return { ok: true, passCode, signature };
    }
    return { ok: false, reason: passCode.length >= 6 ? 'MISSING_SIGNATURE' : 'INVALID_FORMAT' };
  }

  const parts = trimmed.split(/\r?\n|\|/).map((s) => s.trim()).filter(Boolean);
  const first = parts[0] ?? '';
  const second = parts[1] ?? '';
  if (parts.length === 2 && first.length >= 6 && second.length >= 16) {
    return { ok: true, passCode: first, signature: second };
  }
  if (parts.length === 1 && /^[A-Za-z0-9_-]{6,120}$/.test(first)) {
    return { ok: false, reason: 'MISSING_SIGNATURE' };
  }

  return { ok: false, reason: 'INVALID_FORMAT' };
}

export type DecimalParseResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

function parseDecimalScaledInt(
  raw: string,
  fieldLabel: string,
  minScaled: number,
  maxScaled: number,
): DecimalParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: `${fieldLabel} is required` };
  }
  const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    return { ok: false, error: `${fieldLabel} must be a non-negative number (for example 10 or 5.25)` };
  }
  const wholePart = match[1] ?? '0';
  const fracPart = match[2] ?? '';
  if (fracPart.length > 2) {
    return {
      ok: false,
      error: `${fieldLabel} can have at most 2 decimal places`,
    };
  }
  const whole = Number.parseInt(wholePart, 10);
  const cents = Number.parseInt(fracPart.padEnd(2, '0'), 10);
  const scaled = whole * 100 + cents;
  if (!Number.isSafeInteger(scaled)) {
    return { ok: false, error: `${fieldLabel} is too large` };
  }
  if (scaled < minScaled || scaled > maxScaled) {
    return {
      ok: false,
      error: `${fieldLabel} must be between ${formatScaledDecimal(minScaled)} and ${formatScaledDecimal(maxScaled)}`,
    };
  }
  return { ok: true, value: scaled };
}

function formatScaledDecimal(scaled: number, trimTrailingZeros = false): string {
  const sign = scaled < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(scaled));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  if (trimTrailingZeros) {
    const trimmedFrac = frac.replace(/0+$/, '');
    return trimmedFrac ? `${sign}${whole}.${trimmedFrac}` : `${sign}${whole}`;
  }
  return `${sign}${whole}.${frac}`;
}

export function parseRupeesToPaise(
  raw: string,
  bounds: { minPaise?: number; maxPaise?: number; label?: string } = {},
): DecimalParseResult {
  return parseDecimalScaledInt(
    raw,
    bounds.label ?? 'Amount (₹)',
    bounds.minPaise ?? 0,
    bounds.maxPaise ?? 100_000_000,
  );
}

export function parsePercentToBps(
  raw: string,
  bounds: { minBps?: number; maxBps?: number; label?: string } = {},
): DecimalParseResult {
  return parseDecimalScaledInt(
    raw,
    bounds.label ?? 'Percentage (%)',
    bounds.minBps ?? 0,
    bounds.maxBps ?? 10_000,
  );
}

export function formatPaiseToRupeesInput(paise: number): string {
  return formatScaledDecimal(paise, paise % 100 === 0);
}

export function formatBpsToPercentInput(bps: number): string {
  return formatScaledDecimal(bps, true);
}

export function calculateBookingAmounts(input: {
  unitPricePaise: number;
  guestCount: number;
  daysCount?: number;
  commissionBps: number;
  platformFeePaise: number;
  taxBps?: number;
}) {
  const days = Math.max(1, Math.floor(input.daysCount ?? 1));
  const subtotalPaise = input.unitPricePaise * input.guestCount * days;
  const platformCommissionPaise = Math.round((subtotalPaise * input.commissionBps) / 10_000);
  const taxPaise = Math.round((subtotalPaise * (input.taxBps ?? 0)) / 10_000);
  const farmerNetPaise = Math.max(0, subtotalPaise - platformCommissionPaise - taxPaise);
  const totalPayablePaise = subtotalPaise + input.platformFeePaise;
  return {
    daysCount: days,
    subtotalPaise,
    platformCommissionPaise,
    taxPaise,
    farmerNetPaise,
    totalPayablePaise,
  };
}

export function calculateRefundAmountPaise(input: {
  totalPayablePaise: number;
  hoursUntilSlotStart: number;
  fullRefundNoticeHours: number;
  partialRefundNoticeHours: number;
  partialRefundBps: number;
  initiatedByPartnerOrAdmin?: boolean;
}): number {
  if (input.initiatedByPartnerOrAdmin) {
    return input.totalPayablePaise;
  }
  if (input.hoursUntilSlotStart >= input.fullRefundNoticeHours) {
    return input.totalPayablePaise;
  }
  if (input.hoursUntilSlotStart >= input.partialRefundNoticeHours) {
    return Math.round((input.totalPayablePaise * input.partialRefundBps) / 10_000);
  }
  return 0;
}

export type UpdateCommercialConfigRequest = z.infer<typeof updateCommercialConfigSchema>;
export type UpdatePlatformFeatureConfigRequest = z.infer<typeof updatePlatformFeatureConfigSchema>;
export type UpsertPartnerCommercialOverrideRequest = z.infer<
  typeof upsertPartnerCommercialOverrideSchema
>;
export type DeletePartnerCommercialOverrideRequest = z.infer<
  typeof deletePartnerCommercialOverrideSchema
>;
export type AdminFinancePaymentsQuery = z.infer<typeof adminFinancePaymentsQuerySchema>;
export type AdminFinanceRefundsQuery = z.infer<typeof adminFinanceRefundsQuerySchema>;
export type AdminFinancePayoutsQuery = z.infer<typeof adminFinancePayoutsQuerySchema>;
export type AdminFinanceReceivablesQuery = z.infer<typeof adminFinanceReceivablesQuerySchema>;
export type AdminFinanceSearchPageQuery = z.infer<typeof adminFinanceSearchPageQuerySchema>;
export type CustomerBookingsQuery = z.infer<typeof customerBookingsQuerySchema>;
export type OwnerBookingsQuery = z.infer<typeof ownerBookingsQuerySchema>;
export type OpsQrBookingsQuery = z.infer<typeof opsQrBookingsQuerySchema>;
export type CreateExperienceRequest = z.infer<typeof createExperienceSchema>;
export type UpdateExperienceRequest = z.infer<typeof updateExperienceSchema>;
export type CollectArrivalPaymentRequest = z.infer<typeof collectArrivalPaymentSchema>;
export type SettleCommissionReceivableRequest = z.infer<typeof settleCommissionReceivableSchema>;
export type CreateGroupProgramRequest = z.infer<typeof createGroupProgramRequestSchema>;
export type RespondGroupProgramRequest = z.infer<typeof respondGroupProgramRequestSchema>;
export type DeclineGroupProgramRequest = z.infer<typeof declineGroupProgramRequestSchema>;
export type CheckoutGroupProgramRequest = z.infer<typeof checkoutGroupProgramSchema>;
export type CreateCustomerTripRequest = z.infer<typeof createCustomerTripSchema>;
export type AddCustomerTripStopRequest = z.infer<typeof addCustomerTripStopSchema>;
export type CreateAvailabilitySlotRequest = z.infer<typeof createAvailabilitySlotSchema>;
export type CreateBulkAvailabilitySlotsRequest = z.infer<typeof createBulkAvailabilitySlotsSchema>;
export type UpdateAvailabilitySlotRequest = z.infer<typeof updateAvailabilitySlotSchema>;
export type UpdateSlotStatusRequest = z.infer<typeof updateSlotStatusSchema>;
export type CreateBookingRequest = z.infer<typeof createBookingSchema>;
export type ConfirmSandboxPaymentRequest = z.infer<typeof confirmSandboxPaymentSchema>;
export type VerifyRazorpayPaymentRequest = z.infer<typeof verifyRazorpayPaymentSchema>;
export type ReconcileOfflinePaymentRequest = z.infer<typeof reconcileOfflinePaymentSchema>;
export type PaymentWebhookPayload = z.infer<typeof paymentWebhookSchema>;
export type CreateManualRefundRequest = z.infer<typeof createManualRefundSchema>;
export type CancelBookingRequest = z.infer<typeof cancelBookingSchema>;
export type QrPassActionRequest = z.infer<typeof qrPassActionSchema>;
export type CreateBookingReviewRequest = z.infer<typeof createBookingReviewSchema>;
export type ProcessRefundRequest = z.infer<typeof processRefundSchema>;
export type CreatePayoutRequest = z.infer<typeof createPayoutSchema>;
export type UpdatePayoutStatusRequest = z.infer<typeof updatePayoutStatusSchema>;
export type UpsertUserPayoutProfileRequest = z.infer<typeof upsertUserPayoutProfileSchema>;
export type RequestOwnerPayoutRequest = z.infer<typeof requestOwnerPayoutSchema>;
export type OwnerRevenueQuery = z.infer<typeof ownerRevenueQuerySchema>;
export type AdminPartnerFinanceDetailQuery = z.infer<typeof adminPartnerFinanceDetailQuerySchema>;
export type AdminPlatformRevenueQuery = z.infer<typeof adminPlatformRevenueQuerySchema>;
export type DelegateAdminPermissionRequest = z.infer<typeof delegateAdminPermissionSchema>;
export type UpdateCustomerProfileRequest = z.infer<typeof updateCustomerProfileSchema>;
