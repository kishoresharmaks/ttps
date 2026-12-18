'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { GatePassCheckInCard } from '../../../components/GatePassCheckInCard';
import {
  ConsoleLinkButton,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { PartnerShell } from '../../../components/PartnerWorkspace';

export default function FranchiseQrPage() {
  return (
    <PartnerShell mode="franchise">
      {({ accessToken }) => (
        <div className="max-w-3xl space-y-5">
          <ConsolePageHeader
            eyebrow="Gate Operations"
            title="QR Pass Scanner & Guest Check-In"
            subtitle="Scan or verify signed QR visit passes when guests arrive at your franchise farm, collect arrival payment if due, and record check-out."
            icon={<QrCodeIcon size={20} weight="duotone" />}
            actions={
              <ConsoleLinkButton href="/franchise" variant="secondary">
                <ArrowLeftIcon size={14} />
                <span>Back to Franchise Console</span>
              </ConsoleLinkButton>
            }
          />
          <GatePassCheckInCard accessToken={accessToken} />
        </div>
      )}
    </PartnerShell>
  );
}
