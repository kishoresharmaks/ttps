'use client';

import { QrCodeIcon } from '@phosphor-icons/react';
import { getTranslations } from '@ttps/shared';
import { GatePassCheckInCard } from '../../../components/GatePassCheckInCard';
import {
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { OpsShell } from '../../../components/OpsShell';

export default function StaffQrPage() {
  return (
    <OpsShell mode="staff">
      {({ locale, accessToken, actor, authLoading }) => {
        const t = getTranslations(locale);
        if (authLoading) return <ConsoleLoading label={t.common.loading} />;
        if (!accessToken || !actor) {
          return (
            <ConsoleLinkButton href="/staff/login" variant="primary">
              {t.opsPortal.signInCta}
            </ConsoleLinkButton>
          );
        }
        return (
          <div className="max-w-2xl space-y-5">
            <ConsolePageHeader
              eyebrow="Visitor Entry Desk"
              title="Visitor Gate Check-In & Check-Out"
              subtitle="Check a visitor booking pass when guests arrive at the farm and mark their visit completed when they leave."
              icon={<QrCodeIcon size={20} weight="duotone" />}
            />
            <GatePassCheckInCard accessToken={accessToken} />
          </div>
        );
      }}
    </OpsShell>
  );
}
