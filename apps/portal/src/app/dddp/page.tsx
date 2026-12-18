'use client';

import { Badge, LayerCard, Table } from '@cloudflare/kumo';
import { UsersThreeIcon } from '@phosphor-icons/react';
import {
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useEffect, useState } from 'react';
import { DddpActor, DddpShell } from '../../components/DddpShell';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  FarmStatusBadge,
} from '../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../lib/portal-api';

interface DddpProfile {
  id: string;
  dddpCode: string;
  status: string;
  district: { id: string; code: string; nameEn: string; nameTa: string; state: string };
}

interface AssignedFarmRow {
  assignmentId: string;
  assignedAt: string;
  readiness: { ready: boolean; missing: string[] };
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    city: string | null;
    status: FarmStatus;
    district: { id: string; nameEn: string; nameTa: string };
    farmerUser: { fullName: string | null; farmerProfile: { displayName: string | null } | null };
    media: Array<{ id: string }>;
    _count: { dddpFieldNotes: number; revisions: number };
  };
}

function DddpDashboardInner({
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: DddpActor | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [profile, setProfile] = useState<DddpProfile | null>(null);
  const [farms, setFarms] = useState<AssignedFarmRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.roles.includes('DDDP')) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<DddpProfile>('/dddp/profile', { accessToken }),
          portalApiRequest<AssignedFarmRow[]>('/dddp/farms', { accessToken }),
        ]);
      })
      .then(([prof, rows]) => {
        if (!active) return;
        setProfile(prof);
        setFarms(rows);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load DDDP workspace');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor]);

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;

  if (!accessToken || !actor) {
    return (
      <ConsolePageHeader
        eyebrow="Field Support"
        title={t.portal.routes.dddp}
        subtitle="Sign in with your DDDP account to view assigned farms in your district."
        icon={<UsersThreeIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/dddp/login" variant="primary">
            DDDP Sign In
          </ConsoleLinkButton>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="District Digital Development Partner"
        title="DDDP Field Support Workspace"
        subtitle={
          profile
            ? `${profile.dddpCode} · ${pickBilingualText(
                { en: profile.district.nameEn, ta: profile.district.nameTa },
                locale
              )}`
            : 'Assigned farm readiness & private field observations.'
        }
        icon={<UsersThreeIcon size={20} weight="duotone" />}
        meta={
          profile && (
            <Badge variant={profile.status === 'ACTIVE' ? 'green' : 'orange'}>
              {profile.status === 'ACTIVE' ? 'Active' : profile.status}
            </Badge>
          )
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {loading && <ConsoleLoading label={t.common.loading} />}

      {!loading && farms.length === 0 && !errorMsg && (
        <ConsoleEmpty
          icon={<UsersThreeIcon size={36} className="text-kumo-subtle" />}
          title="No Assigned Farms"
          description="No farms are actively assigned to your DDDP profile yet."
        />
      )}

      {farms.length > 0 && (
        <LayerCard className="overflow-hidden p-0">
          <div className="overflow-x-auto px-3 py-1 sm:px-4">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Farm</Table.Head>
                  <Table.Head>City &amp; Host</Table.Head>
                  <Table.Head>Status</Table.Head>
                  <Table.Head>Readiness</Table.Head>
                  <Table.Head>Field Notes</Table.Head>
                  <Table.Head>Action</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {farms.map((item) => (
                  <Table.Row key={item.assignmentId}>
                    <Table.Cell className="font-semibold text-kumo-strong">
                      {pickBilingualText({ en: item.farm.name, ta: item.farm.nameTa }, locale)}
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle">
                      {item.farm.city || '—'} ·{' '}
                      {item.farm.farmerUser.farmerProfile?.displayName ||
                        item.farm.farmerUser.fullName ||
                        'Farmer'}
                    </Table.Cell>
                    <Table.Cell>
                      <FarmStatusBadge
                        status={item.farm.status}
                        label={t.farmerPortal.farms.statuses[item.farm.status]}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <Badge variant={item.readiness.ready ? 'green' : 'orange'}>
                        {item.readiness.ready ? 'Ready for Review' : 'Needs Onboarding Info'}
                      </Badge>
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-subtle tabular-nums">
                      {item.farm._count.dddpFieldNotes} note(s)
                    </Table.Cell>
                    <Table.Cell>
                      <ConsoleLinkButton href={`/dddp/farms/${item.farm.id}`}>
                        Support Farm
                      </ConsoleLinkButton>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
        </LayerCard>
      )}
    </div>
  );
}

export default function DddpDashboardPage() {
  return (
    <DddpShell>
      {({ locale, accessToken, actor, authLoading }) => (
        <DddpDashboardInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </DddpShell>
  );
}
