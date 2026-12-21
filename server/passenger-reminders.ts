import { randomUUID } from 'node:crypto';
import type { Database } from './database.js';
import { sendReminderPush, type PassengerReminder } from './passenger-web-push.js';

/** Indexed existence check the pollers add to their scalar query. Takes (now, now). */
export const reminderDueSql = 'EXISTS(SELECT 1 FROM passenger_push_subscriptions WHERE remind_at<=? AND expires_at>?)';

const minute = 60_000;
// A claim left behind by an interrupted instance is released after this long.
const leaseMs = 2 * minute;

/** Each stage is sent once, only inside its window, so a late confirmation or a
 * missed poll never produces an "in 1 hour" message 20 minutes before departure. */
export const reminderStages = [
  { stage: 1, minutes: 60, from: 60, until: 45 },
  { stage: 2, minutes: 15, from: 15, until: 2 },
] as const;

const departureAt = (date: unknown, time: unknown) => Date.parse(`${String(date)}T${String(time)}:00+04:00`);

/** When the next reminder after `done` opens, or null when none is left. */
function nextReminder(departure: number, done: number, stamp: number) {
  const next = reminderStages.find(r => r.stage > done && stamp < departure - r.until * minute);
  return next ? Math.max(stamp, departure - next.from * minute) : null;
}

/** Called in the booking transaction after staff confirm, move, delete or restore
 * a public booking, and after a passenger cancels. Reads the booking as it now stands. */
export async function scheduleReminders(db: Database, bookingId: number, now: Date) {
  const row = await db.prepare(`SELECT status, deleted_at, COALESCE(assigned_date, requested_date) AS trip_date,
    COALESCE(assigned_time, requested_time) AS trip_time FROM bookings WHERE id=?`).get(bookingId);
  const departure = row ? departureAt(row.trip_date, row.trip_time) : NaN;
  const active = row?.status === 'confirmed' && row.deleted_at == null && Number.isFinite(departure);
  const due = active ? nextReminder(departure, 0, now.getTime()) : null;
  await db.prepare(`UPDATE passenger_push_subscriptions SET remind_at=?, reminder_stage=0, reminded_for=NULL, reminder_lease=NULL
    WHERE booking_id=? AND p256dh='expo' AND auth_secret='expo'`).run(due, bookingId);
}

/** Sends due departure reminders to native app devices. Runs only when the
 * pollers' existence check finds a due row, so an idle poll costs nothing extra.
 * A claim on each row keeps concurrent instances from sending twice. */
export async function sendPassengerReminders(
  db: Database,
  now: () => Date,
  deliver: (token: string, reminder: PassengerReminder) => Promise<string> = sendReminderPush,
) {
  const stamp = now().getTime();
  const rows = await db.prepare(`SELECT s.id, s.endpoint, s.reminder_stage, s.reminded_for, s.reminder_lease, b.id AS booking_id,
      b.direction, b.status, b.deleted_at, COALESCE(b.assigned_date, b.requested_date) AS trip_date,
      COALESCE(b.assigned_time, b.requested_time) AS trip_time
    FROM passenger_push_subscriptions s JOIN bookings b ON b.id=s.booking_id
    WHERE s.remind_at<=? AND s.expires_at>? AND (s.reminder_lease IS NULL OR s.reminder_lease<?)
    ORDER BY s.remind_at LIMIT 20`)
    // Leases start with a 13-digit millisecond stamp, so they compare as text.
    .all(stamp, stamp, String(stamp - leaseMs));
  let sent = 0;
  await Promise.all(rows.map(async row => {
    const departure = departureAt(row.trip_date, row.trip_time);
    const slot = `${row.trip_date} ${row.trip_time}`;
    const done = row.reminded_for === slot ? Number(row.reminder_stage) : 0;
    const active = row.status === 'confirmed' && row.deleted_at == null && Number.isFinite(departure) && departure > stamp;
    const due = active ? reminderStages.find(r => r.stage > done
      && stamp >= departure - r.from * minute && stamp < departure - r.until * minute) : undefined;
    const lease = `${stamp}:${randomUUID()}`;
    const stage = due?.stage ?? done;
    const following = active ? nextReminder(departure, stage, stamp + 1) : null;
    const claimed = await db.prepare(`UPDATE passenger_push_subscriptions
      SET reminder_stage=?, reminded_for=?, remind_at=?, reminder_lease=?
      WHERE id=? AND COALESCE(reminder_lease,'')=? AND remind_at<=? RETURNING id`)
      .all(stage, slot, following, due ? lease : null, row.id, row.reminder_lease == null ? '' : String(row.reminder_lease), stamp);
    if (!claimed.length || !due) return;
    const outcome = await deliver(String(row.endpoint), {
      bookingId: Number(row.booking_id), minutes: due.minutes, time: String(row.trip_time), direction: String(row.direction),
    }).catch(() => 'retry');
    if (outcome === 'invalid' || outcome === 'gone') {
      await db.prepare('DELETE FROM passenger_push_subscriptions WHERE id=? AND reminder_lease=?').run(row.id, lease);
    } else if (outcome === 'sent') {
      await db.prepare('UPDATE passenger_push_subscriptions SET reminder_lease=NULL WHERE id=? AND reminder_lease=?').run(row.id, lease);
      sent++;
    } else {
      // Give the stage back so a poll a minute later retries while its window is open.
      await db.prepare(`UPDATE passenger_push_subscriptions SET reminder_stage=?, reminded_for=?, remind_at=?, reminder_lease=NULL
        WHERE id=? AND reminder_lease=?`).run(done, done ? slot : null, stamp + minute, row.id, lease);
    }
  }));
  return sent;
}
