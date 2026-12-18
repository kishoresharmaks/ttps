'use client';

import { Badge, Button, LayerCard } from '@cloudflare/kumo';
import { FarmStatus, SupportedLocale, getTranslations } from '@ttps/shared';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FarmerFarmHeader, FarmerFarmHeaderData } from '../../../../../components/FarmerFarmHeader';
import {
  FarmerRevisionItem,
  FarmerRevisionRequestsPanel,
} from '../../../../../components/FarmerRevisionRequestsPanel';
import { FarmerShell } from '../../../../../components/FarmerShell';
import { ConsoleAlert, ConsoleLoading } from '../../../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../../../lib/portal-api';

interface FarmStatusHistory {
  farmerUserId: string;
  status: FarmStatus;
  canFarmerResume: boolean;
  revisions?: FarmerRevisionItem[];
  dddpSupportRequests?: Array<{
    id: string;
    status: string;
    notes: string | null;
    createdAt: string;
  }>;
  dddpAssignments?: Array<{
    id: string;
    assignedAt: string;
    dddpProfile: {
      id: string;
      dddpCode: string;
      status: string;
      user: { fullName: string | null } | null;
    };
  }>;
  verificationReviews: Array<{
    id: string;
    fromStatus: FarmStatus;
    toStatus: FarmStatus;
    reason: string | null;
    createdAt: string;
  }>;
}

function FarmCoordinatorSupportInner({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const { id: farmId } = useParams<{ id: string }>();

  const [farm, setFarm] = useState<FarmerFarmHeaderData | null>(null);
  const [statusHistory, setStatusHistory] = useState<FarmStatusHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!accessToken || !farmId) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<FarmerFarmHeaderData>(`/farmer/farms/${farmId}`, { accessToken }),
          portalApiRequest<FarmStatusHistory>(`/farmer/farms/${farmId}/status`, { accessToken }),
        ]);
      })
      .then(([farmRes, statusRes]) => {
        if (!active) return;
        setFarm(farmRes);
        setStatusHistory(statusRes);
      })
      .catch((err: ApiErrorPayload) => {
        if (active) setErrorMsg(err.message || t.farmerPortal.messages.unexpectedError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, farmId, reloadTick, t.farmerPortal.messages.unexpectedError]);

  async function requestCoordinatorHelp() {
    if (!accessToken || !farmId) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/farmer/farms/${farmId}/dddp-request`, {
        method: 'POST',
        accessToken,
        body: { notes: 'Requested from Farmer Portal' },
      });
      const updatedStatus = await portalApiRequest<FarmStatusHistory>(
        `/farmer/farms/${farmId}/status`,
        { accessToken }
      );
      setStatusHistory(updatedStatus);
      setStatusMsg('Coordinator help request sent.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setSaving(false);
    }
  }

  if (!accessToken) return <ConsoleLoading label={t.common.loading} />;

  return (
    <div className="space-y-5">
      <FarmerFarmHeader
        farmId={farmId}
        locale={locale}
        accessToken={accessToken}
        activeTab="support"
        initialFarm={farm}
      />

      {loading && <ConsoleLoading label={t.common.loading} />}
      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-kumo-strong">
            Local Field Coordinator (DDDP) Help
          </span>
          {statusHistory?.dddpAssignments?.[0] ? (
            <Badge variant="green">
              Coordinator: {statusHistory.dddpAssignments[0].dddpProfile.user?.fullName || 'TTPS Coordinator'} (
              {statusHistory.dddpAssignments[0].dddpProfile.dddpCode})
            </Badge>
          ) : (
            <Badge variant="neutral">No coordinator assigned yet</Badge>
          )}
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-3">
          <p className="text-xs text-kumo-subtle">
            A local TTPS field coordinator in your district can visit your farm and help prepare your details and photos before approval. District staff will assign one after you request help.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={
              saving ||
              !farm ||
              farm.status === 'REJECTED' ||
              farm.status === 'SUSPENDED' ||
              Boolean(statusHistory?.dddpSupportRequests?.some((r) => r.status === 'PENDING'))
            }
            onClick={() => void requestCoordinatorHelp()}
          >
            {statusHistory?.dddpSupportRequests?.some((r) => r.status === 'PENDING')
              ? 'Help Request Sent (Waiting)'
              : 'Request Coordinator Help'}
          </Button>
        </LayerCard.Primary>
      </LayerCard>

      {statusHistory && (
        <FarmerRevisionRequestsPanel
          farmId={farmId}
          farmStatus={statusHistory.status}
          farmerUserId={statusHistory.farmerUserId}
          accessToken={accessToken}
          revisions={statusHistory.revisions ?? []}
          showEmptyAndHistory
          onResponded={(msg) => {
            setStatusMsg(msg);
            setReloadTick((n) => n + 1);
          }}
        />
      )}

      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
          {t.farmerPortal.farms.lifecycle.statusHistoryTitle}
        </LayerCard.Secondary>
        <LayerCard.Primary>
          {!statusHistory || statusHistory.verificationReviews.length === 0 ? (
            <p className="text-sm text-kumo-subtle">
              {t.farmerPortal.farms.lifecycle.noHistoryYet}
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {statusHistory.verificationReviews.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2"
                >
                  <div>
                    <span className="font-medium text-kumo-strong">
                      {t.farmerPortal.farms.statuses[item.fromStatus]} →{' '}
                      {t.farmerPortal.farms.statuses[item.toStatus]}
                    </span>
                    {item.reason && (
                      <span className="ml-2 text-kumo-subtle">— {item.reason}</span>
                    )}
                  </div>
                  <span className="text-xs text-kumo-subtle">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export default function FarmerFarmSupportPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmCoordinatorSupportInner locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
