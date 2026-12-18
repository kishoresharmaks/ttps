'use client';

import { LayerCard, Table } from '@cloudflare/kumo';
import { MapPinIcon } from '@phosphor-icons/react';
import { DistrictState, SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import { useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  DistrictStateBadge,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface ScopedDistrict {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: DistrictState;
}

function StaffDistrictsInner({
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
  const [districts, setDistricts] = useState<ScopedDistrict[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const isAdmin = actor.roles.includes('ADMIN');
    const path = isAdmin ? '/admin/districts' : '/staff/districts';

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<ScopedDistrict[]>(path, { accessToken });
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
  }, [accessToken, actor]);

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/staff/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.staffEyebrow}
        title="Your Assigned Districts"
        subtitle="You can review farms, bookings, and field support only in these districts."
        icon={<MapPinIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {loading && <ConsoleLoading label={t.common.loading} />}

      {!loading && districts.length === 0 ? (
        <ConsoleEmpty
          icon={<MapPinIcon size={36} className="text-kumo-subtle" />}
          title="No Districts Assigned"
          description="No districts are linked to your account yet. Please contact an Admin."
        />
      ) : (
        <LayerCard className="overflow-hidden p-0">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>District Name</Table.Head>
                <Table.Head>Tamil Name</Table.Head>
                <Table.Head>District Code</Table.Head>
                <Table.Head>Status</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {districts.map((dist) => (
                <Table.Row key={dist.id}>
                  <Table.Cell className="font-semibold text-kumo-strong">
                    {pickBilingualText({ en: dist.nameEn, ta: dist.nameTa }, locale)}
                  </Table.Cell>
                  <Table.Cell className="text-xs text-kumo-subtle">{dist.nameTa}</Table.Cell>
                  <Table.Cell className="font-mono text-xs text-kumo-subtle">
                    {dist.code}
                  </Table.Cell>
                  <Table.Cell>
                    <DistrictStateBadge
                      state={dist.state}
                      label={t.common.districtStates[dist.state]}
                    />
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </LayerCard>
      )}
    </div>
  );
}

export default function StaffDistrictsPage() {
  return (
    <OpsShell mode="staff">
      {({ locale, accessToken, actor, authLoading }) => (
        <StaffDistrictsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
