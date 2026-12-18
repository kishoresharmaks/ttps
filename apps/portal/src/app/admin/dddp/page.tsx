'use client';

import { Badge, Button, ClipboardText, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  ArrowSquareOutIcon,
  ArrowsLeftRightIcon,
  ClockCounterClockwiseIcon,
  MapPinIcon,
  ProhibitIcon,
  UserPlusIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import {
  CursorPaginationMeta,
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import Link from 'next/link';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { formatDddpStatusLabel } from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface DistrictItem {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

interface DddpUserOption {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  status: string;
  dddpProfile: { id: string; dddpCode: string } | null;
}

interface PendingInviteItem {
  id: string;
  email: string;
  roleCode: string;
  expiresAt: string;
  createdAt: string;
}

interface DddpProfileItem {
  id: string;
  dddpCode: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  districtId: string;
  user: { id: string; fullName: string | null; email: string | null; phone?: string | null };
  district: DistrictItem;
  _count: { assignments: number };
  canChangeDistrict?: boolean;
}

interface QueueFarmItem {
  id: string;
  name: string;
  nameTa: string | null;
  districtId: string;
  status: FarmStatus;
  district: DistrictItem;
}

interface DddpRequestItem {
  id: string;
  status: 'PENDING' | 'ASSIGNED' | 'CANCELLED' | 'REJECTED';
  notes: string | null;
  createdAt: string;
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    city: string | null;
    status: FarmStatus;
    districtId: string;
    district: DistrictItem;
    dddpAssignments?: Array<{
      dddpProfile: {
        id: string;
        dddpCode: string;
        user: { fullName: string | null; email?: string | null };
      };
    }>;
  };
  requestedBy: { id: string; fullName: string | null; email: string | null; phone: string | null };
}

interface ActiveDddpAssignmentItem {
  id: string;
  farmId: string;
  assignedAt: string;
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    status: FarmStatus;
    district: DistrictItem;
  };
  dddpProfile: {
    id: string;
    dddpCode: string;
    status: string;
    user: { id: string; fullName: string | null; email: string | null };
  };
}

interface AssignmentHistoryItem {
  id: string;
  farmId: string;
  assignedAt: string;
  endedAt: string | null;
  endReason: string | null;
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    district: DistrictItem;
  };
  dddpProfile: {
    id: string;
    dddpCode: string;
    user: { fullName: string | null; email?: string | null };
  };
  endedBy: { fullName: string | null } | null;
}

interface DddpRequestsPayload {
  requests: DddpRequestItem[];
  pagination?: CursorPaginationMeta;
  activeAssignments: ActiveDddpAssignmentItem[];
  assignmentHistory?: AssignmentHistoryItem[];
  requestCounts?: { pending: number; assigned: number; rejected: number };
}

function AdminDddpInner({
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [dddpUsers, setDddpUsers] = useState<DddpUserOption[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInviteItem[]>([]);
  const [profiles, setProfiles] = useState<DddpProfileItem[]>([]);
  const [profilesPagination, setProfilesPagination] = useState<CursorPaginationMeta | null>(null);
  const [profilesNav, setProfilesNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [farms, setFarms] = useState<QueueFarmItem[]>([]);
  const [requests, setRequests] = useState<DddpRequestItem[]>([]);
  const [requestsPagination, setRequestsPagination] = useState<CursorPaginationMeta | null>(null);
  const [reqNav, setReqNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [requestCounts, setRequestCounts] = useState({ pending: 0, assigned: 0, rejected: 0 });
  const [activeAssignments, setActiveAssignments] = useState<ActiveDddpAssignmentItem[]>([]);
  const [assignmentHistory, setAssignmentHistory] = useState<AssignmentHistoryItem[]>([]);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Section 1: Invite DDDP User
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteTokenOut, setInviteTokenOut] = useState<string | null>(null);
  const [invitedEmailOut, setInvitedEmailOut] = useState<string | null>(null);

  // Section 2: Create District DDDP Profile
  const [selectedUserId, setSelectedUserId] = useState('');
  const [dddpCode, setDddpCode] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState('');

  // Section 3: Assign / Reassign Farm DDDP
  const [assignFarmId, setAssignFarmId] = useState('');
  const [assignDddpId, setAssignDddpId] = useState('');
  const [assignReason, setAssignReason] = useState('');

  // Section 4: Farmer DDDP Support Requests
  const [reqTab, setReqTab] = useState<'PENDING' | 'ASSIGNED' | 'REJECTED' | 'ALL'>('PENDING');
  const [inlineDddpByReqId, setInlineDddpByReqId] = useState<Record<string, string>>({});
  const [rejectingReqId, setRejectingReqId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Section 5: Active Assignments & History
  const [assignmentView, setAssignmentView] = useState<'active' | 'history'>('active');
  const [unassigningFarmId, setUnassigningFarmId] = useState<string | null>(null);
  const [unassignReason, setUnassignReason] = useState('');

  // Section 6: DDDP Directory
  const [dirSearch, setDirSearch] = useState('');
  const [dirDistrictFilter, setDirDistrictFilter] = useState('');
  const [dirStatusFilter, setDirStatusFilter] = useState<'' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED'>('');
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    profileId: string;
    status: 'INACTIVE' | 'SUSPENDED';
  } | null>(null);
  const [statusChangeReason, setStatusChangeReason] = useState('');
  const [movingDistrictProfileId, setMovingDistrictProfileId] = useState<string | null>(null);
  const [moveTargetDistrictId, setMoveTargetDistrictId] = useState('');
  const [moveDistrictReason, setMoveDistrictReason] = useState('');

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const reqParams = buildCursorQueryParams(reqNav, {
      status: reqTab === 'ALL' ? '' : reqTab,
    });
    const dddpParams = buildCursorQueryParams(profilesNav, {
      districtId: dirDistrictFilter,
      status: dirStatusFilter,
    });
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<DistrictItem[]>('/admin/districts', { accessToken }),
          portalApiRequest<DddpUserOption[]>('/admin/dddp-users', { accessToken }),
          portalApiRequest<{ pendingInvites?: PendingInviteItem[] }>('/admin/users?role=DDDP&limit=50', {
            accessToken,
          }),
          portalApiRequest<{ items: DddpProfileItem[]; pagination: CursorPaginationMeta }>(
            `/ops/dddps?${dddpParams.toString()}`,
            { accessToken }
          ),
          portalApiRequest<{ items: QueueFarmItem[] }>('/ops/farms?limit=100', { accessToken }),
          portalApiRequest<DddpRequestsPayload>(
            `/ops/dddp-requests?${reqParams.toString()}`,
            { accessToken }
          ),
        ]);
      })
      .then(([distRows, userRows, usersRes, profileRes, farmRes, reqData]) => {
        if (!active) return;
        setDistricts(distRows);
        setDddpUsers(userRows);
        setPendingInvites((usersRes.pendingInvites ?? []).filter((inv) => inv.roleCode === 'DDDP'));
        setProfiles(profileRes.items);
        setProfilesPagination(profileRes.pagination);
        setFarms(farmRes.items);
        setRequests(reqData.requests);
        setRequestsPagination(reqData.pagination ?? null);
        setActiveAssignments(reqData.activeAssignments);
        setAssignmentHistory(reqData.assignmentHistory ?? []);
        if (reqData.requestCounts) {
          setRequestCounts(reqData.requestCounts);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg((err as ApiErrorPayload).message || 'Unable to load DDDP governance data');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    accessToken,
    actor?.mfaVerified,
    reloadTick,
    reqTab,
    reqNav,
    profilesNav,
    dirDistrictFilter,
    dirStatusFilter,
  ]);

  async function issueDddpInvite(emailToInvite: string) {
    if (!accessToken || !emailToInvite.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await portalApiRequest<{ inviteToken?: string; email: string }>('/admin/invites', {
        method: 'POST',
        accessToken,
        body: { email: emailToInvite.trim(), roleCode: 'DDDP', districtIds: [] },
      });
      setInviteEmail('');
      setInviteTokenOut(res.inviteToken || null);
      setInvitedEmailOut(res.email);
      setStatusMsg(`DDDP invite created for ${res.email}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to invite DDDP');
    } finally {
      setBusy(false);
    }
  }

  async function handleInviteDddp(event: FormEvent) {
    event.preventDefault();
    await issueDddpInvite(inviteEmail);
  }

  async function handleRevokeInvite(inviteId: string) {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/invites/${inviteId}/revoke`, {
        method: 'POST',
        accessToken,
      });
      setStatusMsg('Pending DDDP invitation revoked.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to revoke invite');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateProfile(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await portalApiRequest<{ dddpCode: string }>('/admin/dddps', {
        method: 'POST',
        accessToken,
        body: {
          userId: selectedUserId,
          dddpCode: dddpCode.trim() || undefined,
          districtId: selectedDistrictId,
        },
      });
      setDddpCode('');
      setSelectedUserId('');
      setSelectedDistrictId('');
      setStatusMsg(`DDDP profile created with ID ${created.dddpCode}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to create DDDP profile');
    } finally {
      setBusy(false);
    }
  }

  async function assignFarmToDddp(farmId: string, dddpProfileId: string, reason?: string) {
    if (!accessToken || !farmId || !dddpProfileId) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/ops/farms/${farmId}/dddp-assign`, {
        method: 'POST',
        accessToken,
        body: {
          dddpProfileId,
          reason: reason?.trim() || undefined,
        },
      });
      setAssignReason('');
      setStatusMsg('DDDP assigned to farm (max 1 active per farm, same district verified).');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to assign DDDP');
    } finally {
      setBusy(false);
    }
  }

  async function handleAssign(event: FormEvent) {
    event.preventDefault();
    await assignFarmToDddp(assignFarmId, assignDddpId, assignReason);
  }

  async function handleRejectRequest(requestId: string) {
    if (!accessToken) return;
    if (rejectReason.trim().length < 3) {
      setErrorMsg('Enter a short reason (at least 3 characters) to reject this request.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/ops/dddp-requests/${requestId}/reject`, {
        method: 'POST',
        accessToken,
        body: { reason: rejectReason.trim() },
      });
      setRejectingReqId(null);
      setRejectReason('');
      setStatusMsg('Farmer DDDP support request rejected and logged.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to reject support request');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusUpdate(
    profileId: string,
    status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED',
    reason?: string
  ) {
    if (!accessToken) return;
    const cleanReason = reason?.trim() || '';
    if (status !== 'ACTIVE' && cleanReason.length < 3) {
      setErrorMsg('Enter an audit reason (min 3 characters) before setting a DDDP INACTIVE or SUSPENDED.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/dddps/${profileId}/status`, {
        method: 'PATCH',
        accessToken,
        body: {
          status,
          reason: status === 'ACTIVE' ? (cleanReason || 'Reactivated by Admin') : cleanReason,
        },
      });
      setPendingStatusChange(null);
      setStatusChangeReason('');
      setStatusMsg(`DDDP status updated to ${status}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update DDDP status');
    } finally {
      setBusy(false);
    }
  }

  async function handleMoveDistrict(profileId: string) {
    if (!accessToken || !moveTargetDistrictId) return;
    if (moveDistrictReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (min 3 characters) before moving a DDDP to another district.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/dddps/${profileId}/district`, {
        method: 'PATCH',
        accessToken,
        body: {
          districtId: moveTargetDistrictId,
          reason: moveDistrictReason.trim(),
        },
      });
      setMovingDistrictProfileId(null);
      setMoveTargetDistrictId('');
      setMoveDistrictReason('');
      setStatusMsg('DDDP profile district updated.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to move DDDP district');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnassign(farmId: string) {
    if (!accessToken) return;
    if (unassignReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before unassigning a DDDP.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/ops/farms/${farmId}/dddp-unassign`, {
        method: 'POST',
        accessToken,
        body: { reason: unassignReason.trim() },
      });
      setUnassignReason('');
      setUnassigningFarmId(null);
      setStatusMsg('DDDP assignment ended and archived to audit history.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to unassign DDDP');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/admin/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  // Merge eligible farms with any request/assignment farms so district resolution always matches.
  const eligibleFarmMap = new Map<string, QueueFarmItem>();
  for (const f of farms) {
    if (f.status !== 'SUSPENDED' && f.status !== 'REJECTED') {
      eligibleFarmMap.set(f.id, f);
    }
  }
  for (const reqItem of requests) {
    if (
      reqItem.farm.status !== 'SUSPENDED' &&
      reqItem.farm.status !== 'REJECTED' &&
      !eligibleFarmMap.has(reqItem.farm.id)
    ) {
      eligibleFarmMap.set(reqItem.farm.id, {
        id: reqItem.farm.id,
        name: reqItem.farm.name,
        nameTa: reqItem.farm.nameTa,
        districtId: reqItem.farm.districtId,
        status: reqItem.farm.status,
        district: reqItem.farm.district,
      });
    }
  }
  for (const asgn of activeAssignments) {
    if (!eligibleFarmMap.has(asgn.farm.id)) {
      eligibleFarmMap.set(asgn.farm.id, {
        id: asgn.farm.id,
        name: asgn.farm.name,
        nameTa: asgn.farm.nameTa,
        districtId: asgn.farm.district.id,
        status: asgn.farm.status,
        district: asgn.farm.district,
      });
    }
  }
  const eligibleFarms = Array.from(eligibleFarmMap.values());
  const activeAssignmentByFarmId = new Map(activeAssignments.map((a) => [a.farmId, a]));

  const selectedFarm = eligibleFarms.find((f) => f.id === assignFarmId) || null;
  const currentAssignmentForSelectedFarm = assignFarmId
    ? activeAssignmentByFarmId.get(assignFarmId) ?? null
    : null;
  const eligibleDddps = selectedFarm
    ? profiles.filter((p) => p.status === 'ACTIVE' && p.districtId === selectedFarm.districtId)
    : profiles.filter((p) => p.status === 'ACTIVE');

  const unprofiledDddpUsers = dddpUsers.filter((u) => !u.dddpProfile);

  const filteredProfiles = profiles.filter((p) => {
    if (dirDistrictFilter && p.districtId !== dirDistrictFilter) return false;
    if (dirStatusFilter && p.status !== dirStatusFilter) return false;
    if (dirSearch.trim()) {
      const q = dirSearch.trim().toLowerCase();
      const hay = `${p.dddpCode} ${p.user.fullName ?? ''} ${p.user.email ?? ''} ${p.district.nameEn}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const activationUrl =
    inviteTokenOut && typeof window !== 'undefined'
      ? `${window.location.origin}/accept-invite?token=${encodeURIComponent(inviteTokenOut)}`
      : null;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Manual DDDP Assignment"
        subtitle="Invite field coordinators, create district-bound DDDP profiles, and pair one active DDDP per farm within the same district."
        icon={<UsersThreeIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {inviteTokenOut && (
        <ConsoleSection
          title={`DDDP Invite Ready${invitedEmailOut ? ` · ${invitedEmailOut}` : ''}`}
          description="Share either the one-click activation link or the raw token with the invited coordinator."
        >
          <div className="space-y-3">
            {activationUrl && (
              <div>
                <div className="mb-1 text-xs font-medium text-kumo-subtle">Activation Link</div>
                <ClipboardText text={activationUrl} size="base" />
              </div>
            )}
            <div>
              <div className="mb-1 text-xs font-medium text-kumo-subtle">Invite Token</div>
              <ClipboardText text={inviteTokenOut} size="base" />
            </div>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => {
                setInviteTokenOut(null);
                setInvitedEmailOut(null);
              }}
            >
              Dismiss
            </Button>
          </div>
        </ConsoleSection>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* 1. Invite DDDP User */}
        <ConsoleSection
          title="1. Invite DDDP User"
          description="Creates a 72-hour onboarding invite so a field coordinator can set their password via /accept-invite."
        >
          <form onSubmit={handleInviteDddp} className="space-y-3">
            <Input
              label="DDDP email"
              type="email"
              required
              placeholder="dddp@example.com"
              className="w-full"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
            <Button
              type="submit"
              variant="primary"
              loading={busy}
              disabled={busy}
              icon={<UserPlusIcon size={15} />}
            >
              Send DDDP Invite
            </Button>
          </form>

          {pendingInvites.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-kumo-fill pt-3">
              <div className="text-xs font-semibold text-kumo-strong">
                Pending DDDP Invites ({pendingInvites.length})
              </div>
              <div className="space-y-1.5">
                {pendingInvites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-kumo-strong">{inv.email}</div>
                      <div className="text-[11px] text-kumo-subtle">
                        Expires {new Date(inv.expiresAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => issueDddpInvite(inv.email)}
                      >
                        Re-issue
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary-destructive"
                        disabled={busy}
                        onClick={() => handleRevokeInvite(inv.id)}
                      >
                        Revoke
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ConsoleSection>

        {/* 2. Create District DDDP Profile */}
        <ConsoleSection
          title="2. Create District DDDP Profile"
          description="Bind an activated DDDP user account to a single Tamil Nadu district."
        >
          <form onSubmit={handleCreateProfile} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle">DDDP User</label>
              <select
                required
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
              >
                <option value="">
                  {unprofiledDddpUsers.length === 0
                    ? 'No unprofiled DDDP accounts waiting…'
                    : 'Select DDDP user without profile...'}
                </option>
                {unprofiledDddpUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName || u.email} ({u.email})
                  </option>
                ))}
              </select>
              {unprofiledDddpUsers.length === 0 && (
                <p className="mt-1 text-[11px] text-kumo-subtle">
                  All {dddpUsers.length} activated DDDP account(s) already have a district profile.
                  Invited users appear here once they activate their link.
                </p>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 items-start">
              <div className="min-w-0">
                <Input
                  label="Custom DDDP ID (optional)"
                  type="text"
                  className="w-full min-w-0"
                  placeholder="Auto: TTPS-DDDP-000001"
                  value={dddpCode}
                  onChange={(e) => setDddpCode(e.target.value)}
                />
                <p className="mt-1 text-[11px] text-kumo-subtle">
                  Leave blank to auto-assign the next sequential TTPS-DDDP ID.
                </p>
              </div>
              <div className="min-w-0">
                <label className="mb-1.5 block text-sm font-medium text-kumo-default">District</label>
                <select
                  required
                  value={selectedDistrictId}
                  onChange={(e) => setSelectedDistrictId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 text-sm text-kumo-default"
                >
                  <option value="">Select district...</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)} ({d.state})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Button
              type="submit"
              variant="secondary"
              loading={busy}
              disabled={busy || unprofiledDddpUsers.length === 0}
            >
              Create DDDP Profile
            </Button>
          </form>
        </ConsoleSection>
      </div>

      {/* 3. Assign / Reassign Farm DDDP */}
      <div id="assign-dddp-section">
        <ConsoleSection
          title="3. Assign / Reassign Farm DDDP"
          description="Only eligible (non-rejected, non-suspended) farms and ACTIVE same-district coordinators are selectable."
        >
          <form onSubmit={handleAssign} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3 items-end">
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-kumo-subtle">Farm</label>
                  {selectedFarm && (
                    <Link
                      href={`/admin/farms/${selectedFarm.id}`}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                    >
                      <span>Open Farm</span>
                      <ArrowSquareOutIcon size={11} />
                    </Link>
                  )}
                </div>
                <select
                  required
                  value={assignFarmId}
                  onChange={(e) => {
                    setAssignFarmId(e.target.value);
                    setAssignDddpId('');
                  }}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="">Select Farm...</option>
                  {eligibleFarms.map((f) => {
                    const current = activeAssignmentByFarmId.get(f.id);
                    return (
                      <option key={f.id} value={f.id}>
                        {pickBilingualText({ en: f.name, ta: f.nameTa }, locale)} —{' '}
                        {pickBilingualText({ en: f.district.nameEn, ta: f.district.nameTa }, locale)} ·{' '}
                        {t.farmerPortal.farms.statuses[f.status]}
                        {current ? ` [Assigned: ${current.dddpProfile.dddpCode}]` : ' [Unassigned]'}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                  Same-District ACTIVE DDDP
                </label>
                <select
                  required
                  value={assignDddpId}
                  onChange={(e) => setAssignDddpId(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="">
                    {selectedFarm && eligibleDddps.length === 0
                      ? 'No ACTIVE DDDP in this district'
                      : 'Select same-district ACTIVE DDDP...'}
                  </option>
                  {eligibleDddps.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.dddpCode} — {p.user.fullName || p.user.email} (
                      {pickBilingualText({ en: p.district.nameEn, ta: p.district.nameTa }, locale)})
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Assignment / Reassignment Note"
                type="text"
                placeholder="Reason or instructions (optional)"
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
              />
            </div>

            {selectedFarm && currentAssignmentForSelectedFarm && (
              <ConsoleAlert
                variant="info"
                description={`Currently assigned to ${currentAssignmentForSelectedFarm.dddpProfile.dddpCode} (${
                  currentAssignmentForSelectedFarm.dddpProfile.user.fullName ||
                  currentAssignmentForSelectedFarm.dddpProfile.user.email
                }). Saving will archive the previous assignment and switch to the newly selected DDDP.`}
              />
            )}

            {selectedFarm && eligibleDddps.length === 0 && (
              <ConsoleAlert
                variant="alert"
                description={`No ACTIVE DDDP coordinators exist in ${pickBilingualText(
                  { en: selectedFarm.district.nameEn, ta: selectedFarm.district.nameTa },
                  locale
                )}. Create a profile in Section 2 or activate an existing coordinator in Section 6.`}
              />
            )}

            <Button
              type="submit"
              variant="primary"
              loading={busy}
              disabled={busy || !assignFarmId || !assignDddpId}
            >
              {currentAssignmentForSelectedFarm ? 'Reassign DDDP' : 'Assign DDDP'}
            </Button>
          </form>
        </ConsoleSection>
      </div>

      {loading && <ConsoleLoading label={t.common.loading} />}

      {/* 4. Farmer DDDP Support Requests */}
      <ConsoleSection
        title={`Farmer DDDP Support Requests (${requestCounts.pending} pending)`}
        description="Assign an active same-district coordinator inline, reject invalid requests, or prefill the form above."
        actions={
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['PENDING', `Pending (${requestCounts.pending})`],
                ['ASSIGNED', `Assigned (${requestCounts.assigned})`],
                ['REJECTED', `Rejected (${requestCounts.rejected})`],
                ['ALL', 'All'],
              ] as const
            ).map(([tabKey, label]) => (
              <Button
                key={tabKey}
                size="xs"
                variant={reqTab === tabKey ? 'primary' : 'secondary'}
                onClick={() => {
                  setReqTab(tabKey);
                  setReqNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        }
      >
        {requests.length === 0 ? (
          <p className="text-xs text-kumo-subtle">
            No farmer DDDP support requests in the selected tab.
          </p>
        ) : (
          <div className="space-y-2.5 text-xs">
            {requests.map((reqItem) => {
              const districtActiveDddps = profiles.filter(
                (p) => p.status === 'ACTIVE' && p.districtId === reqItem.farm.districtId
              );
              const selectedInlineDddp =
                inlineDddpByReqId[reqItem.id] ?? districtActiveDddps[0]?.id ?? '';
              const currentFarmAssignment = reqItem.farm.dddpAssignments?.[0];
              const isRejectingThis = rejectingReqId === reqItem.id;

              return (
                <div
                  key={reqItem.id}
                  className="space-y-2.5 rounded-lg border border-kumo-fill bg-kumo-elevated p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/admin/farms/${reqItem.farm.id}`}
                          className="font-semibold text-kumo-strong hover:underline"
                        >
                          {pickBilingualText(
                            { en: reqItem.farm.name, ta: reqItem.farm.nameTa },
                            locale
                          )}
                        </Link>
                        <Badge
                          variant={
                            reqItem.status === 'PENDING'
                              ? 'warning'
                              : reqItem.status === 'ASSIGNED'
                                ? 'green'
                                : 'red'
                          }
                        >
                          {reqItem.status}
                        </Badge>
                        <span className="text-kumo-subtle">
                          {pickBilingualText(
                            { en: reqItem.farm.district.nameEn, ta: reqItem.farm.district.nameTa },
                            locale
                          )}
                          {reqItem.farm.city ? ` · ${reqItem.farm.city}` : ''}
                        </span>
                      </div>
                      <div className="text-kumo-subtle">
                        Requested by{' '}
                        {reqItem.requestedBy.fullName ||
                          reqItem.requestedBy.email ||
                          reqItem.requestedBy.phone}{' '}
                        · {new Date(reqItem.createdAt).toLocaleString()}
                      </div>
                      {reqItem.notes && (
                        <div className="text-kumo-default">Farmer note: {reqItem.notes}</div>
                      )}
                      {currentFarmAssignment && (
                        <div className="text-emerald-800">
                          Current DDDP: {currentFarmAssignment.dddpProfile.dddpCode} (
                          {currentFarmAssignment.dddpProfile.user.fullName ||
                            currentFarmAssignment.dddpProfile.user.email}
                          )
                        </div>
                      )}
                    </div>

                    {reqItem.status === 'PENDING' && (
                      <div className="flex flex-wrap items-center gap-2">
                        {districtActiveDddps.length > 0 ? (
                          <>
                            <select
                              aria-label="Choose same-district DDDP"
                              value={selectedInlineDddp}
                              onChange={(e) =>
                                setInlineDddpByReqId((prev) => ({
                                  ...prev,
                                  [reqItem.id]: e.target.value,
                                }))
                              }
                              className="h-8 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
                            >
                              {districtActiveDddps.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.dddpCode} — {p.user.fullName || p.user.email}
                                </option>
                              ))}
                            </select>
                            <Button
                              size="xs"
                              variant="primary"
                              disabled={busy || !selectedInlineDddp}
                              onClick={() =>
                                assignFarmToDddp(
                                  reqItem.farm.id,
                                  selectedInlineDddp,
                                  'Assigned from farmer support request'
                                )
                              }
                            >
                              Assign Now
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              setAssignFarmId(reqItem.farm.id);
                              setAssignDddpId('');
                              document
                                .getElementById('assign-dddp-section')
                                ?.scrollIntoView({ behavior: 'smooth' });
                            }}
                          >
                            Prefill Form (No Active DDDP)
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="secondary-destructive"
                          disabled={busy}
                          icon={<ProhibitIcon size={12} />}
                          onClick={() => {
                            setRejectingReqId(isRejectingThis ? null : reqItem.id);
                            setRejectReason('');
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>

                  {isRejectingThis && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-kumo-fill pt-2">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Audit reason for rejecting this request (min 3 chars)..."
                        className="h-8 flex-1 min-w-[220px] rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
                      />
                      <Button
                        size="xs"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => handleRejectRequest(reqItem.id)}
                      >
                        Confirm Reject
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => {
                          setRejectingReqId(null);
                          setRejectReason('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <CursorPaginationBar
          itemCount={requests.length}
          pagination={requestsPagination}
          nav={reqNav}
          loading={loading}
          itemLabel="requests"
          onChange={setReqNav}
        />
      </ConsoleSection>

      {/* 5. Active Farm-DDDP Assignments & Assignment History */}
      <ConsoleSection
        title={`Farm–DDDP Assignments (${activeAssignments.length} active · ${assignmentHistory.length} ended)`}
        description="Unassigning or reassigning always preserves complete historical records."
        actions={
          <div className="flex gap-1.5">
            <Button
              size="xs"
              variant={assignmentView === 'active' ? 'primary' : 'secondary'}
              onClick={() => setAssignmentView('active')}
            >
              Active ({activeAssignments.length})
            </Button>
            <Button
              size="xs"
              variant={assignmentView === 'history' ? 'primary' : 'secondary'}
              icon={<ClockCounterClockwiseIcon size={13} />}
              onClick={() => setAssignmentView('history')}
            >
              History ({assignmentHistory.length})
            </Button>
          </div>
        }
      >
        {assignmentView === 'active' ? (
          activeAssignments.length === 0 ? (
            <p className="text-xs text-kumo-subtle">No active farm-DDDP assignments.</p>
          ) : (
            <LayerCard className="overflow-hidden p-0">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>Farm</Table.Head>
                    <Table.Head>District</Table.Head>
                    <Table.Head>Assigned DDDP</Table.Head>
                    <Table.Head>Since</Table.Head>
                    <Table.Head>Actions</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {activeAssignments.map((asgn) => {
                    const isEndingThis = unassigningFarmId === asgn.farmId;
                    return (
                      <Table.Row key={asgn.id}>
                        <Table.Cell className="font-semibold text-kumo-strong">
                          <Link href={`/admin/farms/${asgn.farmId}`} className="hover:underline">
                            {pickBilingualText(
                              { en: asgn.farm.name, ta: asgn.farm.nameTa },
                              locale
                            )}
                          </Link>
                        </Table.Cell>
                        <Table.Cell className="text-xs text-kumo-subtle">
                          {pickBilingualText(
                            { en: asgn.farm.district.nameEn, ta: asgn.farm.district.nameTa },
                            locale
                          )}
                        </Table.Cell>
                        <Table.Cell className="text-xs">
                          <span className="font-mono font-semibold">{asgn.dddpProfile.dddpCode}</span>{' '}
                          · {asgn.dddpProfile.user.fullName || asgn.dddpProfile.user.email}
                        </Table.Cell>
                        <Table.Cell className="text-xs text-kumo-subtle tabular-nums">
                          {new Date(asgn.assignedAt).toLocaleDateString()}
                        </Table.Cell>
                        <Table.Cell>
                          {isEndingThis ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="text"
                                value={unassignReason}
                                onChange={(e) => setUnassignReason(e.target.value)}
                                placeholder="Audit reason (min 3 chars)"
                                className="h-7 w-48 rounded border border-kumo-fill bg-kumo-base px-2 text-xs text-kumo-default"
                              />
                              <Button
                                size="xs"
                                variant="destructive"
                                disabled={busy}
                                onClick={() => handleUnassign(asgn.farmId)}
                              >
                                Confirm
                              </Button>
                              <Button
                                size="xs"
                                variant="secondary"
                                onClick={() => {
                                  setUnassigningFarmId(null);
                                  setUnassignReason('');
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="xs"
                                variant="secondary"
                                icon={<ArrowsLeftRightIcon size={12} />}
                                onClick={() => {
                                  setAssignFarmId(asgn.farmId);
                                  setAssignDddpId('');
                                  document
                                    .getElementById('assign-dddp-section')
                                    ?.scrollIntoView({ behavior: 'smooth' });
                                }}
                              >
                                Reassign
                              </Button>
                              <Button
                                size="xs"
                                variant="secondary-destructive"
                                disabled={busy}
                                onClick={() => {
                                  setUnassigningFarmId(asgn.farmId);
                                  setUnassignReason('');
                                }}
                              >
                                Unassign
                              </Button>
                            </div>
                          )}
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table>
            </LayerCard>
          )
        ) : assignmentHistory.length === 0 ? (
          <p className="text-xs text-kumo-subtle">No ended DDDP assignment history recorded yet.</p>
        ) : (
          <LayerCard className="overflow-hidden p-0">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Farm</Table.Head>
                  <Table.Head>District</Table.Head>
                  <Table.Head>Former DDDP</Table.Head>
                  <Table.Head>Period</Table.Head>
                  <Table.Head>End Reason & By</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {assignmentHistory.map((hist) => (
                  <Table.Row key={hist.id}>
                    <Table.Cell className="font-semibold text-kumo-strong">
                      <Link href={`/admin/farms/${hist.farmId}`} className="hover:underline">
                        {pickBilingualText({ en: hist.farm.name, ta: hist.farm.nameTa }, locale)}
                      </Link>
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">
                      {pickBilingualText(
                        { en: hist.farm.district.nameEn, ta: hist.farm.district.nameTa },
                        locale
                      )}
                    </Table.Cell>
                    <Table.Cell className="text-xs">
                      <span className="font-mono font-semibold">{hist.dddpProfile.dddpCode}</span> ·{' '}
                      {hist.dddpProfile.user.fullName || hist.dddpProfile.user.email}
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle tabular-nums">
                      {new Date(hist.assignedAt).toLocaleDateString()} →{' '}
                      {hist.endedAt ? new Date(hist.endedAt).toLocaleDateString() : 'Ended'}
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">
                      <div>{hist.endReason || 'Ended'}</div>
                      {hist.endedBy?.fullName && (
                        <div className="text-[11px]">By {hist.endedBy.fullName}</div>
                      )}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </LayerCard>
        )}
      </ConsoleSection>

      {/* 6. DDDP Directory */}
      <ConsoleSection
        title={`DDDP Directory (${filteredProfiles.length} shown · ${profilesPagination?.total ?? profiles.length} total)`}
        description="Search coordinators, move unassigned coordinators across districts, or pause/suspend accounts with audit trails."
      >
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          <Input
            label="Search DDDP"
            type="text"
            placeholder="Code, name, or email..."
            value={dirSearch}
            onChange={(e) => setDirSearch(e.target.value)}
          />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-kumo-default">
              Filter District
            </label>
            <select
              value={dirDistrictFilter}
              onChange={(e) => {
                setDirDistrictFilter(e.target.value);
                setProfilesNav((prev) => resetCursorNav(prev.limit));
              }}
              className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 text-sm text-kumo-default"
            >
              <option value="">All districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-kumo-default">
              Filter Status
            </label>
            <select
              value={dirStatusFilter}
              onChange={(e) => {
                setDirStatusFilter(e.target.value as '' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED');
                setProfilesNav((prev) => resetCursorNav(prev.limit));
              }}
              className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 text-sm text-kumo-default"
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
            </select>
          </div>
        </div>

        <LayerCard className="overflow-hidden p-0">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Code & Member</Table.Head>
                <Table.Head>District</Table.Head>
                <Table.Head>Status</Table.Head>
                <Table.Head>Active Farms</Table.Head>
                <Table.Head>Actions</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {filteredProfiles.map((p) => {
                const isStatusConfirmOpen = pendingStatusChange?.profileId === p.id;
                const isMovingDistrict = movingDistrictProfileId === p.id;
                return (
                  <Table.Row key={p.id}>
                    <Table.Cell>
                      <div className="font-semibold text-kumo-strong">
                        <span className="font-mono">{p.dddpCode}</span> ·{' '}
                        {p.user.fullName || p.user.email}
                      </div>
                      {p.user.email && (
                        <div className="text-[11px] text-kumo-subtle">{p.user.email}</div>
                      )}
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">
                      <div>
                        {pickBilingualText(
                          { en: p.district.nameEn, ta: p.district.nameTa },
                          locale
                        )}
                      </div>
                      {isMovingDistrict ? (
                        <div className="mt-2 space-y-1.5 rounded border border-kumo-fill bg-kumo-elevated p-2">
                          <select
                            value={moveTargetDistrictId}
                            onChange={(e) => setMoveTargetDistrictId(e.target.value)}
                            className="h-7 w-full rounded border border-kumo-fill bg-kumo-base px-2 text-xs text-kumo-default"
                          >
                            <option value="">Select new district...</option>
                            {districts
                              .filter((d) => d.id !== p.districtId)
                              .map((d) => (
                                <option key={d.id} value={d.id}>
                                  {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}
                                </option>
                              ))}
                          </select>
                          <input
                            type="text"
                            value={moveDistrictReason}
                            onChange={(e) => setMoveDistrictReason(e.target.value)}
                            placeholder="Audit reason (min 3 chars)"
                            className="h-7 w-full rounded border border-kumo-fill bg-kumo-base px-2 text-xs text-kumo-default"
                          />
                          <div className="flex gap-1.5">
                            <Button
                              size="xs"
                              variant="primary"
                              disabled={busy || !moveTargetDistrictId}
                              onClick={() => handleMoveDistrict(p.id)}
                            >
                              Save Move
                            </Button>
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => {
                                setMovingDistrictProfileId(null);
                                setMoveTargetDistrictId('');
                                setMoveDistrictReason('');
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={p.canChangeDistrict === false || p._count.assignments > 0}
                          title={
                            p.canChangeDistrict === false || p._count.assignments > 0
                              ? 'District is locked because this DDDP has assignment history'
                              : 'Change coordinator district'
                          }
                          onClick={() => {
                            setMovingDistrictProfileId(p.id);
                            setMoveTargetDistrictId('');
                            setMoveDistrictReason('');
                          }}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline disabled:cursor-not-allowed disabled:text-kumo-subtle disabled:no-underline"
                        >
                          <MapPinIcon size={11} />
                          <span>
                            {p.canChangeDistrict === false || p._count.assignments > 0
                              ? 'District locked (has history)'
                              : 'Move district'}
                          </span>
                        </button>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      <Badge
                        variant={
                          p.status === 'ACTIVE'
                            ? 'green'
                            : p.status === 'SUSPENDED'
                              ? 'red'
                              : 'neutral'
                        }
                      >
                        {formatDddpStatusLabel(p.status)}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell className="tabular-nums text-xs">{p._count.assignments}</Table.Cell>
                    <Table.Cell>
                      {isStatusConfirmOpen ? (
                        <div className="space-y-1.5 rounded border border-amber-300 bg-amber-50 p-2 text-xs">
                          <div className="font-medium text-amber-900">
                            Confirm {pendingStatusChange.status}
                            {p._count.assignments > 0
                              ? ` (auto-closes ${p._count.assignments} active farm assignment${
                                  p._count.assignments === 1 ? '' : 's'
                                })`
                              : ''}
                          </div>
                          <input
                            type="text"
                            value={statusChangeReason}
                            onChange={(e) => setStatusChangeReason(e.target.value)}
                            placeholder="Required audit reason (min 3 chars)"
                            className="h-7 w-full rounded border border-amber-300 bg-white px-2 text-xs text-kumo-default"
                          />
                          <div className="flex gap-1.5">
                            <Button
                              size="xs"
                              variant="destructive"
                              disabled={busy}
                              onClick={() =>
                                handleStatusUpdate(
                                  p.id,
                                  pendingStatusChange.status,
                                  statusChangeReason
                                )
                              }
                            >
                              Confirm {pendingStatusChange.status}
                            </Button>
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => {
                                setPendingStatusChange(null);
                                setStatusChangeReason('');
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {p.status !== 'ACTIVE' && (
                            <Button
                              size="xs"
                              variant="primary"
                              disabled={busy}
                              onClick={() => handleStatusUpdate(p.id, 'ACTIVE')}
                            >
                              Set ACTIVE
                            </Button>
                          )}
                          {p.status !== 'INACTIVE' && (
                            <Button
                              size="xs"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => {
                                setPendingStatusChange({ profileId: p.id, status: 'INACTIVE' });
                                setStatusChangeReason('');
                              }}
                            >
                              Set INACTIVE
                            </Button>
                          )}
                          {p.status !== 'SUSPENDED' && (
                            <Button
                              size="xs"
                              variant="secondary-destructive"
                              disabled={busy}
                              onClick={() => {
                                setPendingStatusChange({ profileId: p.id, status: 'SUSPENDED' });
                                setStatusChangeReason('');
                              }}
                            >
                              Set SUSPENDED
                            </Button>
                          )}
                        </div>
                      )}
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table>
        </LayerCard>
        <CursorPaginationBar
          itemCount={filteredProfiles.length}
          pagination={profilesPagination}
          nav={profilesNav}
          loading={loading}
          itemLabel="coordinators"
          onChange={setProfilesNav}
        />
      </ConsoleSection>
    </div>
  );
}

export default function AdminDddpPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminDddpInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
