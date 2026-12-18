'use client';

import { OwnerRevenueWorkspace } from '../../../../components/OwnerRevenueWorkspace';
import { PartnerShell } from '../../../../components/PartnerWorkspace';

export default function PartnerFinanceRevenuePage() {
  return (
    <PartnerShell mode="partner">
      {({ accessToken }) => <OwnerRevenueWorkspace mode="partner" accessToken={accessToken} />}
    </PartnerShell>
  );
}
