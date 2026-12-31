'use client';

import {
  CheckCircleIcon,
  ClockIcon,
  WarningCircleIcon,
  XCircleIcon,
} from '@phosphor-icons/react';
import type { FarmVerificationStatus } from '@ttps/shared';

const STATUS_META: Record<
  string,
  { label: string; className: string }
> = {
  DRAFT: {
    label: 'Draft',
    className: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  },
  PENDING_DDDP_VERIFICATION: {
    label: 'Pending DDDP Verification',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  UNASSIGNED_DDDP: {
    label: 'Unassigned DDDP',
    className: 'bg-orange-50 text-orange-800 border-orange-300',
  },
  INSPECTION_SCHEDULED: {
    label: 'Inspection Scheduled',
    className: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  INSPECTION_IN_PROGRESS: {
    label: 'Inspection In Progress',
    className: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  DDDP_APPROVED_PENDING_ADMIN: {
    label: 'DDDP Approved (Pending Admin)',
    className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  DDDP_REJECTED: {
    label: 'DDDP Rejected',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  FARMER_CORRECTION_REQUIRED: {
    label: 'Farmer Correction Required',
    className: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  ADMIN_CHANGES_REQUIRED: {
    label: 'Admin Changes Required',
    className: 'bg-orange-50 text-orange-900 border-orange-300',
  },
  PENDING_REINSPECTION: {
    label: 'Reinspection Required',
    className: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  APPROVED: {
    label: 'Admin Approved',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  ADMIN_REJECTED: {
    label: 'Admin Rejected',
    className: 'bg-red-50 text-red-800 border-red-200',
  },
  PUBLISHED: {
    label: 'Published (Live)',
    className: 'bg-green-100 text-green-900 border-green-300',
  },
  INACTIVE: {
    label: 'Inactive',
    className: 'bg-neutral-100 text-neutral-600 border-neutral-300',
  },
};

export function VerificationStatusBadge({
  status,
}: {
  status: FarmVerificationStatus | string | null | undefined;
}) {
  const key = status ?? 'DRAFT';
  const meta = STATUS_META[key] ?? {
    label: key.replaceAll('_', ' '),
    className: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

const TIMELINE_STEPS = [
  { key: 'CREATED', label: 'Farm Created' },
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'INSPECTION', label: 'DDDP Inspection' },
  { key: 'DDDP_APPROVED', label: 'DDDP Approved' },
  { key: 'ADMIN_REVIEW', label: 'Admin Review' },
  { key: 'PUBLISHED', label: 'Published' },
] as const;

function getTimelineProgress(status: string | null | undefined): {
  activeIndex: number;
  failed: boolean;
  needsAction: boolean;
} {
  switch (status) {
    case 'DRAFT':
      return { activeIndex: 0, failed: false, needsAction: false };
    case 'PENDING_DDDP_VERIFICATION':
    case 'UNASSIGNED_DDDP':
      return { activeIndex: 1, failed: false, needsAction: status === 'UNASSIGNED_DDDP' };
    case 'INSPECTION_SCHEDULED':
    case 'INSPECTION_IN_PROGRESS':
    case 'PENDING_REINSPECTION':
      return { activeIndex: 2, failed: false, needsAction: status === 'PENDING_REINSPECTION' };
    case 'FARMER_CORRECTION_REQUIRED':
      return { activeIndex: 2, failed: false, needsAction: true };
    case 'DDDP_REJECTED':
      return { activeIndex: 2, failed: true, needsAction: false };
    case 'DDDP_APPROVED_PENDING_ADMIN':
      return { activeIndex: 4, failed: false, needsAction: false };
    case 'ADMIN_CHANGES_REQUIRED':
      return { activeIndex: 4, failed: false, needsAction: true };
    case 'ADMIN_REJECTED':
      return { activeIndex: 4, failed: true, needsAction: false };
    case 'APPROVED':
      return { activeIndex: 4, failed: false, needsAction: false };
    case 'PUBLISHED':
      return { activeIndex: 5, failed: false, needsAction: false };
    default:
      return { activeIndex: 0, failed: false, needsAction: false };
  }
}

export function VerificationTimeline({
  status,
}: {
  status: FarmVerificationStatus | string | null | undefined;
}) {
  const { activeIndex, failed, needsAction } = getTimelineProgress(status);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white p-4">
      {TIMELINE_STEPS.map((step, idx) => {
        const isDone =
          status === 'PUBLISHED' || idx < activeIndex;
        const isCurrent = idx === activeIndex && status !== 'PUBLISHED';

        let icon = <ClockIcon size={16} className="text-neutral-400" />;
        let textClass = 'text-neutral-500';
        if (isDone) {
          icon = <CheckCircleIcon size={16} weight="fill" className="text-emerald-600" />;
          textClass = 'text-emerald-800 font-semibold';
        } else if (isCurrent && failed) {
          icon = <XCircleIcon size={16} weight="fill" className="text-red-600" />;
          textClass = 'text-red-700 font-semibold';
        } else if (isCurrent && needsAction) {
          icon = <WarningCircleIcon size={16} weight="fill" className="text-amber-600" />;
          textClass = 'text-amber-800 font-semibold';
        } else if (isCurrent) {
          icon = <ClockIcon size={16} weight="fill" className="text-blue-600" />;
          textClass = 'text-blue-800 font-semibold';
        }

        return (
          <div key={step.key} className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg bg-neutral-50 px-2.5 py-1.5 border border-neutral-200/70">
              {icon}
              <span className={`text-xs ${textClass}`}>{step.label}</span>
            </div>
            {idx < TIMELINE_STEPS.length - 1 ? (
              <span className="text-xs text-neutral-300">→</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
