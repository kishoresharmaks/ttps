'use client';

import { useParams } from 'next/navigation';
import { PartnerFarmDetailEditor } from '../../../../components/PartnerFarmDetailEditor';

export default function PartnerFarmDetailPage() {
  const params = useParams<{ id: string }>();
  return <PartnerFarmDetailEditor mode="partner" farmId={params.id} />;
}
