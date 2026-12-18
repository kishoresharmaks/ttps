'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { GatePassCheckInCard } from '../../../components/GatePassCheckInCard';
import {
  ConsoleLinkButton,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { PartnerShell } from '../../../components/PartnerWorkspace';

export default function FranchiseCheckInPage() {
  return (
    <PartnerShell mode="franchise">
      {({ accessToken }) => (
        <div className="max-w-2xl space-y-5">
          <ConsolePageHeader
            eyebrow="Gate Operations"
            title="Visitor Gate Check-In & Check-Out"
            subtitle="Verify signed QR visit passes when guests arrive at your franchise farm and mark check-out on departure."
            icon={<QrCodeIcon size={20} weight="duotone" />}
            actions={
              <ConsoleLinkButton href="/franchise">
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
