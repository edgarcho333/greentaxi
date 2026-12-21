import { Platform } from 'react-native';
import { isDevice } from 'expo-device';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import type { Snapshot } from './api';

const prefix = 'gt-rem-';
const key1h = (id: number) => `${prefix}1h-${id}`;
const key15m = (id: number) => `${prefix}15m-${id}`;
const canSchedule = Platform.OS !== 'web' && isDevice && Constants.appOwnership !== 'expo';

/**
 * Keeps local on-device departure reminders (1h + 15m before trip) synced
 * with confirmed upcoming bookings. Automatically cancels reminders for
 * cancelled/rejected/departed trips without needing server cron triggers.
 */
export async function syncReminders(snapshots: Snapshot[]) {
  if (!canSchedule) return;
  try {
    // Turning notifications off in the app must also stop local reminders.
    const preference = await SecureStore.getItemAsync('push.preference');
    if (preference === 'disabled' || preference === 'removing') {
      await clearAllReminders();
      return;
    }
    const Notifications = await import('expo-notifications');
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('bookings', {
        name: 'ჯავშნები',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const existing = new Map(
      scheduled.filter((n) => n.identifier.startsWith(prefix)).map((n) => [n.identifier, n]),
    );

    const desired = new Set<string>();
    const nowMs = Date.now();

    for (const snap of snapshots) {
      const b = snap.booking;
      if (b.status !== 'confirmed') continue;
      // This device is subscribed on the server for this booking, so the server
      // sends both reminders as push. Local ones remain only as a fallback.
      if (await SecureStore.getItemAsync('push.' + b.id)) continue;
      const departureMs = Date.parse(`${b.date}T${b.time}:00+04:00`);
      if (!Number.isFinite(departureMs) || departureMs <= nowMs) continue;

      const routeText = b.direction === 'gori-tbilisi' ? 'გორი → თბილისი' : 'თბილისი → გორი';
      const pickupText = b.direction === 'gori-tbilisi' ? b.goriAddress : b.pickupStopName || 'თბილისი';
      const stamp = `${b.date} ${b.time}`;

      const plans = [
        {
          id: key1h(b.id),
          at: departureMs - 60 * 60_000,
          title: 'Green Taxi · 1 საათში',
          body: `რეისი ${b.time} (${routeText}) 1 საათში გადის.`,
        },
        {
          id: key15m(b.id),
          at: departureMs - 15 * 60_000,
          title: 'Green Taxi · 15 წუთში',
          body: `მზად იყავით, გასვლა ${b.time}-ზე (${pickupText}).`,
        },
      ];

      for (const plan of plans) {
        if (plan.at <= nowMs + 30_000) continue;
        desired.add(plan.id);
        const current = existing.get(plan.id);
        if (current?.content?.data?.stamp === stamp) continue;
        if (current) await Notifications.cancelScheduledNotificationAsync(plan.id);
        await Notifications.scheduleNotificationAsync({
          identifier: plan.id,
          content: {
            title: plan.title,
            body: plan.body,
            sound: 'default',
            data: { bookingId: b.id, stamp },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: new Date(plan.at),
            ...(Platform.OS === 'android' ? { channelId: 'bookings' } : {}),
          },
        });
      }
    }

    for (const id of existing.keys()) {
      if (!desired.has(id)) {
        await Notifications.cancelScheduledNotificationAsync(id);
      }
    }
  } catch {
    // Non-critical: never interrupt booking flow if OS notification scheduling fails.
  }
}

export async function clearAllReminders() {
  if (!canSchedule) return;
  try {
    const Notifications = await import('expo-notifications');
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (n.identifier.startsWith(prefix)) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
    }
  } catch {
    // Ignore cleanup errors.
  }
}
