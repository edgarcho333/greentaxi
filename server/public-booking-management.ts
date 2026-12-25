import { createHash, randomBytes } from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import type { PublicBookingManagement } from '../src/api.js';
import { PUBLIC_BOOKING_OFFICE_PHONE } from '../shared/public-booking.js';
import { normalizePhone } from '../shared/phone.js';
import type { Database, DatabaseRow } from './database.js';

import { clearPassengerDecision, storePassengerSubscription } from './passenger-push-queue.js';
import { removePushDevice, upsertPushDevice } from './passenger-broadcast-push.js';
import { scheduleReminders } from './passenger-reminders.js';
import { getPublicPushKey, validateBrowserPushSubscription, validateExpoPushToken } from './passenger-web-push.js';

const tokenPattern = /^gtbooking_[A-Za-z0-9_-]{43}$/;
const cancellationLeadTime = 60 * 60 * 1_000;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Called inside the same transaction as public creation and its private receipt. */
export async function issuePublicBookingAccess(database: Database, bookingId: number, now: Date): Promise<string> {
  const token = `gtbooking_${randomBytes(32).toString('base64url')}`;
  await database.prepare('INSERT INTO public_booking_access(booking_id,token_hash,created_at) VALUES (?,?,?)')
    .run(bookingId, tokenHash(token), now.toISOString());
  // A fragment is never sent in the HTTP request URL or Referer. The protected
  // idempotency receipt retains this original delivery URL for an exact retry.
  return `/booking/${bookingId}#${token}`;
}

function management(row: DatabaseRow, now: Date): PublicBookingManagement {
  const confirmed = row.status === 'confirmed';
  const day = confirmed ? row.assigned_date : row.requested_date;
  const time = confirmed ? row.assigned_time : row.requested_time;
  const departure = new Date(`${day}T${time}:00+04:00`).getTime();
  const deadline = confirmed && Number.isFinite(departure) ? departure - cancellationLeadTime : null;
  const cancelled = row.deleted_at !== null;
  const reason = cancelled ? 'ALREADY_CANCELLED'
    : confirmed && (deadline === null || now.getTime() > deadline) ? 'DEPARTURE_TOO_CLOSE' : null;
  return {
    booking: {
      ...(cancelled && !confirmed && ['delete', 'website.reject'].includes(row.last_disposition) ? { staffDecision: 'rejected' as const } : {}),
      id: row.id, phone: normalizePhone(row.phone) ?? row.phone, direction: row.direction,
      bookingType: row.booking_type ?? 'passenger', seats: row.seats,
      luggage: Boolean(row.luggage), dog: Boolean(row.dog), goriAddress: row.gori_address,
      pickupStopName: row.pickup_stop_name, didubeName: row.didube_name, didubeAddress: row.didube_address,
      date: day, time, status: cancelled ? 'cancelled' : row.status,
    },
    cancellation: { allowed: reason === null, reason, deadline: deadline === null ? null : new Date(deadline).toISOString() },
    serverNow: now.toISOString(), officePhone: PUBLIC_BOOKING_OFFICE_PHONE,
  };
}

type Services = {
  database: Database;
  now: () => Date;
  reject: (status: number, message: string, code?: string) => never;
  audit: (action: string, bookingId: number, details: Record<string, unknown>) => Promise<void>;
  rateLimit: (scope: string, maximum: number, interval: number) => RequestHandler;
};

export function mountPublicBookingManagement(app: Express, { database, now, reject, audit, rateLimit }: Services): void {
  const unavailable = () => reject(404, 'ბმული არასწორია ან აღარ არის ხელმისაწვდომი.', 'BOOKING_ACCESS_INVALID');
  function credentials(rawId: string, authorization: string | undefined): { id: number; token: string } {
    const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : NaN;
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!Number.isSafeInteger(id) || id > 2147483647 || !tokenPattern.test(token)) return unavailable();
    return { id, token };
  }
  const requireFormat: RequestHandler = (req, _res, next) => { credentials(String(req.params.id), req.get('Authorization')); next(); };
  async function owned(rawId: string, authorization: string | undefined): Promise<DatabaseRow> {
    const { id, token } = credentials(rawId, authorization);
    const row = await database.prepare(`SELECT bookings.*,
      CASE WHEN bookings.deleted_at IS NOT NULL AND bookings.status='waiting' THEN
        (SELECT action FROM audit_log WHERE booking_id=bookings.id
          AND action IN ('website.reject','delete','public.cancel','restore') ORDER BY id DESC LIMIT 1)
      END AS last_disposition FROM bookings
      JOIN public_booking_access access ON access.booking_id=bookings.id
      WHERE bookings.id=? AND bookings.source='public' AND access.token_hash=?`).get(id, tokenHash(token));
    return row ?? unavailable();
  }

  app.get('/api/public/bookings/:id', requireFormat, rateLimit('public-booking-management-read', 6000, 15 * 60 * 1_000), async (req, res) => {
    const row = await owned(String(req.params.id), req.get('Authorization'));
    res.json(management(row, now()));
  });
  app.put('/api/public/bookings/:id/push', requireFormat, rateLimit('public-booking-push', 300, 15 * 60 * 1_000), async (req, res) => {
    await owned(String(req.params.id), req.get('Authorization'));
    const subscription = validateBrowserPushSubscription(req.body);
    if (!subscription) reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    if (!getPublicPushKey()) reject(503, 'შეტყობინებები დროებით მიუწვდომელია.', 'PUSH_UNAVAILABLE');
    await database.transaction(async () => {
      const row = await owned(String(req.params.id), req.get('Authorization'));
      if (row.status !== 'waiting' || row.deleted_at !== null) reject(409, 'განაცხადი უკვე დამუშავებულია.', 'BOOKING_DECIDED');
      if (!await storePassengerSubscription(database, row.id, subscription!, now())) reject(409, 'ამ ჯავშნისთვის მოწყობილობების ლიმიტი შევსებულია.', 'DEVICE_LIMIT');
    });
    res.json({ subscribed: true });
  });
  app.delete('/api/public/bookings/:id/push', requireFormat, rateLimit('public-booking-push', 300, 15 * 60 * 1_000), async (req, res) => {
    const row = await owned(String(req.params.id), req.get('Authorization'));
    const endpoint = req.body.endpoint;
    if (typeof endpoint !== 'string' || !endpoint.length || endpoint.length > 4096) reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    await database.prepare('DELETE FROM passenger_push_subscriptions WHERE booking_id=? AND endpoint_hash=?')
      .run(row.id, createHash('sha256').update(endpoint).digest('hex'));
    res.json({ subscribed: false });
  });
  app.put('/api/public/bookings/:id/native-push', requireFormat, rateLimit('public-booking-push', 300, 15 * 60 * 1_000), async (req, res) => {
    await owned(String(req.params.id), req.get('Authorization'));
    const token = validateExpoPushToken(req.body?.token);
    if (!token) reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    const rawPrevious = req.body?.previousToken;
    const previousToken = rawPrevious === undefined || rawPrevious === null || rawPrevious === ''
      ? null
      : validateExpoPushToken(rawPrevious);
    if (rawPrevious !== undefined && rawPrevious !== null && rawPrevious !== '' && !previousToken) {
      reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    }
    await database.transaction(async () => {
      const row = await owned(String(req.params.id), req.get('Authorization'));
      if (row.status !== 'waiting' || row.deleted_at !== null) reject(409, 'განაცხადი უკვე დამუშავებულია.', 'BOOKING_DECIDED');
      if (previousToken && previousToken !== token) {
        await database.prepare('DELETE FROM passenger_push_subscriptions WHERE booking_id=? AND endpoint_hash=?')
          .run(row.id, createHash('sha256').update(previousToken).digest('hex'));
      }
      const subscription = { endpoint: token!, keys: { p256dh: 'expo', auth: 'expo' } };
      if (!await storePassengerSubscription(database, row.id, subscription, now())) {
        reject(409, 'ამ ჯავშნისთვის მოწყობილობების ლიმიტი შევსებულია.', 'DEVICE_LIMIT');
      }
      await upsertPushDevice(database, token!, { previousToken, now: now() });
    });
    res.json({ subscribed: true });
  });
  app.delete('/api/public/bookings/:id/native-push', requireFormat, rateLimit('public-booking-push', 300, 15 * 60 * 1_000), async (req, res) => {
    const row = await owned(String(req.params.id), req.get('Authorization'));
    const token = validateExpoPushToken(req.body?.token);
    if (!token) reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    await database.prepare('DELETE FROM passenger_push_subscriptions WHERE booking_id=? AND endpoint_hash=?')
      .run(row.id, createHash('sha256').update(token!).digest('hex'));
    await removePushDevice(database, token!);
    res.json({ subscribed: false });
  });
  app.post('/api/public/bookings/:id/cancel', requireFormat, rateLimit('public-booking-cancel', 40, 15 * 60 * 1_000), async (req, res) => {
    // Reject unauthorized callers before competing for the global booking lock.
    // The lookup is repeated inside it: staff may confirm, move or cancel meanwhile.
    await owned(String(req.params.id), req.get('Authorization'));
    const result = await database.transaction(async () => {
      // This is the same transaction/advisory lock used by staff booking writes.
      // Re-read both current assignment and policy after acquiring it.
      const row = await owned(String(req.params.id), req.get('Authorization'));
      const at = now();
      const snapshot = management(row, at);
      if (snapshot.booking.status === 'cancelled') return snapshot;
      if (!snapshot.cancellation.allowed) reject(409,
        'რეისამდე ერთ საათზე ნაკლებია დარჩენილი. მგზავრობის საფასური გადასახდელია; დაუკავშირდით ოფისს.', 'DEPARTURE_TOO_CLOSE');
      const stamp = new Date(Math.max(at.getTime(), new Date(row.updated_at).getTime() + 1)).toISOString();
      await database.prepare('UPDATE bookings SET deleted_at=?,updated_at=? WHERE id=?').run(stamp, stamp, row.id);
      await clearPassengerDecision(database, row.id);
      await scheduleReminders(database, row.id, at);
      await audit('public.cancel', row.id, { source: 'public', previousStatus: row.status });
      return management({ ...row, deleted_at: stamp, updated_at: stamp }, at);
    });
    res.json(result);
  });
}
