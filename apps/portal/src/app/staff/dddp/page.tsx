'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import { PlusIcon, UsersThreeIcon } from '@phosphor-icons/react';
import {
  CursorPaginationMeta,
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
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
  ConsoleEmpty,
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

interface DddpProfileItem {
  id: string;
  dddpCode: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  districtId: string;
  user: { id: string; fullName: string | null; email: string | null };
  district: DistrictItem;
  _count: { assignments: number };
}

interface QueueFarmItem {
  id: string;
  name: string;
  nameTa: string | null;
  districtId: string;
  status: FarmStatus;
  district: DistrictItem;
}

interface PendingDddpRequestItem {
  id: string;
  notes: string | null;
  createdAt: string;
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    status: FarmStatus;
    districtId: string;
    district: DistrictItem;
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

function StaffDddpInner({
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
  const [profiles, setProfiles] = useState<DddpProfileItem[]>([]);
  const [profilesPagination, setProfilesPagination] = useState<CursorPaginationMeta | null>(null);
  const [profilesNav, setProfilesNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [farms, setFarms] = useState<QueueFarmItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingDddpRequestItem[]>([]);
  const [requestsPagination, setRequestsPagination] = useState<CursorPaginationMeta | null>(null);
  const [requestsNav, setRequestsNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [activeAssignments, setActiveAssignments] = useState<ActiveDddpAssignmentItem[]>([]);

  const [requestDddpByReqId, setRequestDddpByReqId] = useState<Record<string, string>>({});
  const [showManualAssign, setShowManualAssign] = useState(false);
  const [assignFarmId, setAssignFarmId] = useState('');
  const [assignDddpId, setAssignDddpId] = useState('');
  const [assignReason, setAssignReason] = useState('');

  const [endingFarmId, setEndingFarmId] = useState<string | null>(null);
  const [endReason, setEndReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const dddpParams = buildCursorQueryParams(profilesNav);
    const reqParams = buildCursorQueryParams(requestsNav, { status: 'PENDING' });
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<{ items: DddpProfileItem[]; pagination: CursorPaginationMeta }>(
            `/ops/dddps?${dddpParams.toString()}`,
            { accessToken }
          ),
          portalApiRequest<{ items: QueueFarmItem[] }>('/ops/farms?limit=100', { accessToken }),
          portalApiRequest<{
            requests: PendingDddpRequestItem[];
            pagination: CursorPaginationMeta;
            activeAssignments: ActiveDddpAssignmentItem[];
          }>(`/ops/dddp-requests?${reqParams.toString()}`, { accessToken }),
        ]);
      })
      .then(([profileRes, farmRes, reqData]) => {
        if (!active) return;
        setProfiles(profileRes.items);
        setProfilesPagination(profileRes.pagination);
        setFarms(farmRes.items);
        setPendingRequests(reqData.requests);
        setRequestsPagination(reqData.pagination);
        setActiveAssignments(reqData.activeAssignments);
      })
      .catch((err) => {
        if (active)
          setErrorMsg((err as ApiErrorPayload).message || 'Unable to load field coordinator data');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, profilesNav, requestsNav, reloadTick]);

  async function assignCoordinator(farmId: string, dddpProfileId: string, reason?: string) {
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
      setAssignFarmId('');
      setAssignDddpId('');
      setShowManualAssign(false);
      setStatusMsg('Field coordinator assigned to this farm.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not assign field coordinator');
    } finally {
      setBusy(false);
    }
  }

  async function handleManualAssign(event: FormEvent) {
    event.preventDefault();
    await assignCoordinator(assignFarmId, assignDddpId, assignReason);
  }

  async function handleEndAssignment(farmId: string) {
    if (!accessToken) return;
    if (endReason.trim().length < 3) {
      setErrorMsg('Please write a short reason (at least 3 characters) before ending this assignment.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/ops/farms/${farmId}/dddp-unassign`, {
        method: 'POST',
        accessToken,
        body: { reason: endReason.trim() },
      });
      setEndReason('');
      setEndingFarmId(null);
      setStatusMsg('Coordinator assignment ended and saved in history.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not end assignment');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/staff/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  const canAssign = actor.permissions.includes('dddp.assign');
  const canReassign = actor.permissions.includes('dddp.reassign');
  const selectedFarm = farms.find((f) => f.id === assignFarmId) || null;
  const eligibleManualDddps = selectedFarm
    ? profiles.filter((p) => p.status === 'ACTIVE' && p.districtId === selectedFarm.districtId)
    : profiles.filter((p) => p.status === 'ACTIVE');

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.staffEyebrow}
        title="District Field Coordinators (DDDP)"
        subtitle="See farmers asking for local help, active coordinator assignments, and available field coordinators in your districts."
        icon={<UsersThreeIcon size={20} weight="duotone" />}
        meta={
          <Badge variant={canAssign ? 'green' : 'neutral'}>
            {canAssign ? 'Can Assign Coordinators' : 'View-Only Access'}
          </Badge>
        }
        actions={
          canAssign ? (
            <Button
              type="button"
              variant={showManualAssign ? 'secondary' : 'primary'}
              icon={<PlusIcon size={14} />}
              onClick={() => setShowManualAssign((v) => !v)}
            >
              {showManualAssign ? 'Close Form' : 'Assign Coordinator to Farm'}
            </Button>
          ) : undefined
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {canAssign && showManualAssign && (
        <ConsoleSection
          title="Assign or Change Coordinator for Any Farm"
          description="Only active coordinators in the exact same district as the farm can be chosen."
        >
          <form onSubmit={handleManualAssign} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3 items-end">
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                  Farm in Your District
                </label>
                <select
                  required
                  value={assignFarmId}
                  onChange={(e) => {
                    setAssignFarmId(e.target.value);
                    setAssignDddpId('');
                  }}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="">Choose a farm...</option>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {pickBilingualText({ en: f.name, ta: f.nameTa }, locale)} —{' '}
                      {pickBilingualText({ en: f.district.nameEn, ta: f.district.nameTa }, locale)} (
                      {t.farmerPortal.farms.statuses[f.status] ?? f.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                  Available Coordinator
                </label>
                <select
                  required
                  value={assignDddpId}
                  onChange={(e) => setAssignDddpId(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="">Choose a coordinator...</option>
                  {eligibleManualDddps.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.user.fullName || p.user.email} ({p.dddpCode})
                    </option>
                  ))}
                </select>
              </div>
              <Input
                label="Note (Optional)"
                type="text"
                className="w-full min-w-0"
                placeholder="Optional note..."
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
              />
            </div>
            <Button type="submit" variant="primary" loading={busy} disabled={busy}>
              Save Assignment
            </Button>
          </form>
        </ConsoleSection>
      )}

      {loading && <ConsoleLoading label={t.common.loading} />}

      <ConsoleSection
        title={`Farmers Asking for Help (${pendingRequests.length})`}
        description="Farmers waiting for a local field coordinator visit or guidance."
      >
        {pendingRequests.length === 0 ? (
          <ConsoleEmpty
            icon={<UsersThreeIcon size={28} className="text-kumo-subtle" />}
            title="No Waiting Requests"
            description="No farmers in your districts are waiting for coordinator support right now."
          />
        ) : (
          <div className="space-y-3 text-xs">
            {pendingRequests.map((reqItem) => {
              const districtCoordinators = profiles.filter(
                (p) => p.status === 'ACTIVE' && p.districtId === reqItem.farm.districtId
              );
              const pickedId = requestDddpByReqId[reqItem.id] ?? '';
              return (
                <div
                  key={reqItem.id}
                  className="flex flex-col gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5 md:flex-row md:items-center md:justify-between"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-kumo-strong">
                      {pickBilingualText({ en: reqItem.farm.name, ta: reqItem.farm.nameTa }, locale)} ·{' '}
                      {pickBilingualText(
                        { en: reqItem.farm.district.nameEn, ta: reqItem.farm.district.nameTa },
                        locale
                      )}
                    </div>
                    <div className="text-kumo-subtle">
                      Farmer:{' '}
                      {reqItem.requestedBy.fullName ||
                        reqItem.requestedBy.email ||
                        reqItem.requestedBy.phone}{' '}
                      · Requested {new Date(reqItem.createdAt).toLocaleDateString()}
                    </div>
                    {reqItem.notes && <div className="text-kumo-default">“{reqItem.notes}”</div>}
                  </div>
                  {canAssign ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={pickedId}
                        onChange={(e) =>
                          setRequestDddpByReqId((prev) => ({
                            ...prev,
                            [reqItem.id]: e.target.value,
                          }))
                        }
                        className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
                      >
                        <option value="">Choose coordinator...</option>
                        {districtCoordinators.map((coord) => (
                          <option key={coord.id} value={coord.id}>
                            {coord.user.fullName || coord.user.email} ({coord.dddpCode})
                          </option>
                        ))}
                      </select>
                      <Button
                        size="xs"
                        variant="primary"
                        disabled={busy || !pickedId}
                        onClick={() => assignCoordinator(reqItem.farm.id, pickedId)}
                      >
                        Assign
                      </Button>
                    </div>
                  ) : (
                    <span className="text-kumo-subtle">Awaiting Admin assignment</span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <CursorPaginationBar
          itemCount={pendingRequests.length}
          pagination={requestsPagination}
          nav={requestsNav}
          loading={loading}
          itemLabel="requests"
          onChange={setRequestsNav}
        />
      </ConsoleSection>

      <ConsoleSection title={`Currently Assigned Farms (${activeAssignments.length})`}>
        {activeAssignments.length === 0 ? (
          <p className="text-xs text-kumo-subtle">No farms currently have an active coordinator in your districts.</p>
        ) : (
          <LayerCard className="overflow-hidden p-0">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Farm Name</Table.Head>
                  <Table.Head>District</Table.Head>
                  <Table.Head>Coordinator</Table.Head>
                  <Table.Head>Assigned On</Table.Head>
                  {canReassign && <Table.Head>Action</Table.Head>}
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {activeAssignments.map((asgn) => (
                  <Table.Row key={asgn.id}>
                    <Table.Cell className="font-semibold text-kumo-strong">
                      {pickBilingualText({ en: asgn.farm.name, ta: asgn.farm.nameTa }, locale)}
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">
                      {pickBilingualText(
                        { en: asgn.farm.district.nameEn, ta: asgn.farm.district.nameTa },
                        locale
                      )}
                    </Table.Cell>
                    <Table.Cell className="text-xs">
                      {asgn.dddpProfile.user.fullName || asgn.dddpProfile.user.email}{' '}
                      <span className="font-mono text-kumo-subtle">({asgn.dddpProfile.dddpCode})</span>
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle tabular-nums">
                      {new Date(asgn.assignedAt).toLocaleDateString()}
                    </Table.Cell>
                    {canReassign && (
                      <Table.Cell>
                        {endingFarmId === asgn.farmId ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Input
                              size="sm"
                              type="text"
                              placeholder="Reason for ending..."
                              value={endReason}
                              onChange={(e) => setEndReason(e.target.value)}
                            />
                            <Button
                              size="xs"
                              variant="secondary-destructive"
                              disabled={busy}
                              onClick={() => handleEndAssignment(asgn.farmId)}
                            >
                              Confirm End
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => {
                                setEndingFarmId(null);
                                setEndReason('');
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              setEndingFarmId(asgn.farmId);
                              setEndReason('');
                            }}
                          >
                            End Assignment
                          </Button>
                        )}
                      </Table.Cell>
                    )}
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </LayerCard>
        )}
      </ConsoleSection>

      <ConsoleSection
        title={`Field Coordinators in Your Districts (${profilesPagination?.total ?? profiles.length})`}
      >
        <LayerCard className="overflow-hidden p-0">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Coordinator &amp; ID</Table.Head>
                <Table.Head>District</Table.Head>
                <Table.Head>Availability</Table.Head>
                <Table.Head>Assigned Farms</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {profiles.map((p) => (
                <Table.Row key={p.id}>
                  <Table.Cell className="text-xs font-semibold text-kumo-strong">
                    {p.user.fullName || p.user.email}{' '}
                    <span className="font-mono text-kumo-subtle">({p.dddpCode})</span>
                  </Table.Cell>
                  <Table.Cell className="text-xs text-kumo-subtle">
                    {pickBilingualText({ en: p.district.nameEn, ta: p.district.nameTa }, locale)}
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
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </LayerCard>
        <CursorPaginationBar
          itemCount={profiles.length}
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

export default function StaffDddpPage() {
  return (
    <OpsShell mode="staff">
      {({ locale, accessToken, actor, authLoading }) => (
        <StaffDddpInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
