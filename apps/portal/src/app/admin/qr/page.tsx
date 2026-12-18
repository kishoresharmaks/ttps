'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { getTranslations } from '@ttps/shared';
import { GatePassCheckInCard } from '../../../components/GatePassCheckInCard';
import {
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { OpsShell } from '../../../components/OpsShell';

export default function AdminQrPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => {
        const t = getTranslations(locale);
        if (authLoading) return <ConsoleLoading label={t.common.loading} />;
        if (!accessToken || !actor || !actor.mfaVerified) {
          return (
            <ConsoleLinkButton href="/admin/login" variant="primary">
              {t.opsPortal.signInCta}
            </ConsoleLinkButton>
          );
        }
        return (
          <div className="max-w-3xl space-y-5">
            <ConsolePageHeader
              eyebrow={t.opsPortal.adminEyebrow}
              title="Visitor Gate QR Scanner & Entry Desk"
              subtitle="Scan a guest pass using your camera, upload a pass image, or verify pass codes manually across any farm."
              icon={<QrCodeIcon size={20} weight="duotone" />}
              actions={
                <ConsoleLinkButton href="/admin/bookings" variant="secondary">
                  <ArrowLeftIcon size={14} />
                  <span>Bookings Explorer</span>
                </ConsoleLinkButton>
              }
            />
            <GatePassCheckInCard accessToken={accessToken} />
          </div>
        );
      }}
    </OpsShell>
  );
}
