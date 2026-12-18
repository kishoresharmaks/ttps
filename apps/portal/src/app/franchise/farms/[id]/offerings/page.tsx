import { PartnerOfferingsEditor } from '../../../../../components/PartnerStandaloneViews';

export default async function FranchiseFarmOfferingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PartnerOfferingsEditor mode="franchise" farmId={id} />;
}
