'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { GatePassCheckInCard } from '../../../components/GatePassCheckInCard';
import {
  ConsoleLinkButton,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { PartnerShell } from '../../../components/PartnerWorkspace';

export default function PartnerCheckInPage() {
  return (
    <PartnerShell mode="partner">
      {({ accessToken }) => (
        <div className="max-w-2xl space-y-5">
          <ConsolePageHeader
            eyebrow="Gate Operations"
            title="Visitor Gate Check-In & Check-Out"
            subtitle="Verify signed QR visit passes when guests arrive at your property and mark check-out on departure."
            icon={<QrCodeIcon size={20} weight="duotone" />}
            actions={
              <ConsoleLinkButton href="/partner">
                <ArrowLeftIcon size={14} />
                <span>Back to Partner Console</span>
              </ConsoleLinkButton>
            }
          />
          <GatePassCheckInCard accessToken={accessToken} />
        </div>
      )}
    </PartnerShell>
  );
}
