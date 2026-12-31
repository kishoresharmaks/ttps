import { z } from 'zod';
import { FARM_STATUSES } from './farms';
import { cursorPaginationQueryFields } from './pagination';
import { BOOKING_STATUSES } from './phase2';
import { USER_ROLES } from './roles';

export const opsFarmQueueQuerySchema = z.object({
  status: z.enum(FARM_STATUSES).optional(),
  districtId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const opsStartReviewSchema = z.object({
  evidenceNotes: z.string().trim().max(2000).optional(),
});

export const opsReasonDecisionSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
  evidenceNotes: z.string().trim().max(2000).optional(),
});

export const opsOptionalReasonDecisionSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
  evidenceNotes: z.string().trim().max(2000).optional(),
});

export const moderateFarmMediaSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((data) => data.status !== 'REJECTED' || Boolean(data.reason && data.reason.length >= 3), {
    message: 'A reason is required when rejecting media',
  });

export const REVISION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export const adminRevisionsQuerySchema = z.object({
  status: z.enum(REVISION_STATUSES).optional(),
  districtId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(20, 100),
});

export const reviewFarmRevisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => data.decision !== 'REJECTED' || Boolean(data.reason && data.reason.length >= 3),
    {
      message: 'A reason is required when rejecting a revision',
    }
  );

export const respondToFarmRevisionSchema = z.object({
  decision: z.enum(['ACCEPT', 'DECLINE']),
  reason: z.string().trim().max(500).optional(),
});

export const delegateFarmApproveSchema = z.object({
  enabled: z.boolean(),
});

export const STAFF_DELEGATABLE_PERMISSIONS = [
  'farm.approve',
  'farm.suspend',
  'dddp.assign',
  'dddp.reassign',
] as const;
export type StaffDelegatablePermission = (typeof STAFF_DELEGATABLE_PERMISSIONS)[number];

export const delegateStaffPermissionSchema = z.object({
  permissionKey: z.enum(STAFF_DELEGATABLE_PERMISSIONS),
  enabled: z.boolean(),
});

export const auditLogQuerySchema = z.object({
  targetType: z.string().trim().max(64).optional(),
  targetId: z.string().trim().max(120).optional(),
  action: z.string().trim().max(80).optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  ...cursorPaginationQueryFields(25, 100),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  message: 'Audit start date (from) must be on or before end date (to)',
});

export const farmerCapacityRequestSchema = z.object({
  suggestedCapacity: z.number().int().positive().max(10000),
  reason: z.string().trim().max(1000).optional(),
});

export const adminCapacityDecisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    approvedCapacity: z.number().int().positive().max(10000).optional(),
    reason: z.string().trim().max(1000).optional(),
  })
  .refine(
    (data) =>
      data.decision === 'REJECTED' ||
      (typeof data.approvedCapacity === 'number' && data.approvedCapacity > 0),
    { message: 'Approved capacity must be a positive integer when approving' }
  )
  .refine(
    (data) =>
      data.decision === 'APPROVED' || (typeof data.reason === 'string' && data.reason.length >= 3),
    { message: 'A reason is required when rejecting a capacity request' }
  );

export const farmerDddpRequestSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
});

export const DDDP_CODE_PREFIX = 'TTPS-DDDP-' as const;

export function formatDddpCode(sequence: number): string {
  const safeSeq = Math.max(1, Math.floor(sequence));
  return `${DDDP_CODE_PREFIX}${String(safeSeq).padStart(6, '0')}`;
}

export const createDddpProfileSchema = z.object({
  userId: z.string().uuid(),
  dddpCode: z
    .string()
    .trim()
    .refine((val) => val.length === 0 || (val.length >= 3 && val.length <= 40), {
      message: 'DDDP code must be between 3 and 40 characters when provided',
    })
    .transform((val) => (val.length === 0 ? undefined : val))
    .optional(),
  districtId: z.string().uuid(),
});

export const updateDddpStatusSchema = z
  .object({
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) =>
      data.status === 'ACTIVE' || (typeof data.reason === 'string' && data.reason.trim().length >= 3),
    { message: 'A reason is required when deactivating or suspending a DDDP' }
  );

export const assignFarmDddpSchema = z.object({
  dddpProfileId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

export const unassignFarmDddpSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const updateDddpDistrictSchema = z.object({
  districtId: z.string().uuid(),
  reason: z.string().trim().min(3).max(500),
});

export const rejectDddpRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const ACCOUNT_STATUSES = ['ACTIVE', 'SUSPENDED', 'INACTIVE'] as const;
export type AccountStatusCode = (typeof ACCOUNT_STATUSES)[number];

export const adminUsersQuerySchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(25, 100),
});

export const adminUpdateUserStatusSchema = z.object({
  status: z.enum(ACCOUNT_STATUSES),
  reason: z.string().trim().min(3).max(500),
});

export const adminPartnersQuerySchema = z.object({
  partnerType: z.enum(['FRANCHISE', 'INDEPENDENT']).optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(25, 100),
});

export const adminIssuePasswordResetSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const opsDddpRequestsQuerySchema = z.object({
  status: z.enum(['PENDING', 'ASSIGNED', 'CANCELLED', 'REJECTED']).optional(),
  ...cursorPaginationQueryFields(25, 100),
});

export const opsDddpsQuerySchema = z.object({
  districtId: z.string().uuid().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
  ...cursorPaginationQueryFields(25, 100),
});

export const adminCataloguesQuerySchema = z.object({
  category: z.enum(['FARM_CATEGORY', 'ACTIVITY_TAG', 'FACILITY_PRESET']).optional(),
});

export const adminReviewsQuerySchema = z.object({
  moderationStatus: z.enum(['PUBLISHED', 'HIDDEN']).optional(),
  ...cursorPaginationQueryFields(25, 100),
});

export const adminBookingsQuerySchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  farmId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  ...cursorPaginationQueryFields(25, 100),
});

export const moderateBookingReviewSchema = z.object({
  status: z.enum(['PUBLISHED', 'HIDDEN']),
  reason: z.string().trim().min(3).max(500),
});

export const CATALOGUE_CATEGORIES = ['FARM_CATEGORY', 'ACTIVITY_TAG', 'FACILITY_PRESET'] as const;
export type CatalogueCategoryCode = (typeof CATALOGUE_CATEGORIES)[number];

export const upsertCatalogueItemSchema = z.object({
  category: z.enum(CATALOGUE_CATEGORIES),
  code: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Code must contain lowercase letters, numbers, or hyphens'),
  labelEn: z.string().trim().min(2).max(120),
  labelTa: z.string().trim().max(120).optional(),
  imageUrl: z.string().trim().max(1000).nullable().optional(),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

export const updateCatalogueItemSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(50)
      .regex(/^[a-z0-9-]+$/, 'Code must contain lowercase letters, numbers, or hyphens')
      .optional(),
    labelEn: z.string().trim().min(2).max(120).optional(),
    labelTa: z.string().trim().max(120).nullable().optional(),
    imageUrl: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
  })
  .refine(
    (v) =>
      v.code !== undefined ||
      v.labelEn !== undefined ||
      v.imageUrl !== undefined ||
      v.labelTa !== undefined ||
      v.isActive !== undefined ||
      v.sortOrder !== undefined,
    { message: 'At least one catalogue field must be provided' }
  );

export const GOVERNANCE_TICKET_KINDS = [
  'MODERATION_APPEAL',
  'SAFETY_INCIDENT',
  'CUSTOMER_COMPLAINT',
  'LISTING_QUALITY',
] as const;
export const GOVERNANCE_TICKET_STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'] as const;
export const GOVERNANCE_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export const createGovernanceTicketSchema = z.object({
  kind: z.enum(GOVERNANCE_TICKET_KINDS),
  priority: z.enum(GOVERNANCE_PRIORITIES).default('MEDIUM'),
  subject: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(2000),
  farmId: z.string().uuid().optional(),
});

export const governanceTicketsQuerySchema = z.object({
  kind: z.enum(GOVERNANCE_TICKET_KINDS).optional(),
  status: z.enum(GOVERNANCE_TICKET_STATUSES).optional(),
  priority: z.enum(GOVERNANCE_PRIORITIES).optional(),
  ...cursorPaginationQueryFields(25, 100),
});

export const updateGovernanceTicketStatusSchema = z
  .object({
    status: z.enum(GOVERNANCE_TICKET_STATUSES),
    resolutionNotes: z.string().trim().max(2000).optional(),
  })
  .refine(
    (d) =>
      (d.status !== 'RESOLVED' && d.status !== 'DISMISSED') ||
      Boolean(d.resolutionNotes && d.resolutionNotes.length >= 3),
    { message: 'Resolution notes are required when resolving or dismissing a ticket' }
  );

export const FRANCHISE_AGREEMENT_STATUSES = ['PENDING', 'SIGNED', 'EXPIRED', 'REVOKED'] as const;
export const FRANCHISE_TRAINING_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] as const;
export const FRANCHISE_INSPECTION_OUTCOMES = [
  'NOT_INSPECTED',
  'PASSED',
  'ACTION_REQUIRED',
  'FAILED',
] as const;

export const upsertFranchiseComplianceSchema = z.object({
  territoryNotes: z.string().trim().max(500).optional(),
  agreementCode: z.string().trim().max(80).optional(),
  agreementStatus: z.enum(FRANCHISE_AGREEMENT_STATUSES),
  trainingStatus: z.enum(FRANCHISE_TRAINING_STATUSES),
  inspectionOutcome: z.enum(FRANCHISE_INSPECTION_OUTCOMES),
  correctiveActionNotes: z.string().trim().max(1500).optional(),
  feeRecordNotes: z.string().trim().max(1000).optional(),
});

export type OpsFarmQueueQuery = z.infer<typeof opsFarmQueueQuerySchema>;
export type OpsStartReviewRequest = z.infer<typeof opsStartReviewSchema>;
export type OpsReasonDecisionRequest = z.infer<typeof opsReasonDecisionSchema>;
export type OpsOptionalReasonDecisionRequest = z.infer<typeof opsOptionalReasonDecisionSchema>;
export type ModerateFarmMediaRequest = z.infer<typeof moderateFarmMediaSchema>;
export type AdminRevisionsQuery = z.infer<typeof adminRevisionsQuerySchema>;
export type ReviewFarmRevisionRequest = z.infer<typeof reviewFarmRevisionSchema>;
export type RespondToFarmRevisionRequest = z.infer<typeof respondToFarmRevisionSchema>;
export type DelegateFarmApproveRequest = z.infer<typeof delegateFarmApproveSchema>;
export type DelegateStaffPermissionRequest = z.infer<typeof delegateStaffPermissionSchema>;
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
export type FarmerCapacityRequest = z.infer<typeof farmerCapacityRequestSchema>;
export type AdminCapacityDecisionRequest = z.infer<typeof adminCapacityDecisionSchema>;
export type FarmerDddpRequest = z.infer<typeof farmerDddpRequestSchema>;
export type CreateDddpProfileRequest = z.infer<typeof createDddpProfileSchema>;
export type UpdateDddpStatusRequest = z.infer<typeof updateDddpStatusSchema>;
export type AssignFarmDddpRequest = z.infer<typeof assignFarmDddpSchema>;
export type UnassignFarmDddpRequest = z.infer<typeof unassignFarmDddpSchema>;
export type UpdateDddpDistrictRequest = z.infer<typeof updateDddpDistrictSchema>;
export type RejectDddpRequest = z.infer<typeof rejectDddpRequestSchema>;
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminUpdateUserStatusRequest = z.infer<typeof adminUpdateUserStatusSchema>;
export type AdminPartnersQuery = z.infer<typeof adminPartnersQuerySchema>;
export type AdminIssuePasswordResetRequest = z.infer<typeof adminIssuePasswordResetSchema>;
export type OpsDddpRequestsQuery = z.infer<typeof opsDddpRequestsQuerySchema>;
export type OpsDddpsQuery = z.infer<typeof opsDddpsQuerySchema>;
export type AdminCataloguesQuery = z.infer<typeof adminCataloguesQuerySchema>;
export type AdminReviewsQuery = z.infer<typeof adminReviewsQuerySchema>;
export type AdminBookingsQuery = z.infer<typeof adminBookingsQuerySchema>;
export type ModerateBookingReviewRequest = z.infer<typeof moderateBookingReviewSchema>;
export type UpsertCatalogueItemRequest = z.infer<typeof upsertCatalogueItemSchema>;
export type UpdateCatalogueItemRequest = z.infer<typeof updateCatalogueItemSchema>;
export type CreateGovernanceTicketRequest = z.infer<typeof createGovernanceTicketSchema>;
export type GovernanceTicketsQuery = z.infer<typeof governanceTicketsQuerySchema>;
export type UpdateGovernanceTicketStatusRequest = z.infer<typeof updateGovernanceTicketStatusSchema>;
export type UpsertFranchiseComplianceRequest = z.infer<typeof upsertFranchiseComplianceSchema>;
