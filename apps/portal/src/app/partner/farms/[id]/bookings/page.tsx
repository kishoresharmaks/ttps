'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { useParams } from 'next/navigation';
import {
  ConsoleLinkButton,
  ConsolePageHeader,
} from '../../../../../components/KumoConsolePrimitives';
import { OwnerBookingManager } from '../../../../../components/OwnerBookingManager';
import { PartnerShell } from '../../../../../components/PartnerWorkspace';

export default function PartnerFarmBookingsPage() {
  const params = useParams<{ id: string }>();

  return (
    <PartnerShell mode="partner">
      {({ locale, accessToken }) => (
        <div className="space-y-5">
          <ConsolePageHeader
            eyebrow="Independent Partner Bookings Console"
            title="Partner Farm Experiences & Bookings"
            actions={
              <div className="flex flex-wrap gap-2">
                <ConsoleLinkButton href="/partner">
                  <ArrowLeftIcon size={14} />
                  <span>Back to Partner Dashboard</span>
                </ConsoleLinkButton>
                <ConsoleLinkButton href="/partner/qr" variant="primary">
                  <QrCodeIcon size={14} />
                  <span>QR Check-In Scanner</span>
                </ConsoleLinkButton>
              </div>
            }
          />
          <OwnerBookingManager farmId={params.id} locale={locale} accessToken={accessToken} />
        </div>
      )}
    </PartnerShell>
  );
}
