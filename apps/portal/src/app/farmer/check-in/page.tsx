'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { FarmerShell } from '../../../components/FarmerShell';
import { GatePassCheckInCard } from '../../../components/GatePassCheckInCard';
import { ConsoleLinkButton, ConsolePageHeader } from '../../../components/KumoConsolePrimitives';

export default function FarmerCheckInPage() {
  return (
    <FarmerShell>
      {({ accessToken }) => (
        <div className="max-w-3xl space-y-5">
          <ConsolePageHeader
            eyebrow="Farm Gate Entry"
            title="Check In Visiting Guests"
            subtitle="Verify a visitor's booking pass when they arrive at your farm gate, and mark the visit complete when they leave."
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
