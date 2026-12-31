import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';

export interface MobileSharePayload {
  title: string;
  description: string;
  canonicalUrl: string;
}

/**
 * Centralized native Android sharing helper.
 *
 * CRITICAL INVARIANT: Never includes any image URL in the shared title, message,
 * or copied clipboard content. Social platforms fetch the 1200x630 OG preview
 * directly from the canonical public page's server-rendered metadata.
 */
export async function shareEntityLink(payload: MobileSharePayload): Promise<'shared' | 'dismissed' | 'copied'> {
  const cleanUrl = payload.canonicalUrl.trim();
  const message = `${payload.title}\n\n${payload.description}\n\n${cleanUrl}`;

  try {
    const result = await Share.share({
      title: payload.title,
      message,
    });
    if (result.action === Share.dismissedAction) {
      return 'dismissed';
    }
    return 'shared';
  } catch {
    await Clipboard.setStringAsync(cleanUrl).catch(() => {});
    return 'copied';
  }
}

export async function copyCanonicalUrlOnly(canonicalUrl: string): Promise<void> {
  await Clipboard.setStringAsync(canonicalUrl.trim());
}
