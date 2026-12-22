import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { isDevice } from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { ApiError, livePreview, registerDevice, subscribe, unregisterDevice, unsubscribe, type Receipt } from './api';
import { ids, receipt } from './vault';
import { clearAllReminders } from './reminders';
const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
export const supported =
  !livePreview && Platform.OS !== 'web' && isDevice && !!projectId && Constants.appOwnership !== 'expo';
const sent = new Map<number, string>();
let sentDeviceToken: string | null = null;
const preferenceKey = 'push.preference';
const deviceTokenKey = 'push.device';
const devicePendingKey = 'push.device.pending';
const tokenKey = (id: number) => 'push.' + id;
const pendingKey = (id: number) => 'push.pending.' + id;
const save = (key: string, value: string) =>
  SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
const get = SecureStore.getItemAsync;

// Serialize opt-out with token rotation and retries. No late registration should
// undo a completed opt-out or lose the device token needed to revoke it.
let queue = Promise.resolve();
function serial<T>(work: () => Promise<T>) {
  const result = queue.then(work);
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}

export async function pushState(waiting: number[]) {
  const preference = await get(preferenceKey);
  const attached = await Promise.all(waiting.map((id) => get(tokenKey(id))));
  const deviceToken = await get(deviceTokenKey);
  const notifications = await import('expo-notifications');
  const permission = await notifications.getPermissionsAsync();
  return {
    removing: preference === 'removing',
    enabled: preference === 'enabled' || (!preference && (!!deviceToken || attached.some(Boolean))),
    unregistered: attached.some((token) => !token),
    denied: !permission.granted && !permission.canAskAgain,
  };
}

async function saveDeviceRegistration(data: string, locale = 'ka') {
  if (sentDeviceToken === data) return;
  const previous = await get(deviceTokenKey);
  const pending = await get(devicePendingKey);
  if (pending && pending !== previous && pending !== data) await unregisterDevice(pending);
  if (previous !== data) await save(devicePendingKey, data);
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'unknown';
  await registerDevice(data, previous, platform, locale);
  if (previous !== data) await save(deviceTokenKey, data);
  if (previous !== data || pending) await SecureStore.deleteItemAsync(devicePendingKey);
  sentDeviceToken = data;
}

async function revokeAll() {
  // Persist the opt-out before networking. Keep unacknowledged destinations
  // for a later retry even when their booking has already been decided.
  await save(preferenceKey, 'removing');
  sent.clear();
  sentDeviceToken = null;
  let failures = 0;
  try {
    const deviceKeys = [deviceTokenKey, devicePendingKey];
    const deviceTokens = new Set(
      (await Promise.all(deviceKeys.map((key) => get(key)))).filter((token) => token !== null),
    );
    for (const token of deviceTokens) await unregisterDevice(token);
    for (const key of deviceKeys) await SecureStore.deleteItemAsync(key);
  } catch {
    failures++;
  }
  for (const id of await ids()) {
    try {
      const keys = [tokenKey(id), pendingKey(id)];
      const tokens = new Set(
        (await Promise.all(keys.map((key) => get(key)))).filter((token) => token !== null),
      );
      if (!tokens.size) continue;
      const link = await receipt(id);
      if (!link) throw new Error('No local receipt');
      for (const token of tokens) await unsubscribe(link, token);
      for (const key of keys) await SecureStore.deleteItemAsync(key);
    } catch {
      failures++;
    }
  }
  if (failures) throw new Error('Incomplete opt-out');
  await clearAllReminders();
  await save(preferenceKey, 'disabled');
}
export const disablePush = () => serial(revokeAll);

// Register this device for general announcements whenever notification
// permission is already granted and the passenger has not opted out.
export function syncDevicePush(locale = 'ka') {
  return serial(async () => {
    if (!supported) return false;
    const preference = await get(preferenceKey);
    if (preference === 'removing' || preference === 'disabled') return false;
    const n = await import('expo-notifications');
    const permission = await n.getPermissionsAsync();
    if (!permission.granted) return false;
    if (Platform.OS === 'android')
      await n.setNotificationChannelAsync('bookings', {
        name: 'ჯავშნები',
        importance: n.AndroidImportance.HIGH,
      });
    const { data } = await n.getExpoPushTokenAsync({ projectId });
    await saveDeviceRegistration(data, locale);
    return true;
  });
}

// true = an order just created here. false = background refresh/rotation.
// Only a specific action in PushControls reverses a previous opt-out.
export function enablePush(tickets: Receipt[], ask: boolean | 'opt-in', onChanged: () => void, locale = 'ka') {
  return serial(async () => {
    if (!supported) return false;
    const preference = await get(preferenceKey);
    if (preference === 'removing' || (preference === 'disabled' && ask !== 'opt-in')) return false;
    const eligible = [];
    for (const link of tickets) {
      if (!ask && sent.has(link.id)) continue;
      const previous = await get(tokenKey(link.id));
      const pending = await get(pendingKey(link.id));
      // Importing a private link never authorizes push, even if the OS has
      // already granted permission for other bookings on this installation.
      if (ask || previous || pending) eligible.push({ link, previous, pending });
    }
    if (!eligible.length && !ask) return false;
    const n = await import('expo-notifications');
    if (Platform.OS === 'android')
      await n.setNotificationChannelAsync('bookings', {
        name: 'ჯავშნები',
        importance: n.AndroidImportance.HIGH,
      });
    let permission = await n.getPermissionsAsync();
    if (!permission.granted && ask) permission = await n.requestPermissionsAsync();
    if (!permission.granted) return false;
    if (preference !== 'enabled') await save(preferenceKey, 'enabled');
    const { data } = await n.getExpoPushTokenAsync({ projectId });
    let changed = false;
    let failures = 0;
    try {
      await saveDeviceRegistration(data, locale);
    } catch {
      failures++;
    }
    if (eligible.length) {
      for (const { link: r, previous, pending } of eligible) {
        if (sent.get(r.id) === data) continue;
        try {
          // A lost PUT response can leave either token active on the server.
          if (pending && pending !== previous && pending !== data) await unsubscribe(r, pending);
          if (previous !== data) await save(pendingKey(r.id), data);
          await subscribe(r, data, previous);
          if (previous !== data) await save(tokenKey(r.id), data);
          if (previous !== data || pending) await SecureStore.deleteItemAsync(pendingKey(r.id));
          sent.set(r.id, data);
        } catch (e) {
          if (e instanceof ApiError && e.status === 409 && e.code === 'BOOKING_DECIDED') changed = true;
          else failures++;
        }
      }
    }
    if (changed) onChanged();
    if (failures) throw new Error('Some subscriptions could not be saved');
    return true;
  });
}
export function observePush(open: (id: number) => void, refresh: () => void) {
  if (!supported) return;
  let stopped = false;
  const listeners: { remove(): void }[] = [];
  const retryOptOut = () => {
    void serial(async () => {
      if ((await get(preferenceKey)) === 'removing') {
        await revokeAll();
        if (!stopped) refresh();
      }
    }).catch(() => {}); // The pending state and retry button remain visible.
  };
  retryOptOut();
  listeners.push(
    AppState.addEventListener('change', (state) => {
      if (state === 'active') retryOptOut();
      else if (state === 'background') {
        sent.clear();
        sentDeviceToken = null;
      }
    }),
  );
  void import('expo-notifications')
    .then((n) => {
      if (stopped) return;
      n.setNotificationHandler({
        handleNotification: async () => {
          const preference = await get(preferenceKey);
          const show = preference !== 'disabled' && preference !== 'removing';
          return {
            shouldShowBanner: show,
            shouldShowList: show,
            shouldPlaySound: show,
            shouldSetBadge: false,
          };
        },
      });
      const onTap = (response: import('expo-notifications').NotificationResponse) => {
        const id = response.notification.request.content.data?.bookingId;
        if (typeof id === 'number' && Number.isSafeInteger(id)) open(id);
        n.clearLastNotificationResponse();
      };
      listeners.push(
        n.addNotificationReceivedListener(refresh),
        n.addNotificationResponseReceivedListener(onTap),
        n.addPushTokenListener(() => {
          sent.clear();
          sentDeviceToken = null;
          refresh();
        }),
      );
      const last = n.getLastNotificationResponse();
      if (last) onTap(last);
    })
    .catch(() => {});
  return () => {
    stopped = true;
    listeners.forEach((l) => l.remove());
  };
}
