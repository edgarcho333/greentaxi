import { createECDH, ECDH } from 'node:crypto';
import { generateRequestDetails } from 'web-push';

export type BrowserPushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
export type BookingPushResult = 'sent' | 'gone' | 'invalid' | 'retry';

const expoTokenPattern = /^Expo(?:nent)?PushToken\[[A-Za-z0-9._-]{16,128}\]$/;

export function validateExpoPushToken(value: unknown): string | null {
  return typeof value === 'string' && expoTokenPattern.test(value) ? value : null;
}

function isExpoSubscription(subscription: BrowserPushSubscription): boolean {
  return subscription.keys?.p256dh === 'expo' && subscription.keys?.auth === 'expo';
}

function pushEndpoint(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096 || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.pathname === '/') return null;
    const host = url.hostname;
    const google = host === 'fcm.googleapis.com' && /^\/(?:fcm\/send|wp)\/.+/.test(url.pathname);
    const apple = host.endsWith('.push.apple.com');
    const firefox = host === 'updates.push.services.mozilla.com' && url.pathname.startsWith('/wpush/');
    return google || apple || firefox ? url.href : null;
  } catch {
    return null;
  }
}

function keyBytes(value: unknown, length: number): Buffer | null {
  if (typeof value !== 'string' || value.length !== Math.ceil(length * 4 / 3)) return null;
  const bytes = Buffer.from(value, 'base64url');
  return bytes.length === length && bytes.toString('base64url') === value ? bytes : null;
}

// Accept the standard PushSubscription.toJSON() shape and retain only delivery fields.
export function validateBrowserPushSubscription(raw: unknown): BrowserPushSubscription | null {
  if (!raw || typeof raw !== 'object' || !('endpoint' in raw) || !('keys' in raw)) return null;
  const endpoint = pushEndpoint(raw.endpoint);
  const keys = raw.keys;
  if (!endpoint || !keys || typeof keys !== 'object' || !('p256dh' in keys) || !('auth' in keys)) return null;
  const publicKey = keyBytes(keys.p256dh, 65);
  const auth = keyBytes(keys.auth, 16);
  if (publicKey?.[0] !== 4 || !auth) return null;
  try {
    ECDH.convertKey(publicKey, 'prime256v1');
    return { endpoint, keys: { p256dh: publicKey.toString('base64url'), auth: auth.toString('base64url') } };
  } catch {
    return null;
  }
}

function vapidDetails() {
  const publicKey = process.env.PASSENGER_VAPID_PUBLIC_KEY;
  const privateKey = process.env.PASSENGER_VAPID_PRIVATE_KEY;
  const secret = keyBytes(privateKey, 32);
  if (!publicKey || !privateKey || !secret || !keyBytes(publicKey, 65)) return null;
  try {
    const key = createECDH('prime256v1');
    key.setPrivateKey(secret);
    if (key.getPublicKey().toString('base64url') !== publicKey) return null;
    return { subject: 'https://green-taxi.ge/', publicKey, privateKey };
  } catch {
    return null;
  }
}

export function getPublicPushKey(): string | null {
  return vapidDetails()?.publicKey ?? null;
}

export type ExpoMessage = { title: string; body: string; data: Record<string, unknown> };

function expoHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const accessToken = process.env.EXPO_ACCESS_TOKEN?.trim();
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
}

async function sendExpoMessage(token: string, message: ExpoMessage): Promise<BookingPushResult> {
  const validToken = validateExpoPushToken(token);
  if (!validToken) return 'invalid';
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: expoHeaders(),
      body: JSON.stringify({ to: validToken, sound: 'default', priority: 'high', channelId: 'bookings', ...message }),
      redirect: 'manual',
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return response.status === 400 ? 'invalid' : 'retry';
    }
    const payload = await response.json().catch(() => null) as {
      data?: { status?: string; details?: { error?: string } } | Array<{ status?: string; details?: { error?: string } }>;
    } | null;
    const ticket = Array.isArray(payload?.data) ? payload?.data[0] : payload?.data;
    if (ticket?.status === 'ok') return 'sent';
    if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') return 'gone';
    return 'retry';
  } catch {
    return 'retry';
  }
}

/** Sends one notification payload to a batch of up to 100 Expo push tokens. */
export async function sendExpoPushBatch(tokens: readonly string[], message: ExpoMessage): Promise<BookingPushResult[]> {
  const validated = tokens.map(token => validateExpoPushToken(token));
  const results: BookingPushResult[] = validated.map(token => (token ? 'retry' : 'invalid'));
  const validIndices: number[] = [];
  const body: Array<Record<string, unknown>> = [];
  for (let i = 0; i < validated.length; i++) {
    const token = validated[i];
    if (!token) continue;
    validIndices.push(i);
    body.push({ to: token, sound: 'default', priority: 'high', channelId: 'bookings', ...message });
  }
  if (!body.length) return results;
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: expoHeaders(),
      body: JSON.stringify(body),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      const status: BookingPushResult = response.status === 400 ? 'invalid' : 'retry';
      for (const index of validIndices) results[index] = status;
      return results;
    }
    const payload = await response.json().catch(() => null) as {
      data?: Array<{ status?: string; details?: { error?: string } }>;
    } | null;
    const tickets = Array.isArray(payload?.data) ? payload.data : [];
    for (let i = 0; i < validIndices.length; i++) {
      const ticket = tickets[i];
      if (ticket?.status === 'ok') results[validIndices[i]] = 'sent';
      else if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') results[validIndices[i]] = 'gone';
      else results[validIndices[i]] = 'retry';
    }
    return results;
  } catch {
    return results;
  }
}

const routeLabel = (direction?: string) => direction === 'tbilisi-gori' ? 'თბილისი → გორი' : 'გორი → თბილისი';

function sendExpoBookingPush(
  token: string,
  notification: { bookingId: number; decision: 'confirmed' | 'rejected' },
  details?: { date?: string; time?: string; direction?: string },
): Promise<BookingPushResult> {
  const route = routeLabel(details?.direction);
  const slot = details?.date && details?.time ? `${details.date.split('-').reverse().slice(0, 2).join('/')}, ${details.time}` : '';
  const title = notification.decision === 'confirmed'
    ? 'ჯავშანი დადასტურდა · Green Taxi'
    : 'განაცხადი უარყოფილია · Green Taxi';
  const body = notification.decision === 'confirmed'
    ? (slot
        ? `№${notification.bookingId} · ${route} · ${slot}. უფასო გაუქმება რეისამდე 1 სთ-ით ადრე.`
        : `თქვენი ჯავშანი №${notification.bookingId} დადასტურებულია.`)
    : `№${notification.bookingId} ვერ დადასტურდა. გახსენით აპი სხვა რეისის ასარჩევად ან დაგვიკავშირდით.`;
  return sendExpoMessage(token, { title, body, data: { bookingId: notification.bookingId, decision: notification.decision } });
}

export type PassengerReminder = { bookingId: number; minutes: 60 | 15; time: string; direction: string };

/** Departure reminder for a native app device. Carries no passenger details. */
export function sendReminderPush(token: string, reminder: PassengerReminder): Promise<BookingPushResult> {
  const route = routeLabel(reminder.direction);
  const hour = reminder.minutes === 60;
  return sendExpoMessage(token, {
    title: hour ? 'Green Taxi · 1 საათში' : 'Green Taxi · 15 წუთში',
    body: hour
      ? `№${reminder.bookingId} · ${route} · რეისი ${reminder.time}-ზე გადის.`
      : `№${reminder.bookingId} · ${route} · მზად იყავით, გასვლა ${reminder.time}-ზე.`,
    data: { bookingId: reminder.bookingId, reminder: reminder.minutes },
  });
}

export async function sendBookingPush(
  subscription: BrowserPushSubscription,
  notification: { bookingId: number; decision: 'confirmed' | 'rejected' },
  details?: { date?: string; time?: string; direction?: string },
): Promise<BookingPushResult> {
  if (isExpoSubscription(subscription)) return sendExpoBookingPush(subscription.endpoint, notification, details);
  // Also validate persisted subscriptions when an outbox worker picks them up.
  const destination = validateBrowserPushSubscription(subscription);
  if (!destination) return 'invalid';
  const vapid = vapidDetails();
  if (!vapid) return 'retry';
  try {
    const encrypted = generateRequestDetails(destination, JSON.stringify({
      bookingId: notification.bookingId, decision: notification.decision,
    }), { vapidDetails: vapid, TTL: 24 * 60 * 60, urgency: 'high' });
    const response = await fetch(destination.endpoint, {
      method: 'POST', headers: encrypted.headers, body: new Uint8Array(encrypted.body),
      redirect: 'manual', signal: AbortSignal.timeout(5_000),
    });
    await response.body?.cancel();
    if (response.ok) return 'sent';
    if (response.status === 404 || response.status === 410) return 'gone';
    // A failed authorization, throttling or a provider outage does not revoke the subscription.
    return 'retry';
  } catch {
    // Provider responses and library errors can contain the subscription capability URL.
    return 'retry';
  }
}
