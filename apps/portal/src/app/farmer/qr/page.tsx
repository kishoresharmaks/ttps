'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { FarmerShell } from '../../../components/FarmerShell';
import { GatePassCheckInCard } from '../../../components/GatePassCheckInCard';
import { ConsoleLinkButton, ConsolePageHeader } from '../../../components/KumoConsolePrimitives';

export default function FarmerQrPage() {
  return (
    <FarmerShell>
      {({ accessToken }) => (
        <div className="max-w-3xl space-y-5">
          <ConsolePageHeader
            eyebrow="Farm Gate Entry"
            title="QR Pass Scanner & Guest Check-In"
            subtitle="Scan a visitor's booking QR pass when guests arrive at your farm, collect Pay on Arrival if due, and check them out when they depart."
            icon={<QrCodeIcon size={20} weight="duotone" />}
            actions={
              <ConsoleLinkButton href="/farmer" variant="secondary">
                <ArrowLeftIcon size={14} />
                <span>Back to My Farms</span>
              </ConsoleLinkButton>
            }
          />
          <GatePassCheckInCard accessToken={accessToken} />
        </div>
      )}
    </FarmerShell>
  );
}
