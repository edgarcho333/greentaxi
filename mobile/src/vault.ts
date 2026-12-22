import * as Store from 'expo-secure-store';
import { Platform } from 'react-native';
import { livePreview, type Receipt, type Attempt } from './api';

// Browser storage is deliberately limited to a local Playwright preview tab.
function testBrowser() {
  if (typeof location === 'undefined' || !['localhost', '127.0.0.1'].includes(location.hostname))
    throw new Error('Native app required');
  return sessionStorage;
}
async function get<T>(key: string): Promise<T | null> {
  if (livePreview) key = 'preview.' + key;
  const raw = Platform.OS === 'web' ? testBrowser().getItem(key) : await Store.getItemAsync(key);
  return raw ? JSON.parse(raw) : null;
}
async function put(key: string, value: unknown) {
  if (livePreview) key = 'preview.' + key;
  const raw = JSON.stringify(value);
  if (Platform.OS === 'web') testBrowser().setItem(key, raw);
  else await Store.setItemAsync(key, raw, { keychainAccessible: Store.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export const pending = () => get<Attempt>('pending');
export const stage = (value: Attempt | null) => put('pending', value);
export const ids = async () => (await get<number[]>('bookings')) ?? [];
export const receipt = (id: number) => get<Receipt>('ticket.' + id);
let writing = Promise.resolve();
export function remember(received: Receipt) {
  const next = writing.then(async () => {
    const current = await ids();
    await Promise.all([
      put('ticket.' + received.id, received),
      put('bookings', [...new Set([received.id, ...current])]),
    ]);
  });
  writing = next.catch(() => {});
  return next;
}
export async function save(received: Receipt) {
  // Persist the receipt and index in parallel while clearing the staged pending attempt.
  await Promise.all([remember(received), stage(null)]);
}

export type SavedContact = { phone?: string; address?: string };
export const readContact = () => get<SavedContact>('contact');
export const writeContact = (value: SavedContact) => put('contact', value);

export const readLanguage = () => get<string>('language');
export const writeLanguage = (code: string) => put('language', code);
