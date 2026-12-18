'use client';

import { useParams } from 'next/navigation';
import { PartnerFarmDetailEditor } from '../../../../components/PartnerFarmDetailEditor';

export default function FranchiseFarmDetailPage() {
  const params = useParams<{ id: string }>();
  return <PartnerFarmDetailEditor mode="franchise" farmId={params.id} />;
}
