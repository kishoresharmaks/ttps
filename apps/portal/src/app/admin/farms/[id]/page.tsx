'use client';

import { useParams } from 'next/navigation';
import { OpsFarmReviewView } from '../../../../components/OpsFarmReviewView';

export default function AdminFarmReviewPage() {
  const params = useParams<{ id: string }>();
  return <OpsFarmReviewView mode="admin" farmId={params.id} />;
}
