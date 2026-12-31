'use client';

import { LayerCard } from '@cloudflare/kumo';
import { PlusCircleIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { OwnerBookingManager } from '../../../components/OwnerBookingManager';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface FarmerFarmRow {
  id: string;
  name: string;
  nameTa: string | null;
  status: string;
}

function FarmerGroupsInner({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const [farms, setFarms] = useState<FarmerFarmRow[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<FarmerFarmRow[]>('/farmer/farms', { accessToken });
      })
      .then((rows) => {
        if (!active) return;
        setFarms(rows);
        if (rows.length > 0) {
          const preferred = rows.find((f) => f.status === 'PUBLISHED') ?? rows[0]!;
          setSelectedFarmId((prev) => prev || preferred.id);
        }
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load your farms');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  if (!accessToken) return <ConsoleLoading label="Loading farms..." />;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="School, Team & Community Visits"
        title="Group Visit Requests"
        subtitle="Review incoming group enquiries, verify open dates across the requested range, and send all-inclusive 72-hour quotes."
        icon={<UsersThreeIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/farmer/slots" variant="secondary">
            <span>Manage Slots</span>
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {loading && <ConsoleLoading label="Loading your farms..." />}

      {!loading && farms.length === 0 ? (
        <ConsoleEmpty
          icon={<PlusCircleIcon size={28} className="text-kumo-subtle" />}
          title="No Farms Added Yet"
          description="Publish your first farm profile before receiving group visit requests."
          action={
            <ConsoleLinkButton href="/farmer/farms/new" variant="primary">
              Add New Farm
            </ConsoleLinkButton>
          }
        />
      ) : (
        farms.length > 0 && (
          <>
            <LayerCard>
              <LayerCard.Primary className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <label
                    htmlFor="farmer-groups-farm-select"
                    className="block text-xs font-semibold text-kumo-strong"
                  >
                    Select Farm
                  </label>
                  <p className="text-xs text-kumo-subtle">
                    Need to open a missing date for a group request? Use &ldquo;Manage Slots&rdquo; above.
                  </p>
                </div>
                <select
                  id="farmer-groups-farm-select"
                  value={selectedFarmId}
                  onChange={(e) => setSelectedFarmId(e.target.value)}
                  className="min-w-[240px] rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs font-medium text-kumo-strong"
                >
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {pickBilingualText({ en: f.name, ta: f.nameTa }, locale)} ({f.status})
                    </option>
                  ))}
                </select>
              </LayerCard.Primary>
            </LayerCard>

            {selectedFarmId && (
              <OwnerBookingManager
                farmId={selectedFarmId}
                locale={locale}
                accessToken={accessToken}
                sectionMode="groups"
              />
            )}
          </>
        )
      )}
    </div>
  );
}

export default function FarmerGroupsPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmerGroupsInner locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
