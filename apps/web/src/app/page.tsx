import { resolveLocale } from '@ttps/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function RootRedirectPage() {
  const cookieStore = await cookies();
  const preferred = resolveLocale(cookieStore.get('ttps_locale')?.value);
  redirect(`/${preferred}`);
}
