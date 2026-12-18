'use client';

import { OwnerRevenueWorkspace } from '../../../../components/OwnerRevenueWorkspace';
import { PartnerShell } from '../../../../components/PartnerWorkspace';

export default function FranchiseFinanceRevenuePage() {
  return (
    <PartnerShell mode="franchise">
      {({ accessToken }) => <OwnerRevenueWorkspace mode="franchise" accessToken={accessToken} />}
    </PartnerShell>
  );
}
