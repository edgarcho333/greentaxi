import { createHash, randomUUID } from 'node:crypto';
import type { Database } from './database.js';
import { sendBookingPush, type BrowserPushSubscription } from './passenger-web-push.js';

export type PassengerDecision = 'confirmed' | 'rejected';
export const pushDueSql = 'EXISTS(SELECT 1 FROM passenger_push_subscriptions WHERE due_at<=? AND expires_at>?)';
const dayMs = 86_400_000;
const batchSize = 4;

/** Called inside the same locked transaction that checked the receipt and the waiting booking. */
export async function storePassengerSubscription(db: Database, bookingId: number, subscription: BrowserPushSubscription, now: Date) {
  const hash = createHash('sha256').update(subscription.endpoint).digest('hex');
  const expires = now.getTime() + 3 * dayMs; // Public requests are only sold for today and tomorrow.
  const existing = await db.prepare('SELECT id FROM passenger_push_subscriptions WHERE booking_id=? AND endpoint_hash=?').get(bookingId, hash);
  if (existing) {
    await db.prepare('UPDATE passenger_push_subscriptions SET p256dh=?,auth_secret=?,expires_at=? WHERE id=?')
      .run(subscription.keys.p256dh, subscription.keys.auth, expires, existing.id);
    return true;
  }
  const count = await db.prepare('SELECT COUNT(*) AS n FROM passenger_push_subscriptions WHERE booking_id=?').get(bookingId);
  if (Number(count?.n) >= batchSize) return false;
  await db.prepare(`INSERT INTO passenger_push_subscriptions(id,booking_id,endpoint_hash,endpoint,p256dh,auth_secret,expires_at)
    VALUES (?,?,?,?,?,?,?)`).run(randomUUID(), bookingId, hash, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth, expires);
  return true;
}

/** Record the latest decision in the booking transaction. A later restore invalidates it. */
export async function queuePassengerDecision(db: Database, bookingId: number, decision: PassengerDecision, now: Date) {
  await db.prepare(`UPDATE passenger_push_subscriptions SET decision=?,due_at=?,attempts=0,lease=NULL
    WHERE booking_id=? AND expires_at>?`).run(decision, now.getTime(), bookingId, now.getTime());
}

export async function clearPassengerDecision(db: Database, bookingId: number) {
  await db.prepare('UPDATE passenger_push_subscriptions SET decision=NULL,due_at=NULL,attempts=0,lease=NULL WHERE booking_id=? AND decision IS NOT NULL')
    .run(bookingId);
}

/** Claim in one SQL statement across instances, then contact providers outside the booking lock.
 * The per-attempt lease also fences late results when an operator restores a booking.
 */
export async function drainPassengerPush(db: Database, now: () => Date, deliver = sendBookingPush, bookingId?: number) {
  const stamp = now().getTime();
  const lease = randomUUID();
  const scoped = bookingId !== undefined ? ' AND booking_id=?' : '';
  const ids = bookingId === undefined ? [] : [bookingId];
  const jobs = await db.prepare(`UPDATE passenger_push_subscriptions SET lease=?, due_at=?, attempts=attempts+1
    WHERE id IN (SELECT id FROM passenger_push_subscriptions WHERE due_at<=? AND expires_at>?${scoped}
      ORDER BY due_at,id LIMIT ?) AND due_at<=? AND expires_at>?
    RETURNING id,booking_id,endpoint,p256dh,auth_secret,decision,attempts`)
    .all(lease, stamp + 60_000, stamp, stamp, ...ids, batchSize, stamp, stamp);
  await Promise.all(jobs.map(async job => {
    const subscription = { endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth_secret } };
    let details: { date?: string; time?: string; direction?: string } | undefined;
    if (job.p256dh === 'expo' && job.auth_secret === 'expo') {
      const bookingRow = await db.prepare('SELECT direction, status, assigned_date, assigned_time, requested_date, requested_time FROM bookings WHERE id=?').get(job.booking_id);
      if (bookingRow) {
        const confirmed = bookingRow.status === 'confirmed';
        details = {
          direction: String(bookingRow.direction),
          date: String(confirmed ? bookingRow.assigned_date ?? bookingRow.requested_date : bookingRow.requested_date),
          time: String(confirmed ? bookingRow.assigned_time ?? bookingRow.requested_time : bookingRow.requested_time),
        };
      }
    }
    const outcome = await deliver(subscription, { bookingId: job.booking_id, decision: job.decision }, details).catch(() => 'retry' as const);
    if (outcome === 'invalid' || outcome === 'gone') {
      await db.prepare('DELETE FROM passenger_push_subscriptions WHERE id=? AND lease=?').run(job.id, lease);
    } else {
      const delay = Math.min(3_600_000, 30_000 * 2 ** Math.min(job.attempts - 1, 7));
      const next = outcome === 'sent' ? null : now().getTime() + delay;
      await db.prepare('UPDATE passenger_push_subscriptions SET due_at=?,lease=NULL WHERE id=? AND lease=?').run(next, job.id, lease);
    }
  }));
  return jobs.length;
}
