'use client';

import { ArrowLeftIcon, QrCodeIcon } from '@phosphor-icons/react';
import { useParams } from 'next/navigation';
import {
  ConsoleLinkButton,
  ConsolePageHeader,
} from '../../../../../components/KumoConsolePrimitives';
import { OwnerBookingManager } from '../../../../../components/OwnerBookingManager';
import { PartnerShell } from '../../../../../components/PartnerWorkspace';

export default function FranchiseFarmBookingsPage() {
  const params = useParams<{ id: string }>();

  return (
    <PartnerShell mode="franchise">
      {({ locale, accessToken }) => (
        <div className="space-y-5">
          <ConsolePageHeader
            eyebrow="Franchise Bookings Console"
            title="Franchise Farm Experiences & Bookings"
            actions={
              <div className="flex flex-wrap gap-2">
                <ConsoleLinkButton href="/franchise">
                  <ArrowLeftIcon size={14} />
                  <span>Back to Franchise Dashboard</span>
                </ConsoleLinkButton>
                <ConsoleLinkButton href="/franchise/qr" variant="primary">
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
