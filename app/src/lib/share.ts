import * as Sharing from 'expo-sharing';
import type { RefObject } from 'react';
import { Platform } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/**
 * Turns a card on screen into a picture and opens the share sheet, so it can go to WhatsApp,
 * Instagram, Messages and so on. On the web it uses the browser's share sheet where there is
 * one, and otherwise downloads the picture.
 */
export async function shareCard(ref: RefObject<any>, name: string, text: string): Promise<'shared' | 'downloaded'> {
  if (Platform.OS !== 'web') {
    const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile', width: 1080 });
    await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: text });
    return 'shared';
  }
  const dataUri: string = await captureRef(ref, { format: 'png', quality: 1, result: 'data-uri' } as any);
  const blob = await (await fetch(dataUri)).blob();
  const file = new File([blob], `${name}.png`, { type: 'image/png' });
  const nav: any = navigator;
  if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], text }); return 'shared'; }
  const a = document.createElement('a');
  a.href = dataUri; a.download = `${name}.png`; a.click();
  return 'downloaded';
}
