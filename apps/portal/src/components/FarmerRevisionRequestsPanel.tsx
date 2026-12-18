'use client';

import { Badge, Button, Input, LayerCard } from '@cloudflare/kumo';
import { CheckCircleIcon, NotePencilIcon, XCircleIcon } from '@phosphor-icons/react';
import { FarmStatus } from '@ttps/shared';
import { useState } from 'react';
import { formatRevisionFieldLabel, formatRevisionStatusLabel } from '../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import { ConsoleAlert } from './KumoConsolePrimitives';

export interface FarmerRevisionItem {
  id: string;
  submittedById: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  reviewReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  submittedBy?: { id: string; fullName: string | null } | null;
}

interface RespondRevisionResponse {
  status: 'ACCEPTED' | 'DECLINED';
  appliedToFarm: boolean;
  forwardedForReview: boolean;
}

function formatFieldValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return 'Empty';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return String(val);
}

export function FarmerRevisionRequestsPanel({
  farmId,
  farmStatus,
  farmerUserId,
  accessToken,
  revisions,
  currentValues,
  showEmptyAndHistory = true,
  onResponded,
}: {
  farmId: string;
  farmStatus: FarmStatus;
  farmerUserId: string;
  accessToken: string;
  revisions: FarmerRevisionItem[];
  currentValues?: Record<string, unknown>;
  showEmptyAndHistory?: boolean;
  onResponded: (message: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [declineNotes, setDeclineNotes] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const externalRevisions = revisions.filter((rev) => rev.submittedById !== farmerUserId);
  const pendingExternal = externalRevisions.filter((rev) => rev.status === 'PENDING');
  const pendingOwn = revisions.filter(
    (rev) => rev.submittedById === farmerUserId && rev.status === 'PENDING'
  );

  if (!showEmptyAndHistory && pendingExternal.length === 0 && pendingOwn.length === 0) {
    return null;
  }

  const directlyEditable = farmStatus === 'DRAFT' || farmStatus === 'CORRECTION_REQUESTED';

  async function respond(revisionId: string, decision: 'ACCEPT' | 'DECLINE') {
    setBusyId(revisionId);
    setErrorMsg(null);
    try {
      const reason = declineNotes[revisionId]?.trim() || undefined;
      const res = await portalApiRequest<RespondRevisionResponse>(
        `/farmer/farms/${farmId}/revisions/${revisionId}/respond`,
        {
          method: 'POST',
          accessToken,
          body: { decision, reason },
        }
      );
      const msg =
        res.status === 'DECLINED'
          ? 'Coordinator edit recommendation declined.'
          : res.appliedToFarm
            ? "Coordinator's suggested changes have been applied to your farm."
            : 'Changes accepted and forwarded to TTPS Staff/Admin for live listing review.';
      onResponded(msg);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not save response');
    } finally {
      setBusyId(null);
    }
  }

  const listToRender = showEmptyAndHistory ? revisions : revisions.filter((r) => r.status === 'PENDING');

  return (
    <LayerCard>
      <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <NotePencilIcon size={16} weight="duotone" className="text-emerald-700" />
          <span className="text-sm font-semibold text-kumo-strong">
            Coordinator Suggested Edits &amp; Revision Updates
          </span>
        </div>
        {pendingExternal.length > 0 && (
          <Badge variant="orange">{pendingExternal.length} awaiting your approval</Badge>
        )}
      </LayerCard.Secondary>

      <LayerCard.Primary className="space-y-3">
        {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

        {listToRender.length === 0 ? (
          <p className="text-xs text-kumo-subtle">
            No coordinator edit suggestions or listing revisions yet. If your district coordinator suggests improvements after a visit, you can review and accept or decline them here.
          </p>
        ) : (
          <div className="space-y-3">
            {listToRender.map((rev) => {
              const isExternal = rev.submittedById !== farmerUserId;
              const isPendingRecommendation = isExternal && rev.status === 'PENDING';
              const entries = Object.entries(rev.payload ?? {});

              return (
                <div
                  key={rev.id}
                  className={`space-y-3 rounded-xl border p-4 text-xs ${
                    isPendingRecommendation
                      ? 'border-amber-300 bg-amber-50/60'
                      : 'border-kumo-fill bg-kumo-elevated'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {isExternal ? (
                        <Badge variant={isPendingRecommendation ? 'orange' : rev.status === 'APPROVED' ? 'green' : 'red'}>
                          {rev.status === 'PENDING'
                            ? 'Needs Your Approval'
                            : rev.status === 'APPROVED'
                              ? 'Accepted by You'
                              : 'Declined by You'}
                        </Badge>
                      ) : (
                        <Badge
                          variant={
                            rev.status === 'APPROVED'
                              ? 'green'
                              : rev.status === 'REJECTED'
                                ? 'red'
                                : 'orange'
                          }
                        >
                          {rev.status === 'PENDING'
                            ? 'Pending TTPS Review'
                            : formatRevisionStatusLabel(rev.status)}
                        </Badge>
                      )}
                      <span className="font-medium text-kumo-strong">
                        {isExternal
                          ? `Suggested by ${rev.submittedBy?.fullName || 'District Coordinator'}`
                          : 'Submitted for Verified Listing Update'}
                      </span>
                    </div>
                    <span className="text-kumo-subtle">
                      {new Date(rev.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {entries.length > 0 && (
                    <div className="space-y-2 rounded-lg border border-kumo-fill bg-kumo-base p-3">
                      {entries.map(([fieldKey, suggestedVal]) => {
                        const hasCurrent =
                          currentValues && Object.prototype.hasOwnProperty.call(currentValues, fieldKey);
                        const currentVal = hasCurrent ? currentValues[fieldKey] : undefined;
                        return (
                          <div
                            key={fieldKey}
                            className="grid gap-1 border-b border-kumo-fill/60 pb-2 last:border-b-0 last:pb-0 sm:grid-cols-3"
                          >
                            <div className="font-semibold text-kumo-strong">
                              {formatRevisionFieldLabel(fieldKey)}
                            </div>
                            <div className="sm:col-span-2 space-y-0.5">
                              {hasCurrent && isPendingRecommendation && (
                                <div className="text-[11px] text-kumo-subtle">
                                  Current: {formatFieldValue(currentVal)}
                                </div>
                              )}
                              <div className="text-kumo-default">
                                {hasCurrent && isPendingRecommendation ? (
                                  <span className="font-medium text-emerald-900">
                                    Suggested: {formatFieldValue(suggestedVal)}
                                  </span>
                                ) : (
                                  <span>{formatFieldValue(suggestedVal)}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {rev.reviewReason && (
                    <p className="text-[11px] text-kumo-subtle">Note: {rev.reviewReason}</p>
                  )}

                  {isPendingRecommendation && (
                    <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-end sm:justify-between">
                      <div className="flex-1 max-w-md">
                        <Input
                          label="Optional note (e.g., why declined)"
                          type="text"
                          placeholder="Optional note..."
                          value={declineNotes[rev.id] ?? ''}
                          onChange={(e) =>
                            setDeclineNotes((prev) => ({ ...prev, [rev.id]: e.target.value }))
                          }
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          icon={<CheckCircleIcon size={15} />}
                          loading={busyId === rev.id}
                          disabled={busyId !== null}
                          onClick={() => void respond(rev.id, 'ACCEPT')}
                        >
                          {directlyEditable ? 'Accept & Apply Changes' : 'Accept & Send for Review'}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary-destructive"
                          icon={<XCircleIcon size={15} />}
                          disabled={busyId !== null}
                          onClick={() => void respond(rev.id, 'DECLINE')}
                        >
                          Decline
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </LayerCard.Primary>
    </LayerCard>
  );
}
