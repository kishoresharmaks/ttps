'use client';

import { FarmerShell } from '../../../../components/FarmerShell';
import { OwnerRevenueWorkspace } from '../../../../components/OwnerRevenueWorkspace';

export default function FarmerFinanceRevenuePage() {
  return (
    <FarmerShell>
      {({ accessToken }) => <OwnerRevenueWorkspace mode="farmer" accessToken={accessToken} />}
    </FarmerShell>
  );
}
