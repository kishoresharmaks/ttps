'use client';

import { useParams } from 'next/navigation';
import { FarmerFarmHeader } from '../../../../../components/FarmerFarmHeader';
import { FarmerShell } from '../../../../../components/FarmerShell';
import { OwnerBookingManager } from '../../../../../components/OwnerBookingManager';

export default function FarmerFarmSlotsPage() {
  const params = useParams<{ id: string }>();
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <div className="space-y-5">
          <FarmerFarmHeader
            farmId={params.id}
            locale={locale}
            accessToken={accessToken}
            activeTab="slots"
          />
          <OwnerBookingManager
            farmId={params.id}
            locale={locale}
            accessToken={accessToken}
            sectionMode="slots"
          />
        </div>
      )}
    </FarmerShell>
  );
}
