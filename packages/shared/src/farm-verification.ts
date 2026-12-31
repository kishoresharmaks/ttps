import { z } from 'zod';
import type { FarmStatus } from './farms';

// ---------------------------------------------------------------------------
// Verification Lifecycle Statuses (14-state exact workflow)
// ---------------------------------------------------------------------------
export const FARM_VERIFICATION_STATUSES = [
  'DRAFT',
  'PENDING_DDDP_VERIFICATION',
  'UNASSIGNED_DDDP',
  'INSPECTION_SCHEDULED',
  'INSPECTION_IN_PROGRESS',
  'DDDP_APPROVED_PENDING_ADMIN',
  'DDDP_REJECTED',
  'FARMER_CORRECTION_REQUIRED',
  'ADMIN_CHANGES_REQUIRED',
  'PENDING_REINSPECTION',
  'APPROVED',
  'ADMIN_REJECTED',
  'PUBLISHED',
  'INACTIVE',
] as const;

export type FarmVerificationStatus = (typeof FARM_VERIFICATION_STATUSES)[number];

/**
 * Deterministic sync mapping from detailed FarmVerificationStatus to the
 * legacy/public Farm.status column so public discovery, bookings, and
 * existing portals stay 100% consistent and never leak unapproved farms.
 *
 * CRITICAL INVARIANT: DDDP_APPROVED_PENDING_ADMIN maps to UNDER_REVIEW —
 * never APPROVED or PUBLISHED. Only Admin can produce APPROVED / PUBLISHED.
 */
export const VERIFICATION_TO_FARM_STATUS_MAP: Record<FarmVerificationStatus, FarmStatus> = {
  DRAFT: 'DRAFT',
  PENDING_DDDP_VERIFICATION: 'SUBMITTED',
  UNASSIGNED_DDDP: 'SUBMITTED',
  INSPECTION_SCHEDULED: 'UNDER_REVIEW',
  INSPECTION_IN_PROGRESS: 'UNDER_REVIEW',
  DDDP_APPROVED_PENDING_ADMIN: 'UNDER_REVIEW',
  DDDP_REJECTED: 'UNDER_REVIEW',
  FARMER_CORRECTION_REQUIRED: 'CORRECTION_REQUESTED',
  ADMIN_CHANGES_REQUIRED: 'CORRECTION_REQUESTED',
  PENDING_REINSPECTION: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  ADMIN_REJECTED: 'REJECTED',
  PUBLISHED: 'PUBLISHED',
  INACTIVE: 'PAUSED',
};

export type VerificationActorRole = 'FARMER' | 'DDDP' | 'STAFF' | 'ADMIN' | 'SYSTEM';

export const VERIFICATION_ALLOWED_TRANSITIONS: Record<
  FarmVerificationStatus,
  readonly FarmVerificationStatus[]
> = {
  DRAFT: ['PENDING_DDDP_VERIFICATION', 'UNASSIGNED_DDDP'],
  PENDING_DDDP_VERIFICATION: [
    'UNASSIGNED_DDDP',
    'INSPECTION_SCHEDULED',
    'INSPECTION_IN_PROGRESS',
    'DDDP_APPROVED_PENDING_ADMIN',
    'DDDP_REJECTED',
    'FARMER_CORRECTION_REQUIRED',
    'PENDING_REINSPECTION',
    'ADMIN_REJECTED',
    'ADMIN_CHANGES_REQUIRED',
    'INACTIVE',
  ],
  UNASSIGNED_DDDP: [
    'PENDING_DDDP_VERIFICATION',
    'ADMIN_REJECTED',
    'ADMIN_CHANGES_REQUIRED',
    'INACTIVE',
  ],
  INSPECTION_SCHEDULED: [
    'UNASSIGNED_DDDP',
    'PENDING_DDDP_VERIFICATION',
    'INSPECTION_IN_PROGRESS',
    'DDDP_APPROVED_PENDING_ADMIN',
    'DDDP_REJECTED',
    'FARMER_CORRECTION_REQUIRED',
    'PENDING_REINSPECTION',
    'ADMIN_REJECTED',
    'ADMIN_CHANGES_REQUIRED',
    'INACTIVE',
  ],
  INSPECTION_IN_PROGRESS: [
    'UNASSIGNED_DDDP',
    'DDDP_APPROVED_PENDING_ADMIN',
    'DDDP_REJECTED',
    'FARMER_CORRECTION_REQUIRED',
    'PENDING_REINSPECTION',
    'ADMIN_REJECTED',
    'ADMIN_CHANGES_REQUIRED',
    'INACTIVE',
  ],
  DDDP_APPROVED_PENDING_ADMIN: [
    'APPROVED',
    'PUBLISHED',
    'ADMIN_REJECTED',
    'ADMIN_CHANGES_REQUIRED',
    'PENDING_REINSPECTION',
    'INACTIVE',
  ],
  DDDP_REJECTED: [
    'FARMER_CORRECTION_REQUIRED',
    'PENDING_DDDP_VERIFICATION',
    'PENDING_REINSPECTION',
    'ADMIN_REJECTED',
    'ADMIN_CHANGES_REQUIRED',
    'APPROVED',
    'PUBLISHED',
    'INACTIVE',
  ],
  FARMER_CORRECTION_REQUIRED: [
    'PENDING_DDDP_VERIFICATION',
    'UNASSIGNED_DDDP',
    'PENDING_REINSPECTION',
    'INACTIVE',
  ],
  ADMIN_CHANGES_REQUIRED: [
    'PENDING_DDDP_VERIFICATION',
    'UNASSIGNED_DDDP',
    'PENDING_REINSPECTION',
    'INACTIVE',
  ],
  PENDING_REINSPECTION: [
    'UNASSIGNED_DDDP',
    'INSPECTION_SCHEDULED',
    'INSPECTION_IN_PROGRESS',
    'DDDP_APPROVED_PENDING_ADMIN',
    'DDDP_REJECTED',
    'FARMER_CORRECTION_REQUIRED',
    'ADMIN_REJECTED',
    'ADMIN_CHANGES_REQUIRED',
    'INACTIVE',
  ],
  APPROVED: ['PUBLISHED', 'ADMIN_CHANGES_REQUIRED', 'ADMIN_REJECTED', 'INACTIVE'],
  ADMIN_REJECTED: ['PENDING_DDDP_VERIFICATION', 'UNASSIGNED_DDDP', 'DRAFT'],
  PUBLISHED: ['INACTIVE', 'ADMIN_CHANGES_REQUIRED', 'PENDING_REINSPECTION'],
  INACTIVE: ['PUBLISHED', 'PENDING_DDDP_VERIFICATION', 'DRAFT'],
};

const ADMIN_ONLY_TARGET_STATUSES: readonly FarmVerificationStatus[] = [
  'APPROVED',
  'ADMIN_REJECTED',
  'ADMIN_CHANGES_REQUIRED',
  'PUBLISHED',
];

const DDDP_DECISION_STATUSES: readonly FarmVerificationStatus[] = [
  'INSPECTION_SCHEDULED',
  'INSPECTION_IN_PROGRESS',
  'DDDP_APPROVED_PENDING_ADMIN',
  'DDDP_REJECTED',
  'FARMER_CORRECTION_REQUIRED',
  'PENDING_REINSPECTION',
];

const MANDATORY_REASON_STATUSES: readonly FarmVerificationStatus[] = [
  'DDDP_REJECTED',
  'FARMER_CORRECTION_REQUIRED',
  'ADMIN_REJECTED',
  'ADMIN_CHANGES_REQUIRED',
];

export interface ValidateVerificationTransitionInput {
  fromStatus: FarmVerificationStatus;
  toStatus: FarmVerificationStatus;
  actorRole: VerificationActorRole;
  remarks?: string | null;
}

export type VerificationTransitionCheckResult =
  | { ok: true }
  | { ok: false; httpStatus: 400 | 403 | 409; code: string; message: string };

export function validateVerificationTransition(
  input: ValidateVerificationTransitionInput
): VerificationTransitionCheckResult {
  const { fromStatus, toStatus, actorRole, remarks } = input;

  if (!VERIFICATION_ALLOWED_TRANSITIONS[fromStatus].includes(toStatus)) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'INVALID_VERIFICATION_TRANSITION',
      message: `Cannot transition farm verification from ${fromStatus} to ${toStatus}`,
    };
  }

  if (MANDATORY_REASON_STATUSES.includes(toStatus) && (!remarks || remarks.trim().length < 5)) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'VERIFICATION_REMARKS_REQUIRED',
      message: `Detailed remarks (minimum 5 characters) are required when moving to ${toStatus}`,
    };
  }

  if (ADMIN_ONLY_TARGET_STATUSES.includes(toStatus) && actorRole !== 'ADMIN') {
    return {
      ok: false,
      httpStatus: 403,
      code: 'ADMIN_APPROVAL_REQUIRED',
      message: `Only an authorized Admin can transition a farm to ${toStatus}`,
    };
  }

  if (actorRole === 'FARMER') {
    const allowedFarmerTarget =
      toStatus === 'PENDING_DDDP_VERIFICATION' || toStatus === 'UNASSIGNED_DDDP';
    if (!allowedFarmerTarget) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'FARMER_TRANSITION_FORBIDDEN',
        message: `Farmers cannot transition a farm verification to ${toStatus}`,
      };
    }
    return { ok: true };
  }

  if (actorRole === 'DDDP') {
    if (!DDDP_DECISION_STATUSES.includes(toStatus)) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'DDDP_TRANSITION_FORBIDDEN',
        message: `DDDP cannot transition a farm verification to ${toStatus}`,
      };
    }
    return { ok: true };
  }

  if (actorRole === 'STAFF') {
    const staffAllowed =
      toStatus === 'PENDING_DDDP_VERIFICATION' ||
      toStatus === 'UNASSIGNED_DDDP' ||
      toStatus === 'PENDING_REINSPECTION';
    if (!staffAllowed) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'STAFF_TRANSITION_FORBIDDEN',
        message: `Staff cannot transition a farm verification to ${toStatus}`,
      };
    }
    return { ok: true };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Inspection Enums & Constants
// ---------------------------------------------------------------------------
export const INSPECTION_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'IN_PROGRESS',
  'SUBMITTED',
  'AMENDED',
] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

export const INSPECTION_CATEGORIES = [
  'IDENTITY_BASIC',
  'INFRASTRUCTURE',
  'ENVIRONMENT_SURROUNDINGS',
  'ACTIVITIES_EXPERIENCES',
  'FACILITIES_AMENITIES',
] as const;
export type InspectionCategory = (typeof INSPECTION_CATEGORIES)[number];

export const INSPECTION_ITEM_RESULTS = [
  'VERIFIED',
  'PARTIALLY_VERIFIED',
  'NOT_AVAILABLE',
  'NOT_SATISFACTORY',
  'NOT_APPLICABLE',
] as const;
export type InspectionItemResult = (typeof INSPECTION_ITEM_RESULTS)[number];

export const INSPECTION_OVERALL_RESULTS = [
  'SATISFACTORY',
  'SATISFACTORY_WITH_OBSERVATIONS',
  'UNSATISFACTORY',
  'REQUIRES_REINSPECTION',
] as const;
export type InspectionOverallResult = (typeof INSPECTION_OVERALL_RESULTS)[number];

export const DDDP_VERIFICATION_ACTIONS = [
  'APPROVE_RECOMMEND',
  'REJECT_RECOMMEND',
  'REQUEST_CORRECTIONS',
  'RECOMMEND_REINSPECTION',
] as const;
export type DddpVerificationAction = (typeof DDDP_VERIFICATION_ACTIONS)[number];

export const ADMIN_VERIFICATION_ACTIONS = [
  'APPROVE',
  'APPROVE_AND_PUBLISH',
  'PUBLISH',
  'REJECT',
  'REQUEST_CHANGES',
  'REQUIRE_REINSPECTION',
] as const;
export type AdminVerificationAction = (typeof ADMIN_VERIFICATION_ACTIONS)[number];

export const VERIFICATION_REMARK_KINDS = [
  'DDDP_OBSERVATION',
  'CORRECTION_ITEM',
  'REJECTION_REASON',
  'ADMIN_REVIEW_NOTE',
  'ADMIN_CHANGE_REQUEST',
  'FARMER_RESPONSE',
] as const;
export type VerificationRemarkKind = (typeof VERIFICATION_REMARK_KINDS)[number];

export const DISTRICT_DDDP_ASSIGNMENT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type DistrictDddpAssignmentStatus = (typeof DISTRICT_DDDP_ASSIGNMENT_STATUSES)[number];

export interface InspectionChecklistTemplateItem {
  category: InspectionCategory;
  itemKey: string;
  label: string;
  sortOrder: number;
}

export const STANDARD_INSPECTION_CHECKLIST_TEMPLATE: readonly InspectionChecklistTemplateItem[] = [
  // A. Farm Identity and Basic Details
  { category: 'IDENTITY_BASIC', itemKey: 'identity_farm_name_ownership', label: 'Farm name and ownership verified', sortOrder: 10 },
  { category: 'IDENTITY_BASIC', itemKey: 'identity_farmer_contact', label: 'Farmer identity and contact information verified', sortOrder: 20 },
  { category: 'IDENTITY_BASIC', itemKey: 'identity_actual_location', label: 'Actual farm location matches submitted address', sortOrder: 30 },
  { category: 'IDENTITY_BASIC', itemKey: 'identity_gps_verification', label: 'GPS coordinates physically verified on site', sortOrder: 40 },
  { category: 'IDENTITY_BASIC', itemKey: 'identity_land_area', label: 'Land area matches declared acreage', sortOrder: 50 },
  { category: 'IDENTITY_BASIC', itemKey: 'identity_accessibility', label: 'Farm accessibility and entrance verified', sortOrder: 60 },

  // B. Farm Infrastructure
  { category: 'INFRASTRUCTURE', itemKey: 'infra_buildings_structures', label: 'Buildings and structures condition', sortOrder: 110 },
  { category: 'INFRASTRUCTURE', itemKey: 'infra_accommodation', label: 'Accommodation facilities (if listed)', sortOrder: 120 },
  { category: 'INFRASTRUCTURE', itemKey: 'infra_toilets_washrooms', label: 'Toilets and washrooms cleanliness & usability', sortOrder: 130 },
  { category: 'INFRASTRUCTURE', itemKey: 'infra_drinking_water', label: 'Drinking water availability & quality', sortOrder: 140 },
  { category: 'INFRASTRUCTURE', itemKey: 'infra_electricity', label: 'Electricity supply & lighting', sortOrder: 150 },
  { category: 'INFRASTRUCTURE', itemKey: 'infra_parking', label: 'Parking facilities & vehicle turning space', sortOrder: 160 },
  { category: 'INFRASTRUCTURE', itemKey: 'infra_kitchen_dining', label: 'Kitchen and dining facilities (if applicable)', sortOrder: 170 },
  { category: 'INFRASTRUCTURE', itemKey: 'infra_safety', label: 'Safety arrangements (fencing, first aid, hazards)', sortOrder: 180 },

  // C. Farm Environment and Surroundings
  { category: 'ENVIRONMENT_SURROUNDINGS', itemKey: 'env_natural_environment', label: 'Natural environment and greenery', sortOrder: 210 },
  { category: 'ENVIRONMENT_SURROUNDINGS', itemKey: 'env_cleanliness', label: 'Cleanliness and general maintenance', sortOrder: 220 },
  { category: 'ENVIRONMENT_SURROUNDINGS', itemKey: 'env_surrounding_landscape', label: 'Surrounding landscape suitability', sortOrder: 230 },
  { category: 'ENVIRONMENT_SURROUNDINGS', itemKey: 'env_road_connectivity', label: 'Road connectivity from nearest town/highway', sortOrder: 240 },
  { category: 'ENVIRONMENT_SURROUNDINGS', itemKey: 'env_nearby_facilities', label: 'Nearby facilities (medical, shops, transport)', sortOrder: 250 },
  { category: 'ENVIRONMENT_SURROUNDINGS', itemKey: 'env_noise_pollution', label: 'Noise and pollution conditions acceptable', sortOrder: 260 },
  { category: 'ENVIRONMENT_SURROUNDINGS', itemKey: 'env_suitability', label: 'Overall environmental suitability for visitors', sortOrder: 270 },

  // D. Activities and Experiences
  { category: 'ACTIVITIES_EXPERIENCES', itemKey: 'act_agricultural', label: 'Agricultural activities available as described', sortOrder: 310 },
  { category: 'ACTIVITIES_EXPERIENCES', itemKey: 'act_farming_practices', label: 'Farming practices genuine and safe', sortOrder: 320 },
  { category: 'ACTIVITIES_EXPERIENCES', itemKey: 'act_nature_experiences', label: 'Nature-based experiences verified', sortOrder: 330 },
  { category: 'ACTIVITIES_EXPERIENCES', itemKey: 'act_advertised_match', label: 'All farmer-advertised activities match reality', sortOrder: 340 },
];

export const INSPECTION_CATEGORY_LABELS: Record<InspectionCategory, string> = {
  IDENTITY_BASIC: 'A. Farm Identity & Basic Details',
  INFRASTRUCTURE: 'B. Farm Infrastructure',
  ENVIRONMENT_SURROUNDINGS: 'C. Farm Environment & Surroundings',
  ACTIVITIES_EXPERIENCES: 'D. Activities & Experiences',
  FACILITIES_AMENITIES: 'E. Farmer-Listed Facilities & Amenities',
};

// ---------------------------------------------------------------------------
// Zod Validation Schemas
// ---------------------------------------------------------------------------
export const createDistrictDddpAssignmentSchema = z.object({
  stateName: z.string().trim().min(2).max(100).default('Tamil Nadu'),
  districtId: z.string().uuid(),
  dddpProfileId: z.string().uuid(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().nullable().optional(),
});

export const updateDistrictDddpAssignmentSchema = z.object({
  status: z.enum(DISTRICT_DDDP_ASSIGNMENT_STATUSES),
  effectiveTo: z.string().datetime().nullable().optional(),
  reason: z.string().trim().max(1000).optional(),
});

export const scheduleInspectionSchema = z.object({
  scheduledDate: z.string().datetime(),
  notes: z.string().trim().max(1000).optional(),
});

export const inspectionChecklistItemInputSchema = z.object({
  id: z.string().uuid().optional(),
  category: z.enum(INSPECTION_CATEGORIES),
  itemKey: z.string().trim().min(1).max(160),
  label: z.string().trim().min(1).max(240),
  sourceEntityType: z.enum(['SYSTEM', 'FACILITY', 'ACTIVITY', 'FOOD']).default('SYSTEM'),
  sourceEntityId: z.string().uuid().nullable().optional(),
  result: z.enum(INSPECTION_ITEM_RESULTS).nullable().optional(),
  comments: z.string().trim().max(1000).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const saveInspectionDraftSchema = z.object({
  inspectionLatitude: z.number().min(-90).max(90).nullable().optional(),
  inspectionLongitude: z.number().min(-180).max(180).nullable().optional(),
  gpsAccuracyMeters: z.number().min(0).max(50000).nullable().optional(),
  gpsMatchesFarm: z.boolean().nullable().optional(),
  inspectedAt: z.string().datetime().nullable().optional(),
  overallResult: z.enum(INSPECTION_OVERALL_RESULTS).nullable().optional(),
  inspectionNotes: z.string().trim().max(5000).nullable().optional(),
  recommendations: z.string().trim().max(5000).nullable().optional(),
  checklistItems: z.array(inspectionChecklistItemInputSchema).max(200).optional(),
});

export const submitDddpVerificationSchema = z
  .object({
    action: z.enum(DDDP_VERIFICATION_ACTIONS),
    overallResult: z.enum(INSPECTION_OVERALL_RESULTS).optional(),
    inspectionLatitude: z.number().min(-90).max(90).nullable().optional(),
    inspectionLongitude: z.number().min(-180).max(180).nullable().optional(),
    gpsAccuracyMeters: z.number().min(0).max(50000).nullable().optional(),
    gpsMatchesFarm: z.boolean().nullable().optional(),
    inspectedAt: z.string().datetime().nullable().optional(),
    inspectionNotes: z.string().trim().max(5000).optional(),
    recommendations: z.string().trim().max(5000).optional(),
    rejectionReason: z.string().trim().max(2000).optional(),
    remarks: z.string().trim().max(3000).optional(),
    correctionItems: z
      .array(
        z.object({
          targetSection: z.string().trim().min(1).max(120),
          message: z.string().trim().min(3).max(1000),
        })
      )
      .max(50)
      .optional(),
    checklistItems: z.array(inspectionChecklistItemInputSchema).max(200).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'REJECT_RECOMMEND') {
      const reason = data.rejectionReason?.trim() || data.remarks?.trim() || '';
      if (reason.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rejectionReason'],
          message: 'A rejection reason (minimum 5 characters) is required',
        });
      }
    }
    if (data.action === 'REQUEST_CORRECTIONS') {
      const hasRemark = (data.remarks?.trim().length ?? 0) >= 5;
      const hasItems = (data.correctionItems?.length ?? 0) > 0;
      if (!hasRemark && !hasItems) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['remarks'],
          message: 'Provide remarks or at least one correction checklist item',
        });
      }
    }
  });

export const adminVerificationDecisionSchema = z
  .object({
    action: z.enum(ADMIN_VERIFICATION_ACTIONS),
    remarks: z.string().trim().max(3000).optional(),
    approvedCapacity: z.number().int().positive().max(10000).optional(),
    changeItems: z
      .array(
        z.object({
          targetSection: z.string().trim().min(1).max(120),
          message: z.string().trim().min(3).max(1000),
        })
      )
      .max(50)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'REJECT' && (data.remarks?.trim().length ?? 0) < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message: 'Mandatory rejection remarks (minimum 5 characters) are required',
      });
    }
    if (
      data.action === 'REQUEST_CHANGES' &&
      (data.remarks?.trim().length ?? 0) < 5 &&
      (data.changeItems?.length ?? 0) === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message: 'Provide comments or change request items for the farmer',
      });
    }
  });

export const amendInspectionSchema = z.object({
  amendmentReason: z.string().trim().min(5).max(2000),
});

export const verificationEvidenceMetaSchema = z.object({
  caption: z.string().trim().max(500).optional(),
  category: z.enum(INSPECTION_CATEGORIES).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  capturedAt: z.string().datetime().optional(),
});

export const adminVerificationsQuerySchema = z.object({
  status: z.enum(FARM_VERIFICATION_STATUSES).optional(),
  stateName: z.string().trim().max(100).optional(),
  districtId: z.string().uuid().optional(),
  dddpProfileId: z.string().uuid().optional(),
  farmerUserId: z.string().uuid().optional(),
  search: z.string().trim().max(160).optional(),
  submittedFrom: z.string().date().optional(),
  submittedTo: z.string().date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const dddpVerificationQueueQuerySchema = z.object({
  status: z.enum(FARM_VERIFICATION_STATUSES).optional(),
  search: z.string().trim().max(160).optional(),
});

export const farmerResubmitCorrectionSchema = z.object({
  farmerResponse: z.string().trim().max(2000).optional(),
  resolvedRemarkIds: z.array(z.string().uuid()).max(100).optional(),
});

export type CreateDistrictDddpAssignmentRequest = z.infer<typeof createDistrictDddpAssignmentSchema>;
export type UpdateDistrictDddpAssignmentRequest = z.infer<typeof updateDistrictDddpAssignmentSchema>;
export type ScheduleInspectionRequest = z.infer<typeof scheduleInspectionSchema>;
export type InspectionChecklistItemInput = z.infer<typeof inspectionChecklistItemInputSchema>;
export type SaveInspectionDraftRequest = z.infer<typeof saveInspectionDraftSchema>;
export type SubmitDddpVerificationRequest = z.infer<typeof submitDddpVerificationSchema>;
export type AdminVerificationDecisionRequest = z.infer<typeof adminVerificationDecisionSchema>;
export type AmendInspectionRequest = z.infer<typeof amendInspectionSchema>;
export type VerificationEvidenceMetaRequest = z.infer<typeof verificationEvidenceMetaSchema>;
export type AdminVerificationsQuery = z.infer<typeof adminVerificationsQuerySchema>;
export type DddpVerificationQueueQuery = z.infer<typeof dddpVerificationQueueQuerySchema>;
export type FarmerResubmitCorrectionRequest = z.infer<typeof farmerResubmitCorrectionSchema>;
