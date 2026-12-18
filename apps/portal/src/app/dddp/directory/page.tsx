'use client';

import { Badge, LayerCard, Table } from '@cloudflare/kumo';
import { MapPinIcon } from '@phosphor-icons/react';
import {
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useEffect, useState } from 'react';
import { DddpActor, DddpShell } from '../../../components/DddpShell';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';
import { formatDddpStatusLabel } from '../../../lib/ops-labels';

interface DddpDirectoryPayload {
  profile: {
    id: string;
    dddpCode: string;
    status: string;
    createdAt: string;
    user: { fullName: string | null; email: string | null; phone: string | null };
    district: { id: string; code: string; nameEn: string; nameTa: string; state: string };
  };
  stats: {
    activeAssignmentsCount: number;
    historicalAssignmentsCount: number;
    pendingDistrictRequestsCount: number;
    farmStatusBreakdown: Array<{ status: FarmStatus; count: number }>;
  };
  peers: Array<{
    id: string;
    dddpCode: string;
    status: string;
    fullName: string | null;
    activeAssignmentsCount: number;
    isCurrentUser: boolean;
  }>;
  publishedFarms: Array<{
    id: string;
    slug: string;
    name: string;
    nameTa: string | null;
    city: string | null;
    partnerType: string;
    partnerBrandName: string | null;
    approvedCapacity: number | null;
  }>;
}

function DddpDirectoryInner({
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
  const [directory, setDirectory] = useState<DddpDirectoryPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.roles.includes('DDDP')) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<DddpDirectoryPayload>('/dddp/directory', { accessToken });
      })
      .then((res) => {
        if (active) setDirectory(res);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg((err as ApiErrorPayload).message || 'Unable to load district directory');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor]);

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="District Network"
        title="DDDP Profile & District Directory"
        subtitle={
          directory
            ? `${directory.profile.dddpCode} · ${pickBilingualText(
                { en: directory.profile.district.nameEn, ta: directory.profile.district.nameTa },
                locale
              )} (${directory.profile.district.state})`
            : 'Verified district partner profile, rollout status, peer DDDPs, and published district farms.'
        }
        icon={<MapPinIcon size={20} weight="duotone" />}
        meta={
          directory && (
            <Badge variant={directory.profile.status === 'ACTIVE' ? 'green' : 'orange'}>
              {formatDddpStatusLabel(directory.profile.status)}
            </Badge>
          )
        }
        actions={
          <ConsoleLinkButton href="/dddp">Assigned Farms</ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {loading && <ConsoleLoading label={t.common.loading} />}

      {directory && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="text-xs text-kumo-subtle">Permanent DDDP ID</div>
                <div className="font-mono text-lg font-bold text-kumo-strong">
                  {directory.profile.dddpCode}
                </div>
                <div className="text-xs text-kumo-subtle">{directory.profile.district.code}</div>
              </LayerCard.Primary>
            </LayerCard>
            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="text-xs text-kumo-subtle">Active Farm Assignments</div>
                <div className="text-lg font-bold text-kumo-strong tabular-nums">
                  {directory.stats.activeAssignmentsCount}
                </div>
                <div className="text-xs text-kumo-subtle">
                  {directory.stats.historicalAssignmentsCount} completed/reassigned
                </div>
              </LayerCard.Primary>
            </LayerCard>
            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="text-xs text-kumo-subtle">Pending District Requests</div>
                <div className="text-lg font-bold text-kumo-strong tabular-nums">
                  {directory.stats.pendingDistrictRequestsCount}
                </div>
                <div className="text-xs text-kumo-subtle">Awaiting Staff/Admin assignment</div>
              </LayerCard.Primary>
            </LayerCard>
            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="text-xs text-kumo-subtle">Verified District Farms</div>
                <div className="text-lg font-bold text-kumo-strong tabular-nums">
                  {directory.publishedFarms.length}
                </div>
                <div className="text-xs text-kumo-subtle">
                  Rollout: {directory.profile.district.state}
                </div>
              </LayerCard.Primary>
            </LayerCard>
          </div>

          <ConsoleSection
            title="My Partner Identity & District Rollout"
            description="DDDP support strengthens district farm readiness and never replaces final TTPS Admin approval."
          >
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <div className="text-xs text-kumo-subtle">Partner Name</div>
                <div className="font-semibold text-kumo-strong">
                  {directory.profile.user.fullName || 'DDDP Partner'}
                </div>
              </div>
              <div>
                <div className="text-xs text-kumo-subtle">Email / Phone</div>
                <div className="font-medium text-kumo-default">
                  {directory.profile.user.email || '—'} · {directory.profile.user.phone || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-kumo-subtle">Farm Pipeline in District</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {directory.stats.farmStatusBreakdown.map((item) => (
                    <Badge key={item.status} variant="secondary">
                      {t.farmerPortal.farms.statuses[item.status] ?? item.status}: {item.count}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </ConsoleSection>

          <div className="grid gap-5 lg:grid-cols-2">
            <ConsoleSection
              title={`Peer DDDPs in District (${directory.peers.length})`}
              description="Registered District Digital Development Partners supporting this district."
            >
              <div className="overflow-x-auto">
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.Head>DDDP ID</Table.Head>
                      <Table.Head>Name</Table.Head>
                      <Table.Head>Status</Table.Head>
                      <Table.Head>Active Farms</Table.Head>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {directory.peers.map((peer) => (
                      <Table.Row key={peer.id}>
                        <Table.Cell className="font-mono text-xs font-semibold text-kumo-strong">
                          {peer.dddpCode}
                        </Table.Cell>
                        <Table.Cell className="text-xs text-kumo-default">
                          {peer.fullName || 'DDDP Partner'}{' '}
                          {peer.isCurrentUser && <Badge variant="green">You</Badge>}
                        </Table.Cell>
                        <Table.Cell>
                          <Badge variant={peer.status === 'ACTIVE' ? 'green' : 'orange'}>
                            {formatDddpStatusLabel(peer.status)}
                          </Badge>
                        </Table.Cell>
                        <Table.Cell className="text-xs tabular-nums">
                          {peer.activeAssignmentsCount}
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              </div>
            </ConsoleSection>

            <ConsoleSection
              title={`Published Farms in District (${directory.publishedFarms.length})`}
              description="Verified public farms in your district for regional network coordination."
            >
              {directory.publishedFarms.length === 0 ? (
                <ConsoleEmpty
                  icon={<MapPinIcon size={28} className="text-kumo-subtle" />}
                  title="No Published Farms Yet"
                  description="Verified farms published in this district will appear here."
                />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.Head>Farm</Table.Head>
                        <Table.Head>City</Table.Head>
                        <Table.Head>Capacity</Table.Head>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {directory.publishedFarms.map((farm) => (
                        <Table.Row key={farm.id}>
                          <Table.Cell>
                            <div className="font-semibold text-kumo-strong">
                              {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
                            </div>
                            {farm.partnerBrandName && (
                              <div className="text-xs text-kumo-subtle">
                                Brand: {farm.partnerBrandName}
                              </div>
                            )}
                          </Table.Cell>
                          <Table.Cell className="text-xs text-kumo-subtle">
                            {farm.city || '—'}
                          </Table.Cell>
                          <Table.Cell className="text-xs tabular-nums">
                            {farm.approvedCapacity ?? '—'}
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table>
                </div>
              )}
            </ConsoleSection>
          </div>
        </>
      )}
    </div>
  );
}

export default function DddpDirectoryPage() {
  return (
    <DddpShell>
      {({ locale, accessToken, actor, authLoading }) => (
        <DddpDirectoryInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </DddpShell>
  );
}
