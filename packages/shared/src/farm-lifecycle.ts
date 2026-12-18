import type { FarmStatus } from './farms';

export type LifecycleActorKind = 'FARMER' | 'STAFF' | 'ADMIN';

export const FARM_ALLOWED_TRANSITIONS: Record<FarmStatus, readonly FarmStatus[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['CORRECTION_REQUESTED', 'APPROVED', 'REJECTED'],
  CORRECTION_REQUESTED: ['SUBMITTED'],
  APPROVED: ['PUBLISHED'],
  PUBLISHED: ['PAUSED', 'SUSPENDED'],
  PAUSED: ['PUBLISHED', 'SUSPENDED'],
  SUSPENDED: ['PUBLISHED', 'REJECTED'],
  REJECTED: [],
};

const REASON_REQUIRED_TARGET_STATUSES: readonly FarmStatus[] = [
  'CORRECTION_REQUESTED',
  'REJECTED',
  'SUSPENDED',
];

export interface ValidateFarmTransitionInput {
  fromStatus: FarmStatus;
  toStatus: FarmStatus;
  actorKind: LifecycleActorKind;
  actorUserId: string;
  pausedByUserId?: string | null;
  hasApprovePermission?: boolean;
  hasSuspendPermission?: boolean;
  reason?: string | null;
}

export type TransitionCheckResult =
  | { ok: true }
  | { ok: false; httpStatus: 400 | 403 | 409; code: string; message: string };

export function validateFarmTransition(input: ValidateFarmTransitionInput): TransitionCheckResult {
  const {
    fromStatus,
    toStatus,
    actorKind,
    actorUserId,
    pausedByUserId,
    hasApprovePermission,
    hasSuspendPermission,
    reason,
  } = input;

  const allowedTargets = FARM_ALLOWED_TRANSITIONS[fromStatus];
  if (!allowedTargets.includes(toStatus)) {
    return {
      ok: false,
      httpStatus: 409,
      code: 'INVALID_STATUS_TRANSITION',
      message: `Transition from ${fromStatus} to ${toStatus} is not allowed`,
    };
  }

  if (REASON_REQUIRED_TARGET_STATUSES.includes(toStatus) && (!reason || reason.trim().length < 3)) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'TRANSITION_REASON_REQUIRED',
      message: `A reason is required when moving a farm to ${toStatus}`,
    };
  }

  // Actor-level authorization checks matching FARM_LIFECYCLE.md
  if (actorKind === 'FARMER') {
    const farmerAllowed =
      ((fromStatus === 'DRAFT' || fromStatus === 'CORRECTION_REQUESTED') &&
        toStatus === 'SUBMITTED') ||
      (fromStatus === 'PUBLISHED' && toStatus === 'PAUSED') ||
      (fromStatus === 'PAUSED' && toStatus === 'PUBLISHED');

    if (!farmerAllowed) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'ROLE_TRANSITION_FORBIDDEN',
        message: `Farmers cannot move a farm from ${fromStatus} to ${toStatus}`,
      };
    }

    if (fromStatus === 'PAUSED' && toStatus === 'PUBLISHED' && pausedByUserId !== actorUserId) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'PAUSED_BY_ADMIN_OVERRIDE_REQUIRED',
        message: 'Only an Admin or the user who paused this farm can resume it',
      };
    }

    return { ok: true };
  }

  // Staff / Admin transitions
  if (toStatus === 'UNDER_REVIEW' || toStatus === 'CORRECTION_REQUESTED' || toStatus === 'REJECTED') {
    if (fromStatus === 'SUSPENDED' && actorKind === 'STAFF') {
      return {
        ok: false,
        httpStatus: 403,
        code: 'ADMIN_TRANSITION_REQUIRED',
        message: 'Only an Admin can transition a suspended farm',
      };
    }
    return { ok: true };
  }

  if (toStatus === 'APPROVED') {
    if (actorKind === 'STAFF' && !hasApprovePermission) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'APPROVE_PERMISSION_REQUIRED',
        message: 'Staff must hold farm.approve permission to approve farms',
      };
    }
    return { ok: true };
  }

  if (toStatus === 'PUBLISHED' || toStatus === 'PAUSED') {
    if (actorKind === 'STAFF') {
      return {
        ok: false,
        httpStatus: 403,
        code: 'ADMIN_TRANSITION_REQUIRED',
        message: `Only an Admin can move a farm to ${toStatus}`,
      };
    }
    return { ok: true };
  }

  if (toStatus === 'SUSPENDED') {
    if (actorKind === 'STAFF' && !hasSuspendPermission) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'SUSPEND_PERMISSION_REQUIRED',
        message: 'Staff must hold delegated farm.suspend permission or Admin role to suspend farms',
      };
    }
    return { ok: true };
  }

  return {
    ok: false,
    httpStatus: 403,
    code: 'ROLE_TRANSITION_FORBIDDEN',
    message: `Actor ${actorKind} cannot move a farm from ${fromStatus} to ${toStatus}`,
  };
}

export type FarmReadinessMissingKey =
  | 'missingName'
  | 'missingLocation'
  | 'missingPhoto'
  | 'closedDistrict';

export function evaluateFarmReadiness(farm: {
  name: string;
  nameTa: string | null;
  address: string | null;
  villageArea: string | null;
  city: string | null;
  district: { state: string };
  media: ReadonlyArray<unknown>;
}): { ready: boolean; missing: FarmReadinessMissingKey[] } {
  const missing: FarmReadinessMissingKey[] = [];
  if (!farm.name.trim() && !farm.nameTa?.trim()) {
    missing.push('missingName');
  }
  if (!farm.address?.trim() && !farm.villageArea?.trim() && !farm.city?.trim()) {
    missing.push('missingLocation');
  }
  if (farm.media.length === 0) {
    missing.push('missingPhoto');
  }
  if (farm.district.state === 'CLOSED') {
    missing.push('closedDistrict');
  }

  return {
    ready: missing.length === 0,
    missing,
  };
}
