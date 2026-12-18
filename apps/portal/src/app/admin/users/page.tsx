'use client';

import { Badge, Button, ClipboardText, Input, LayerCard, Table } from '@cloudflare/kumo';
import { BuildingsIcon, UserPlusIcon } from '@phosphor-icons/react';
import {
  ACCOUNT_STATUSES,
  AccountStatusCode,
  CursorPaginationMeta,
  RoleCode,
  SupportedLocale,
  USER_ROLES,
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
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

const INVITABLE_ROLES = [
  'ADMIN',
  'STAFF',
  'DDDP',
  'FRANCHISE_PARTNER',
  'INDEPENDENT_PARTNER',
] as const;

type InvitableRole = (typeof INVITABLE_ROLES)[number];

interface AdminUserRow {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  status: AccountStatusCode;
  mfaEnabled: boolean;
  createdAt: string;
  roles: RoleCode[];
  ownedFarmsCount: number;
  activeSessionsCount: number;
}

interface PendingInviteRow {
  id: string;
  email: string;
  roleCode: RoleCode;
  districtIds: string[];
  expiresAt: string;
  createdAt: string;
  invitedBy: { id: string; email: string | null; fullName: string | null };
}

interface UsersListResponse {
  items: AdminUserRow[];
  pendingInvites: PendingInviteRow[];
  pagination: CursorPaginationMeta;
}

interface DistrictOption {
  id: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

function AdminUsersInner({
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
  const [data, setData] = useState<UsersListResponse | null>(null);
  const [districts, setDistricts] = useState<DistrictOption[]>([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(25));

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<InvitableRole>('STAFF');
  const [inviteDistrictIds, setInviteDistrictIds] = useState<string[]>([]);
  const [inviteTokenOut, setInviteTokenOut] = useState<string | null>(null);

  const [actionReason, setActionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const params = buildCursorQueryParams(nav, {
      role: roleFilter,
      status: statusFilter,
      search,
    });

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<UsersListResponse>(`/admin/users?${params.toString()}`, { accessToken }),
          portalApiRequest<DistrictOption[]>('/admin/districts', { accessToken }),
        ]);
      })
      .then(([userRes, distRes]) => {
        if (!active) return;
        setData(userRes);
        setDistricts(distRes);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load user directory');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, roleFilter, statusFilter, search, nav, reloadTick]);

  async function handleInviteUser(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setInviteTokenOut(null);
    try {
      const res = await portalApiRequest<{ inviteToken?: string; email: string; roleCode: RoleCode }>(
        '/admin/invites',
        {
          method: 'POST',
          accessToken,
          body: {
            email: inviteEmail.trim(),
            roleCode: inviteRole,
            districtIds: inviteRole === 'STAFF' ? inviteDistrictIds : [],
          },
        }
      );
      setInviteEmail('');
      setInviteDistrictIds([]);
      setInviteTokenOut(res.inviteToken || null);
      setStatusMsg(`Invite created for ${res.email} (${res.roleCode}).`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to create invite');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusUpdate(userId: string, nextStatus: AccountStatusCode) {
    if (!accessToken) return;
    const trimmedReason = actionReason.trim();
    if (trimmedReason.length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before changing user status.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/users/${userId}/status`, {
        method: 'PATCH',
        accessToken,
        body: { status: nextStatus, reason: trimmedReason },
      });
      setStatusMsg(`Account status updated to ${nextStatus}.`);
      setActionReason('');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update account status');
    } finally {
      setBusy(false);
    }
  }

  async function handleIssuePasswordReset(userId: string) {
    if (!accessToken) return;
    const trimmedReason = actionReason.trim();
    if (trimmedReason.length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before dispatching a password reset email.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await portalApiRequest<{
        userId: string;
        email: string | null;
        deliveryStatus: 'SENT';
        expiresAt: string;
      }>(`/admin/users/${userId}/reset-password`, {
        method: 'POST',
        accessToken,
        body: { reason: trimmedReason },
      });
      setStatusMsg(
        `Password reset email dispatched to ${res.email || 'user email'} (valid until ${new Date(res.expiresAt).toLocaleString()}). Tokens are never exposed in portal UI.`,
      );
      setActionReason('');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to dispatch password reset email');
    } finally {
      setBusy(false);
    }
  }

  function toggleInviteDistrict(districtId: string) {
    setInviteDistrictIds((prev) =>
      prev.includes(districtId) ? prev.filter((id) => id !== districtId) : [...prev, districtId]
    );
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/admin/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Platform Users & Role Invites"
        subtitle="Inspect all accounts across the 7 roles, issue role-specific invites, and suspend or reactivate accounts with audit trails."
        icon={<BuildingsIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}
      {inviteTokenOut && (
        <ConsoleSection title="Generated Invite Token (Valid 72 Hours)">
          <ClipboardText text={inviteTokenOut} size="base" />
        </ConsoleSection>
      )}

      <ConsoleSection
        title="Invite Operations or Partner Account"
        description="Issues a one-time onboarding token for Admin, Staff, DDDP, Franchise Partner, or Independent Partner accounts."
      >
        <form onSubmit={handleInviteUser} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-4 items-end">
            <div className="md:col-span-2 min-w-0">
              <Input
                label="Email address"
                type="email"
                required
                className="w-full"
                placeholder="user@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle">Role</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as InvitableRole)}
                className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
              >
                {INVITABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <Button
              type="submit"
              variant="primary"
              loading={busy}
              disabled={busy}
              icon={<UserPlusIcon size={15} />}
            >
              Send Invite
            </Button>
          </div>

          {inviteRole === 'STAFF' && districts.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-kumo-subtle">
                Initial Staff District Scope (optional):
              </p>
              <div className="flex flex-wrap gap-2">
                {districts.map((d) => (
                  <label
                    key={d.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-kumo-fill bg-kumo-elevated px-2.5 py-1 text-xs text-kumo-default"
                  >
                    <input
                      type="checkbox"
                      checked={inviteDistrictIds.includes(d.id)}
                      onChange={() => toggleInviteDistrict(d.id)}
                    />
                    <span>{pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </form>
      </ConsoleSection>

      <ConsoleSection
        title="Account Directory"
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
            >
              <option value="">All Roles</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
            >
              <option value="">All Statuses</option>
              {ACCOUNT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <Input
              size="sm"
              type="text"
              placeholder="Search name, email, phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
            />
          </div>
        }
      >
        <div className="mb-3 min-w-0">
          <Input
            label="Audit Reason for Account Status Changes"
            type="text"
            className="w-full"
            placeholder="Required reason before suspending or reactivating an account..."
            value={actionReason}
            onChange={(e) => setActionReason(e.target.value)}
          />
        </div>

        {loading && <ConsoleLoading label={t.common.loading} />}

        {data && (
          <LayerCard className="overflow-hidden p-0">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Account</Table.Head>
                  <Table.Head>Role(s)</Table.Head>
                  <Table.Head>Security</Table.Head>
                  <Table.Head>Farms</Table.Head>
                  <Table.Head>Status</Table.Head>
                  <Table.Head>Governance Action</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {data.items.map((u) => {
                  const isSelf = u.id === actor.userId;
                  return (
                    <Table.Row key={u.id}>
                      <Table.Cell>
                        <div className="font-semibold text-kumo-strong">
                          {u.fullName || u.email || u.phone || u.id}
                        </div>
                        <div className="font-mono text-xs text-kumo-subtle">
                          {[u.email, u.phone].filter(Boolean).join(' · ') || 'No contact'}
                        </div>
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex flex-wrap gap-1">
                          {u.roles.map((r) => (
                            <Badge key={r} variant={r === 'ADMIN' ? 'blue' : 'neutral'}>
                              {r}
                            </Badge>
                          ))}
                        </div>
                      </Table.Cell>
                      <Table.Cell className="text-xs text-kumo-subtle">
                        <div>{u.mfaEnabled ? 'MFA Enabled' : 'No MFA'}</div>
                        <div className="tabular-nums">{u.activeSessionsCount} active session(s)</div>
                      </Table.Cell>
                      <Table.Cell className="text-xs tabular-nums">{u.ownedFarmsCount}</Table.Cell>
                      <Table.Cell>
                        <Badge
                          variant={
                            u.status === 'ACTIVE'
                              ? 'green'
                              : u.status === 'SUSPENDED'
                                ? 'red'
                                : 'neutral'
                          }
                        >
                          {u.status}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        {isSelf ? (
                          <span className="text-xs text-kumo-subtle">Current session</span>
                        ) : u.status === 'ACTIVE' ? (
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="xs"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => handleIssuePasswordReset(u.id)}
                            >
                              Reset Password
                            </Button>
                            <Button
                              size="xs"
                              variant="secondary-destructive"
                              disabled={busy}
                              onClick={() => handleStatusUpdate(u.id, 'SUSPENDED')}
                            >
                              Suspend
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => handleStatusUpdate(u.id, 'ACTIVE')}
                          >
                            Reactivate
                          </Button>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table>
          </LayerCard>
        )}
        {data && (
          <CursorPaginationBar
            itemCount={data.items.length}
            pagination={data.pagination}
            nav={nav}
            loading={loading}
            itemLabel="accounts"
            onChange={setNav}
          />
        )}
      </ConsoleSection>

      {data && data.pendingInvites.length > 0 && (
        <ConsoleSection title={`Pending Invites (${data.pendingInvites.length})`}>
          <LayerCard className="overflow-hidden p-0">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Email</Table.Head>
                  <Table.Head>Role</Table.Head>
                  <Table.Head>Invited By</Table.Head>
                  <Table.Head>Expires</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {data.pendingInvites.map((inv) => (
                  <Table.Row key={inv.id}>
                    <Table.Cell className="font-mono text-xs">{inv.email}</Table.Cell>
                    <Table.Cell>
                      <Badge variant="blue">{inv.roleCode}</Badge>
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">
                      {inv.invitedBy.fullName || inv.invitedBy.email || 'Admin'}
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle tabular-nums">
                      {new Date(inv.expiresAt).toLocaleString()}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </LayerCard>
        </ConsoleSection>
      )}
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminUsersInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
