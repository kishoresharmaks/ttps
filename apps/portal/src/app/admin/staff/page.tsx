'use client';

import { Badge, Button, ClipboardText, Input, LayerCard } from '@cloudflare/kumo';
import { UserGearIcon, UserPlusIcon } from '@phosphor-icons/react';
import {
  STAFF_DELEGATABLE_PERMISSIONS,
  StaffDelegatablePermission,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { formatStaffPermissionLabel } from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface DistrictOption {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

interface StaffMemberItem {
  id: string;
  email: string | null;
  fullName: string | null;
  status: string;
  districts: DistrictOption[];
  farmApproveDelegated: boolean;
  delegatedPermissions?: string[];
}

function AdminStaffInner({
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
  const [staffList, setStaffList] = useState<StaffMemberItem[]>([]);
  const [districts, setDistricts] = useState<DistrictOption[]>([]);
  const [selectedByStaff, setSelectedByStaff] = useState<Record<string, string[]>>({});
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteResultToken, setInviteResultToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<StaffMemberItem[]>('/admin/staff', { accessToken }),
          portalApiRequest<DistrictOption[]>('/admin/districts', { accessToken }),
        ]);
      })
      .then(([staffRows, districtRows]) => {
        if (!active) return;
        setStaffList(staffRows);
        setDistricts(districtRows);
        const initial: Record<string, string[]> = {};
        for (const s of staffRows) {
          initial[s.id] = s.districts.map((d) => d.id);
        }
        setSelectedByStaff(initial);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load staff access');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, reloadTick]);

  async function handleInviteStaff(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setInviteResultToken(null);
    try {
      const res = await portalApiRequest<{ inviteToken?: string; email: string }>('/admin/invites', {
        method: 'POST',
        accessToken,
        body: {
          email: inviteEmail.trim(),
          roleCode: 'STAFF',
          districtIds: [],
        },
      });
      setInviteEmail('');
      setInviteResultToken(res.inviteToken || null);
      setStatusMsg(`Staff invite created for ${res.email}.`);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to send invite');
    } finally {
      setBusy(false);
    }
  }

  function toggleDistrict(staffId: string, districtId: string) {
    setSelectedByStaff((prev) => {
      const current = prev[staffId] || [];
      const next = current.includes(districtId)
        ? current.filter((id) => id !== districtId)
        : [...current, districtId];
      return { ...prev, [staffId]: next };
    });
  }

  async function handleSaveScope(staffId: string) {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/staff/${staffId}/districts`, {
        method: 'PUT',
        accessToken,
        body: { districtIds: selectedByStaff[staffId] || [] },
      });
      setStatusMsg('Staff district scopes updated.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update staff districts');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleStaffPermission(
    staffId: string,
    permissionKey: StaffDelegatablePermission,
    enabled: boolean
  ) {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/staff/${staffId}/permissions`, {
        method: 'POST',
        accessToken,
        body: { permissionKey, enabled },
      });
      const permLabel = formatStaffPermissionLabel(permissionKey);
      setStatusMsg(
        enabled
          ? `"${permLabel}" permission enabled for this Staff member.`
          : `"${permLabel}" permission turned off.`
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not update permission');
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

  const canManageRoles = actor.permissions.includes('role.manage');
  const canManageScopes = canManageRoles;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Staff Invites & District Scope"
        subtitle="Invite operations staff, choose which districts they manage, and toggle optional permissions."
        icon={<UserGearIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}
      {inviteResultToken && (
        <ConsoleSection title="Generated Staff Invite Token">
          <ClipboardText text={inviteResultToken} size="base" />
        </ConsoleSection>
      )}

      <ConsoleSection
        title="Invite Staff Member"
        description="Creates an invite link/token so the new staff member can set a password and connect their authenticator app."
      >
        <form onSubmit={handleInviteStaff} className="grid gap-3 sm:grid-cols-3 items-end">
          <div className="sm:col-span-2 min-w-0">
            <Input
              label="Staff email"
              type="email"
              required
              placeholder="staff@example.com"
              className="w-full"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={busy}
            icon={<UserPlusIcon size={15} />}
          >
            Invite Staff Member
          </Button>
        </form>
      </ConsoleSection>

      {loading && <ConsoleLoading label={t.common.loading} />}

      <div className="space-y-4">
        {staffList.map((member) => {
          const checkedIds = selectedByStaff[member.id] || [];
          return (
            <LayerCard key={member.id}>
              <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-kumo-strong">
                    {member.fullName || member.email}
                  </span>
                  <span className="font-mono text-xs text-kumo-subtle">{member.email}</span>
                  <Badge variant={member.status === 'ACTIVE' ? 'green' : 'neutral'}>
                    {member.status === 'ACTIVE' ? 'Active' : member.status}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {canManageRoles ? (
                    STAFF_DELEGATABLE_PERMISSIONS.map((perm) => {
                      const active =
                        member.delegatedPermissions?.includes(perm) ??
                        (perm === 'farm.approve' && member.farmApproveDelegated);
                      const label = formatStaffPermissionLabel(perm);
                      return (
                        <Button
                          key={perm}
                          size="xs"
                          variant={active ? 'primary' : 'secondary'}
                          disabled={busy}
                          onClick={() => handleToggleStaffPermission(member.id, perm, !active)}
                        >
                          {active ? `✓ ${label}` : `+ ${label}`}
                        </Button>
                      );
                    })
                  ) : (
                    <Badge variant={member.farmApproveDelegated ? 'blue' : 'neutral'}>
                      Approve Farms: {member.farmApproveDelegated ? 'Allowed' : 'Admin only'}
                    </Badge>
                  )}
                </div>
              </LayerCard.Secondary>

              <LayerCard.Primary className="space-y-3">
                <div className="flex flex-wrap gap-3">
                  {districts.map((d) => (
                    <label
                      key={d.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-kumo-fill bg-kumo-elevated px-2.5 py-1 text-xs text-kumo-default"
                    >
                      <input
                        type="checkbox"
                        disabled={!canManageScopes}
                        checked={checkedIds.includes(d.id)}
                        onChange={() => toggleDistrict(member.id, d.id)}
                      />
                      <span>{pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}</span>
                    </label>
                  ))}
                </div>

                {canManageScopes && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => handleSaveScope(member.id)}
                  >
                    Save District Scope
                  </Button>
                )}
              </LayerCard.Primary>
            </LayerCard>
          );
        })}
      </div>
    </div>
  );
}

export default function AdminStaffPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminStaffInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
