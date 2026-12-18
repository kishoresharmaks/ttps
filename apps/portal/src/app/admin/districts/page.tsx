'use client';

import { Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import { MapPinIcon, PencilSimpleIcon, PlusIcon, TrashIcon, XIcon } from '@phosphor-icons/react';
import {
  DISTRICT_STATES,
  DistrictState,
  SupportedLocale,
  createDistrictSchema,
  getTranslations,
  pickBilingualText,
  updateDistrictSchema,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
  DistrictStateBadge,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface AdminDistrictItem {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: DistrictState;
  _count: {
    farms: number;
    dddpProfiles?: number;
    dddpAssignments?: number;
    staffScopes?: number;
  };
}

function AdminDistrictsInner({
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
  const [districts, setDistricts] = useState<AdminDistrictItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [initialState, setInitialState] = useState<DistrictState>('CLOSED');
  const [stateReason, setStateReason] = useState('');

  const [editingDistrict, setEditingDistrict] = useState<AdminDistrictItem | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editNameEn, setEditNameEn] = useState('');
  const [editNameTa, setEditNameTa] = useState('');
  const [editReason, setEditReason] = useState('');

  const [deletingDistrict, setDeletingDistrict] = useState<AdminDistrictItem | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<AdminDistrictItem[]>('/admin/districts', { accessToken });
      })
      .then((rows) => {
        if (active) setDistricts(rows);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load districts');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, reloadTick]);

  async function handleCreateDistrict(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const parsed = createDistrictSchema.safeParse({
      code: code.trim(),
      nameEn: nameEn.trim(),
      nameTa: nameTa.trim(),
      state: initialState,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid district input');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest('/admin/districts', {
        method: 'POST',
        accessToken,
        body: parsed.data,
      });
      setCode('');
      setNameEn('');
      setNameTa('');
      setInitialState('CLOSED');
      setStatusMsg('District created.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to create district');
    } finally {
      setBusy(false);
    }
  }

  async function handleStateChange(districtId: string, nextState: DistrictState) {
    if (!accessToken) return;
    const trimmed = stateReason.trim();
    if (trimmed.length < 3) {
      setErrorMsg('Enter an audit reason (min 3 characters) before changing a district rollout state.');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await portalApiRequest(`/admin/districts/${districtId}/state`, {
        method: 'PATCH',
        accessToken,
        body: {
          state: nextState,
          reason: trimmed,
        },
      });
      setStateReason('');
      setStatusMsg(`District state updated to ${nextState}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update district state');
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(dist: AdminDistrictItem) {
    setErrorMsg(null);
    setStatusMsg(null);
    setEditingDistrict(dist);
    setEditCode(dist.code);
    setEditNameEn(dist.nameEn);
    setEditNameTa(dist.nameTa);
    setEditReason('');
  }

  async function handleSaveDistrictEdit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !editingDistrict) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const parsed = updateDistrictSchema.safeParse({
      code: editCode.trim(),
      nameEn: editNameEn.trim(),
      nameTa: editNameTa.trim(),
      reason: editReason.trim(),
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid district update details');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest(`/admin/districts/${editingDistrict.id}`, {
        method: 'PATCH',
        accessToken,
        body: parsed.data,
      });
      setEditingDistrict(null);
      setStatusMsg('District details updated.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update district');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeleteDistrict(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !deletingDistrict) return;
    const trimmedReason = deleteReason.trim();
    if (trimmedReason.length < 3) {
      setErrorMsg('Enter an audit reason (min 3 characters) before deleting a district.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/districts/${deletingDistrict.id}`, {
        method: 'DELETE',
        accessToken,
        body: { reason: trimmedReason },
      });
      const removedName = deletingDistrict.nameEn;
      setDeletingDistrict(null);
      setDeleteReason('');
      setStatusMsg(`District '${removedName}' deleted.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to delete district');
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
  if (!actor.permissions.includes('district.manage')) {
    return (
      <ConsoleAlert
        variant="error"
        title="Permission Required"
        description="Your Admin account does not hold district.manage permission."
      />
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="District Rollout Control"
        subtitle="Create bilingual districts and control CLOSED, ONBOARDING, and LIVE visibility."
        icon={<MapPinIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Create Bilingual District">
        <form onSubmit={handleCreateDistrict} className="grid gap-3 sm:grid-cols-5 items-end">
          <Input
            label="District Code"
            type="text"
            required
            placeholder="e.g. salem"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <Input
            label="English Name"
            type="text"
            required
            placeholder="Salem"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
          />
          <Input
            label="Tamil Name"
            type="text"
            required
            placeholder="சேலம்"
            value={nameTa}
            onChange={(e) => setNameTa(e.target.value)}
          />
          <div>
            <label className="mb-1 block text-xs font-medium text-kumo-subtle">
              Initial State
            </label>
            <select
              value={initialState}
              onChange={(e) => setInitialState(e.target.value as DistrictState)}
              className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
            >
              {DISTRICT_STATES.map((st) => (
                <option key={st} value={st}>
                  {t.common.districtStates[st]}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={busy}
            icon={<PlusIcon size={15} />}
          >
            Create District
          </Button>
        </form>
      </ConsoleSection>

      <ConsoleSection title="Rollout State Audit Reason">
        <Input
          type="text"
          placeholder="Audit reason for next district state transition..."
          value={stateReason}
          onChange={(e) => setStateReason(e.target.value)}
        />
      </ConsoleSection>

      {loading && <ConsoleLoading label={t.common.loading} />}

      <LayerCard className="overflow-hidden p-0">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.Head>District</Table.Head>
              <Table.Head>Code</Table.Head>
              <Table.Head>State</Table.Head>
              <Table.Head>Linked Records</Table.Head>
              <Table.Head>Transitions</Table.Head>
              <Table.Head>Actions</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {districts.map((dist) => {
              const linkedCount =
                (dist._count.farms ?? 0) +
                (dist._count.dddpProfiles ?? 0) +
                (dist._count.dddpAssignments ?? 0) +
                (dist._count.staffScopes ?? 0);
              return (
                <Table.Row key={dist.id}>
                  <Table.Cell>
                    <div className="font-semibold text-kumo-strong">
                      {pickBilingualText({ en: dist.nameEn, ta: dist.nameTa }, locale)}
                    </div>
                    <div className="text-xs text-kumo-subtle">
                      EN: {dist.nameEn} · TA: {dist.nameTa}
                    </div>
                  </Table.Cell>
                  <Table.Cell className="font-mono text-xs text-kumo-subtle">{dist.code}</Table.Cell>
                  <Table.Cell>
                    <DistrictStateBadge
                      state={dist.state}
                      label={t.common.districtStates[dist.state]}
                    />
                  </Table.Cell>
                  <Table.Cell className="tabular-nums text-xs">
                    <div>{dist._count.farms} farm(s)</div>
                    {linkedCount > dist._count.farms && (
                      <div className="text-[11px] text-kumo-subtle">
                        {dist._count.dddpProfiles ?? 0} DDDP · {dist._count.staffScopes ?? 0} Staff
                      </div>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap gap-1.5">
                      {DISTRICT_STATES.filter((st) => st !== dist.state).map((st) => (
                        <Button
                          key={st}
                          size="xs"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => handleStateChange(dist.id, st)}
                        >
                          Set {st}
                        </Button>
                      ))}
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy}
                        icon={<PencilSimpleIcon size={13} />}
                        onClick={() => openEditModal(dist)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary-destructive"
                        disabled={busy}
                        icon={<TrashIcon size={13} />}
                        onClick={() => {
                          setErrorMsg(null);
                          setDeleteReason('');
                          setDeletingDistrict(dist);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
      </LayerCard>

      {editingDistrict && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-district-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setEditingDistrict(null);
          }}
        >
          <div className="my-auto w-full max-w-md rounded-2xl border border-kumo-fill bg-kumo-base shadow-xl">
            <div className="flex items-center justify-between border-b border-kumo-fill px-5 py-4">
              <h2 id="edit-district-title" className="text-base font-semibold text-kumo-strong">
                Edit District
              </h2>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                aria-label="Close edit district modal"
                disabled={busy}
                onClick={() => setEditingDistrict(null)}
              >
                <XIcon size={15} />
              </Button>
            </div>
            <form onSubmit={(e) => void handleSaveDistrictEdit(e)} className="space-y-3 p-5 text-xs">
              <Input
                label="District Code"
                type="text"
                required
                disabled={busy}
                value={editCode}
                onChange={(e) => setEditCode(e.target.value)}
              />
              <Input
                label="English Name"
                type="text"
                required
                disabled={busy}
                value={editNameEn}
                onChange={(e) => setEditNameEn(e.target.value)}
              />
              <Input
                label="Tamil Name"
                type="text"
                required
                disabled={busy}
                value={editNameTa}
                onChange={(e) => setEditNameTa(e.target.value)}
              />
              <Input
                label="Audit Reason"
                type="text"
                required
                placeholder="Reason for updating district details..."
                disabled={busy}
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
              />
              <div className="flex justify-end gap-2 border-t border-kumo-fill pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setEditingDistrict(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" variant="primary" loading={busy} disabled={busy}>
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingDistrict && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-district-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setDeletingDistrict(null);
          }}
        >
          <div className="my-auto w-full max-w-md rounded-2xl border border-kumo-fill bg-kumo-base shadow-xl">
            <div className="flex items-center justify-between border-b border-kumo-fill px-5 py-4">
              <h2 id="delete-district-title" className="text-base font-semibold text-kumo-strong">
                Delete District
              </h2>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                aria-label="Close delete district modal"
                disabled={busy}
                onClick={() => setDeletingDistrict(null)}
              >
                <XIcon size={15} />
              </Button>
            </div>
            <form
              onSubmit={(e) => void handleConfirmDeleteDistrict(e)}
              className="space-y-3 p-5 text-xs"
            >
              <p className="text-kumo-default">
                Confirm permanent removal of{' '}
                <strong className="text-kumo-strong">
                  {deletingDistrict.nameEn} ({deletingDistrict.code})
                </strong>
                .
              </p>
              {(deletingDistrict._count.farms > 0 ||
                (deletingDistrict._count.dddpProfiles ?? 0) > 0 ||
                (deletingDistrict._count.dddpAssignments ?? 0) > 0 ||
                (deletingDistrict._count.staffScopes ?? 0) > 0) && (
                <ConsoleAlert
                  variant="error"
                  description={`Cannot delete while linked records exist (${deletingDistrict._count.farms} farm(s), ${deletingDistrict._count.dddpProfiles ?? 0} DDDP profile(s), ${deletingDistrict._count.dddpAssignments ?? 0} DDDP assignment(s), ${deletingDistrict._count.staffScopes ?? 0} staff scope(s)). Set the district state to CLOSED instead.`}
                />
              )}
              <Input
                label="Audit Reason"
                type="text"
                required
                placeholder="Reason for deleting unused district..."
                disabled={busy}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
              />
              <div className="flex justify-end gap-2 border-t border-kumo-fill pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setDeletingDistrict(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="destructive"
                  loading={busy}
                  disabled={
                    busy ||
                    deletingDistrict._count.farms > 0 ||
                    (deletingDistrict._count.dddpProfiles ?? 0) > 0 ||
                    (deletingDistrict._count.dddpAssignments ?? 0) > 0 ||
                    (deletingDistrict._count.staffScopes ?? 0) > 0
                  }
                >
                  Delete District
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminDistrictsPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminDistrictsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
