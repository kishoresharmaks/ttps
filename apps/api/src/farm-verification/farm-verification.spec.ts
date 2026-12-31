import { describe, expect, it, vi } from 'vitest';
import {
  adminVerificationDecisionSchema,
  STANDARD_INSPECTION_CHECKLIST_TEMPLATE,
  submitDddpVerificationSchema,
  validateVerificationTransition,
  VERIFICATION_TO_FARM_STATUS_MAP,
} from '@ttps/shared';
import { DistrictAllocationService } from './district-allocation.service';

describe('Farm Verification Transition Engine', () => {
  it('allows Farmer to submit a DRAFT farm to PENDING_DDDP_VERIFICATION', () => {
    const res = validateVerificationTransition({
      fromStatus: 'DRAFT',
      toStatus: 'PENDING_DDDP_VERIFICATION',
      actorRole: 'FARMER',
    });
    expect(res.ok).toBe(true);
  });

  it('prevents Farmer from approving or publishing their own farm', () => {
    const approveRes = validateVerificationTransition({
      fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
      toStatus: 'APPROVED',
      actorRole: 'FARMER',
    });
    expect(approveRes.ok).toBe(false);
    if (!approveRes.ok) {
      expect(approveRes.httpStatus).toBe(403);
      expect(approveRes.code).toBe('ADMIN_APPROVAL_REQUIRED');
    }

    const publishRes = validateVerificationTransition({
      fromStatus: 'APPROVED',
      toStatus: 'PUBLISHED',
      actorRole: 'FARMER',
    });
    expect(publishRes.ok).toBe(false);
  });

  it('NEVER allows DDDP to move a farm to APPROVED or PUBLISHED', () => {
    expect(VERIFICATION_TO_FARM_STATUS_MAP.DDDP_APPROVED_PENDING_ADMIN).toBe('UNDER_REVIEW');

    const directApprove = validateVerificationTransition({
      fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
      toStatus: 'APPROVED',
      actorRole: 'DDDP',
    });
    expect(directApprove.ok).toBe(false);
    if (!directApprove.ok) {
      expect(directApprove.httpStatus).toBe(403);
      expect(directApprove.code).toBe('ADMIN_APPROVAL_REQUIRED');
    }

    const directPublish = validateVerificationTransition({
      fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
      toStatus: 'PUBLISHED',
      actorRole: 'DDDP',
    });
    expect(directPublish.ok).toBe(false);
  });

  it('allows DDDP to recommend approval (DDDP_APPROVED_PENDING_ADMIN) from INSPECTION_IN_PROGRESS', () => {
    const res = validateVerificationTransition({
      fromStatus: 'INSPECTION_IN_PROGRESS',
      toStatus: 'DDDP_APPROVED_PENDING_ADMIN',
      actorRole: 'DDDP',
    });
    expect(res.ok).toBe(true);
  });

  it('requires mandatory remarks when DDDP rejects or requests corrections', () => {
    const rejectMissing = validateVerificationTransition({
      fromStatus: 'INSPECTION_IN_PROGRESS',
      toStatus: 'DDDP_REJECTED',
      actorRole: 'DDDP',
      remarks: '',
    });
    expect(rejectMissing.ok).toBe(false);
    if (!rejectMissing.ok) {
      expect(rejectMissing.httpStatus).toBe(400);
      expect(rejectMissing.code).toBe('VERIFICATION_REMARKS_REQUIRED');
    }

    const rejectValid = validateVerificationTransition({
      fromStatus: 'INSPECTION_IN_PROGRESS',
      toStatus: 'DDDP_REJECTED',
      actorRole: 'DDDP',
      remarks: 'Washrooms and drinking water facilities unavailable on site.',
    });
    expect(rejectValid.ok).toBe(true);
  });

  it('allows Admin to approve, publish, reject (with remarks), or request changes', () => {
    expect(
      validateVerificationTransition({
        fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
        toStatus: 'APPROVED',
        actorRole: 'ADMIN',
      }).ok
    ).toBe(true);

    expect(
      validateVerificationTransition({
        fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
        toStatus: 'PUBLISHED',
        actorRole: 'ADMIN',
      }).ok
    ).toBe(true);

    expect(
      validateVerificationTransition({
        fromStatus: 'APPROVED',
        toStatus: 'PUBLISHED',
        actorRole: 'ADMIN',
      }).ok
    ).toBe(true);

    expect(
      validateVerificationTransition({
        fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
        toStatus: 'ADMIN_REJECTED',
        actorRole: 'ADMIN',
        remarks: 'Safety fencing missing near open well.',
      }).ok
    ).toBe(true);

    expect(
      validateVerificationTransition({
        fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
        toStatus: 'ADMIN_REJECTED',
        actorRole: 'ADMIN',
        remarks: 'no',
      }).ok
    ).toBe(false);
  });

  it('allows Farmer to resubmit after FARMER_CORRECTION_REQUIRED or ADMIN_CHANGES_REQUIRED', () => {
    expect(
      validateVerificationTransition({
        fromStatus: 'FARMER_CORRECTION_REQUIRED',
        toStatus: 'PENDING_DDDP_VERIFICATION',
        actorRole: 'FARMER',
      }).ok
    ).toBe(true);

    expect(
      validateVerificationTransition({
        fromStatus: 'ADMIN_CHANGES_REQUIRED',
        toStatus: 'PENDING_DDDP_VERIFICATION',
        actorRole: 'FARMER',
      }).ok
    ).toBe(true);
  });
});

describe('Checklist & Zod Validation Schemas', () => {
  it('includes all four physical inspection categories A through D in template', () => {
    const categories = new Set(STANDARD_INSPECTION_CHECKLIST_TEMPLATE.map((i) => i.category));
    expect(categories.has('IDENTITY_BASIC')).toBe(true);
    expect(categories.has('INFRASTRUCTURE')).toBe(true);
    expect(categories.has('ENVIRONMENT_SURROUNDINGS')).toBe(true);
    expect(categories.has('ACTIVITIES_EXPERIENCES')).toBe(true);
    expect(STANDARD_INSPECTION_CHECKLIST_TEMPLATE.length).toBeGreaterThanOrEqual(20);
  });

  it('validates DDDP reject action requires rejection reason', () => {
    const invalid = submitDddpVerificationSchema.safeParse({
      action: 'REJECT_RECOMMEND',
    });
    expect(invalid.success).toBe(false);

    const valid = submitDddpVerificationSchema.safeParse({
      action: 'REJECT_RECOMMEND',
      rejectionReason: 'Farm location does not match declared GPS coordinates.',
    });
    expect(valid.success).toBe(true);
  });

  it('validates Admin reject action requires mandatory remarks', () => {
    const invalid = adminVerificationDecisionSchema.safeParse({
      action: 'REJECT',
      remarks: '',
    });
    expect(invalid.success).toBe(false);

    const valid = adminVerificationDecisionSchema.safeParse({
      action: 'REJECT',
      remarks: 'Incomplete safety compliance documentation.',
    });
    expect(valid.success).toBe(true);
  });
});

describe('DistrictAllocationService', () => {
  const service = new DistrictAllocationService({} as never);

  it('returns null when no active DDDP exists for a district (triggers UNASSIGNED_DDDP)', async () => {
    const fakeTx = {
      districtDDDPAssignment: { findMany: vi.fn().mockResolvedValue([]) },
      dDDPProfile: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const resolved = await service.resolveActiveDddpForDistrict(
      fakeTx as never,
      '00000000-0000-0000-0000-000000000001'
    );
    expect(resolved).toBeNull();
  });

  it('load-balances across multiple active DDDPs mapped to the same district', async () => {
    const fakeTx = {
      districtDDDPAssignment: {
        findMany: vi.fn().mockResolvedValue([
          { dddpProfileId: 'p1', dddpUserId: 'u1', districtId: 'd1' },
          { dddpProfileId: 'p2', dddpUserId: 'u2', districtId: 'd1' },
        ]),
      },
      farmVerification: {
        groupBy: vi.fn().mockResolvedValue([
          { assignedDddpProfileId: 'p1', _count: { _all: 5 } },
          { assignedDddpProfileId: 'p2', _count: { _all: 1 } },
        ]),
      },
    };

    const resolved = await service.resolveActiveDddpForDistrict(fakeTx as never, 'd1');
    expect(resolved).toEqual({
      dddpProfileId: 'p2',
      dddpUserId: 'u2',
      districtId: 'd1',
      source: 'DISTRICT_MAPPING',
    });
  });

  it('falls back to primary DDDPProfile district when no explicit mapping row exists', async () => {
    const fakeTx = {
      districtDDDPAssignment: { findMany: vi.fn().mockResolvedValue([]) },
      dDDPProfile: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'p-fallback', userId: 'u-fallback', districtId: 'd-fallback' },
        ]),
      },
    };

    const resolved = await service.resolveActiveDddpForDistrict(fakeTx as never, 'd-fallback');
    expect(resolved).toEqual({
      dddpProfileId: 'p-fallback',
      dddpUserId: 'u-fallback',
      districtId: 'd-fallback',
      source: 'PRIMARY_PROFILE',
    });
  });
});
