import { resolveLocale } from '@ttps/shared';
import { LegalDocumentView } from '../../../components/LegalDocumentView';
import { fetchLegalDocument } from '../../../lib/legal-api';

export const dynamic = 'force-dynamic';

export default async function CommunityGuidelinesPage({
  params,
}: Readonly<{ params: Promise<{ locale: string }> }>) {
  const { locale: rawLocale } = await params;
  const locale = resolveLocale(rawLocale);
  const doc = await fetchLegalDocument('community-guidelines', locale);
  return <LegalDocumentView locale={locale} doc={doc} />;
}
