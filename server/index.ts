import express, { type NextFunction, type Request, type Response } from 'express';
import { createDatabase, type Database } from './database.js';
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Analytics, Booking, CallDevice, CallInquiry, Direction, PassengerProfile, Schedule, Slot, User, WholeCarDriver } from '../src/api.js';
import { normalizePhone, legacyPhoneKey } from '../shared/phone.js';
import { ANSWERED_LIVENESS_MS } from '../shared/call-liveness.js';
import { migratePassengerAddresses, migratePhoneStorage, migratePickupMemory, readPassengerProfile, readPassengerProfiles, savePassengerProfile } from './passenger-profiles.js';
import { comparePassengerTrips, listPassengers, passengerBookings, passengerSummary } from './passengers.js';
import { addDriverTripAssignment, readDriverSchedule, removeDriverTripAssignment } from './drivers.js';
import { DRIVER_DIRECTION } from '../shared/driver-rotation.js';
import { readDaySlotCapacities, readTripCapacity } from './trip-capacity.js';
import { readWholeCarOptions } from './whole-car-options.js';
import { mountDriverPortal } from './driver-portal.js';
import { DriverAccountError, setDriverPhone } from './driver-accounts.js';
import { archiveManagedDriver, createManagedDriver, updateManagedDriver } from './driver-management.js';
import { callBookingRelated, readActiveCallBookings, readPreferredBookingPhones } from './call-bookings.js';
import { assignTravelGroup } from './travel-groups.js';
import { PUBLIC_BOOKING_DIRECTION, publicBookingWindow, type PublicBookingWindow } from '../shared/public-booking.js';
import { issuePublicBookingAccess, mountPublicBookingManagement } from './public-booking-management.js';

import { clearPassengerDecision, drainPassengerPush, pushDueSql, queuePassengerDecision } from './passenger-push-queue.js';
import { readPushBroadcastSummary, removePushDevice, sendPushBroadcast, upsertPushDevice, type PushBroadcastDeliver } from './passenger-broadcast-push.js';
import {
  createSmsCampaign,
  fetchSenderGeBalance,
  normalizeGeorgianMobile9,
  pauseSmsCampaign,
  readSmsApiKey,
  readSmsBroadcastSummary,
  saveSmsApiKey,
  sendSenderGeSms,
  stepSmsCampaign,
  type SmsAudience,
  type SmsBalanceFetcher,
  type SmsDeliver,
} from './sms-broadcast.js';
import { reminderDueSql, scheduleReminders, sendPassengerReminders } from './passenger-reminders.js';
import { getPublicPushKey, validateExpoPushToken, type sendBookingPush } from './passenger-web-push.js';

const scrypt = promisify(scryptCallback);
const DIRECTIONS: Direction[] = ['gori-tbilisi', 'tbilisi-gori'];
const SESSION_LIFETIME = 7 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE = 'greentaxi_session';
type Row = Record<string, any>;
type ContextRequest = Request & { employee?: User };
type Options = { database?: Database; databaseUrl?: string; dbPath?: string; production?: boolean; setupToken?: string; now?: () => Date; deferPhoneMigration?: boolean; deliverPush?: typeof sendBookingPush; deliverReminder?: Parameters<typeof sendPassengerReminders>[2]; deliverBroadcast?: PushBroadcastDeliver; deliverSms?: SmsDeliver; fetchSmsBalance?: SmsBalanceFetcher };

class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
function reject(status: number, message: string, code?: string): never { throw new HttpError(status, message, code); }
function text(value: unknown, field: string, min = 1, max = 200): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) reject(400, `${field}: შეავსეთ ველი სწორად.`, 'VALIDATION');
  return value.trim();
}
function direction(value: unknown): Direction {
  if (!DIRECTIONS.includes(value as Direction)) reject(400, 'აირჩიეთ მიმართულება.', 'VALIDATION');
  return value as Direction;
}
function date(value: unknown, code = 'VALIDATION'): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) reject(400, 'მიუთითეთ სწორი თარიღი.', code);
  const parsed = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) reject(400, 'მიუთითეთ სწორი თარიღი.', code);
  return value;
}
function time(value: unknown): string {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) reject(400, 'მიუთითეთ სწორი დრო.', 'VALIDATION');
  return value;
}
function times(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 96) reject(400, 'მიუთითეთ დროების სია.', 'VALIDATION');
  return [...new Set(value.map(time))].sort();
}
function numberId(value: unknown): number {
  const id = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(id) || id < 1) reject(400, 'არასწორი იდენტიფიკატორი.', 'VALIDATION');
  return id;
}
function phone(value: unknown): string {
  const input = text(value, 'ტელეფონი', 9, 30);
  const normalized = normalizePhone(input);
  if (!normalized) reject(400, 'მიუთითეთ სწორი ტელეფონის ნომერი.', 'VALIDATION');
  return normalized;
}
// This parser is intentionally frozen to the original intake behavior, and is used only for old completed-call retries.
function originalPhoneForRetry(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const input = value.trim();
  if (input.length < 9 || input.length > 30 || !/^[+\d\s()-]+$/.test(input)) return undefined;
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('00') && digits.length >= 11) digits = digits.slice(2);
  if (digits.length < 9 || digits.length > 15) return undefined;
  return digits.length === 9 ? `+995${digits}` : `+${digits}`;
}
function seatCount(value: unknown, maximum = 4): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > maximum) reject(400, `ადგილების რაოდენობა უნდა იყოს 1-დან ${maximum}-მდე.`, 'VALIDATION');
  return value;
}
function bookingFlag(value: unknown, fallback: unknown = 0): boolean {
  if (value === undefined) return Boolean(fallback);
  if (typeof value !== 'boolean') reject(400, 'აირჩიეთ დამატებითი მომსახურება.', 'VALIDATION');
  return value;
}
function seatPreference(value: unknown, fallback: unknown = null): 'front' | 'back' | 'middle' | null {
  const selected = value === undefined ? fallback : value;
  if (selected !== null && (typeof selected !== 'string' || !['front', 'back', 'middle'].includes(selected))) reject(400, 'აირჩიეთ სასურველი ადგილი.', 'VALIDATION');
  return selected as 'front' | 'back' | 'middle' | null;
}
function login(value: unknown): string {
  const result = text(value, 'მომხმარებლის სახელი', 3, 64).toLowerCase();
  if (!/^[a-z0-9_.-]+$/.test(result)) reject(400, 'მომხმარებლის სახელში გამოიყენეთ ლათინური ასოები და ციფრები.', 'VALIDATION');
  return result;
}
function password(value: unknown): string {
  if (typeof value !== 'string' || value.length < 10 || value.length > 512) reject(400, 'პაროლი უნდა შეიცავდეს მინიმუმ 10 სიმბოლოს.', 'VALIDATION');
  return value;
}
async function passwordHash(value: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(value, salt, 64) as Buffer;
  return `${salt}:${key.toString('hex')}`;
}
async function passwordMatches(value: string, hash: string): Promise<boolean> {
  const [salt, keyHex] = hash.split(':');
  const key = await scrypt(value, salt, 64) as Buffer;
  const expected = Buffer.from(keyHex, 'hex');
  return expected.length === key.length && timingSafeEqual(expected, key);
}
function digest(value: string): string { return createHash('sha256').update(value).digest('hex'); }
function sameSecret(a: string, b: string): boolean {
  const first = Buffer.from(digest(a), 'hex');
  const second = Buffer.from(digest(b), 'hex');
  return timingSafeEqual(first, second);
}
function user(row: Row): User { return { id: row.id, login: row.login, name: row.name }; }
function stop(row: Row) { return { id: row.id, name: row.name, address: row.address, active: Boolean(row.active) }; }
function callDevice(row: Row, at = Date.now()): CallDevice {
  const heartbeat = row.heartbeat_received_at == null ? null : {
    receivedAt: row.heartbeat_received_at, appVersion: row.app_version, androidVersion: row.android_version,
    monitoring: Boolean(row.monitoring), pendingCount: Number(row.pending_count),
    oldestPendingAt: row.oldest_pending_at ?? null, lastError: row.last_error ?? null,
  };
  const age = heartbeat === null ? NaN : at - new Date(heartbeat.receivedAt).getTime();
  const connectionState = !row.active ? 'disabled' : heartbeat === null ? 'unknown'
    : heartbeat.monitoring && age >= 0 && age <= 150_000 ? 'online' : 'stale';
  return { id: row.id, name: row.name, active: Boolean(row.active), createdAt: row.created_at,
    lastSeenAt: row.last_seen_at, heartbeat, connectionState };
}
function callInquiry(row: Row, passengerProfile: PassengerProfile | null = null, bookingPhone: string | null = null): CallInquiry {
  return { id: row.id, phone: row.phone === null ? null : normalizePhone(row.phone) ?? row.phone, bookingPhone, occurredAt: row.occurred_at, durationSeconds: row.duration_seconds, phase: row.phase ?? 'completed', callStatus: row.call_status ?? row.phase ?? 'completed', passengerProfile, deviceName: row.device_name, createdAt: row.created_at, deletedAt: row.deleted_at, bookingId: row.booking_id };
}
function occurredAt(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) reject(400, 'მიუთითეთ ზარის სწორი დრო საათობრივი სარტყლით.', 'VALIDATION');
  date(value.slice(0, 10));
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) reject(400, 'მიუთითეთ ზარის სწორი დრო.', 'VALIDATION');
  return parsed.toISOString();
}
function booking(row: Row): Booking {
  return {
    id: row.id, name: row.name, phone: normalizePhone(row.phone) ?? row.phone, seats: row.seats, direction: row.direction,
    callerPhone: row.caller_phone === null || row.caller_phone === undefined ? null : normalizePhone(row.caller_phone) ?? row.caller_phone,
    bookingType: row.booking_type ?? 'passenger', assignedVehicleKey: row.assigned_vehicle_key ?? null, assignedVehicleName: row.assigned_vehicle_name ?? null,
    luggage: Boolean(row.luggage), dog: Boolean(row.dog), seatPreference: row.seat_preference ?? null,
    goriAddress: row.gori_address, pickupStopId: row.pickup_stop_id, pickupStopName: row.pickup_stop_name,
    didubeName: row.didube_name, didubeAddress: row.didube_address,
    requestedDate: row.requested_date, requestedTime: row.requested_time,
    assignedDate: row.assigned_date, assignedTime: row.assigned_time,
    status: row.status, source: row.source, deletedAt: row.deleted_at,
    ...(row.deleted_at && row.last_disposition === 'public.cancel' ? { cancelledByPassenger: true } : {}),
    createdAt: row.created_at, updatedAt: row.updated_at,
    travelGroupId: row.travel_group_id ?? null, travelGroupOrder: row.travel_group_order ?? null,
  };
}

export async function createApp(options: Options = {}) {
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const db = options.database ?? await createDatabase({ dbPath: options.dbPath ?? process.env.DB_PATH, databaseUrl: options.databaseUrl ?? process.env.DATABASE_URL, production });
  const now = options.now ?? (() => new Date());
  const setupToken = options.setupToken ?? process.env.ADMIN_SETUP_TOKEN;
  // This is awaited before ending the serverless response, after the booking commits.
  // If delivery or acknowledgement is interrupted, the durable lease expires for retry.
  const flushPassengerPush = async (bookingId?: number) => {
    try { await drainPassengerPush(db, now, options.deliverPush, bookingId); }
    catch { /* Delivery retries independently of the operator's successful decision. */ }
  };
  // The call phones and the admin poll every few seconds. Their existence check
  // also covers due departure reminders, so no frequent scheduler is needed.
  const remindPassengers = async () => {
    try { await sendPassengerReminders(db, now, options.deliverReminder); }
    catch { /* A later poll retries while the reminder window is open. */ }
  };
  const app = express();
  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  app.use('/api', async (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  // Several independent passengers can include long Georgian addresses in one
  // request. Keep the larger bounded body allowance on the staff group routes.
  app.post('/api/admin/calls/:id/convert-group', express.json({ limit: '256kb' }));
  app.post('/api/admin/bookings/group', express.json({ limit: '256kb' }));
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', async (req, _res, next) => {
    if (req.body === undefined) req.body = {};
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return next(new HttpError(400, 'მოთხოვნის მონაცემები არასწორია.', 'VALIDATION'));
    next();
  });
  app.use('/api', async (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
      try {
        const origin = new URL(req.headers.origin);
        if (origin.host !== req.get('host') || origin.protocol !== `${req.protocol}:`) return next(new HttpError(403, 'მოთხოვნის წყარო დაუშვებელია.', 'ORIGIN'));
      } catch { return next(new HttpError(403, 'მოთხოვნის წყარო დაუშვებელია.', 'ORIGIN')); }
    }
    next();
  });
  let lastLimitCleanup = 0;
  function rateLimit(scope: string, max: number, interval: number) {
    return async (req: Request, res: Response, next: NextFunction) => {
      const current = now().getTime();
      if (current - lastLimitCleanup >= 60_000) {
        lastLimitCleanup = current;
        await db.prepare('DELETE FROM rate_limits WHERE reset_at<=?').run(current);
      }
      const clientIp = (production ? req.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() : undefined) || req.ip;
      const key = `${scope}:${clientIp}`;
      const entry = (await db.prepare(`INSERT INTO rate_limits(scope_key,count,reset_at) VALUES (?,1,?)
        ON CONFLICT(scope_key) DO UPDATE SET
          count=CASE WHEN rate_limits.reset_at<=? THEN 1 ELSE rate_limits.count+1 END,
          reset_at=CASE WHEN rate_limits.reset_at<=? THEN excluded.reset_at ELSE rate_limits.reset_at END
        RETURNING count,reset_at`).get(key, current + interval, current, current))!;
      if (entry.count > max) {
        res.setHeader('Retry-After', String(Math.ceil((entry.reset_at - current) / 1000)));
        return next(new HttpError(429, 'ძალიან ბევრი მოთხოვნაა. სცადეთ მოგვიანებით.', 'RATE_LIMIT'));
      }
      next();
    };
  }
  async function session(req: Request): Promise<User | null> {
    const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE}=`));
    if (!cookie) return null;
    const token = cookie.slice(SESSION_COOKIE.length + 1);
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const result = (await db.prepare('SELECT users.id, users.login, users.name FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires_at>?').get(digest(token), now().getTime())) as Row | undefined;
    return result ? user(result) : null;
  }
  async function setSession(res: Response, id: number) {
    const token = randomBytes(32).toString('hex');
    const current = now().getTime();
    (await db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(current));
    (await db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)').run(digest(token), id, current + SESSION_LIFETIME));
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: production, maxAge: SESSION_LIFETIME, path: '/' });
  }
  async function audit(action: string, employee?: User, bookingId?: number, details: unknown = {}) {
    (await db.prepare('INSERT INTO audit_log(user_id,booking_id,action,details,created_at) VALUES (?,?,?,?,?)').run(employee?.id ?? null, bookingId ?? null, action, JSON.stringify(details), now().toISOString()));
  }
  async function transaction<T>(operation: () => Promise<T>): Promise<T> { return db.transaction(operation); }
  async function settings() {
    const rows = (await db.prepare('SELECT key,value FROM settings').all()) as Row[];
    return { didubeName: rows.find(row => row.key === 'didubeName')!.value as string, didubeAddress: rows.find(row => row.key === 'didubeAddress')!.value as string };
  }
  async function configuredTimes(d: Direction, day: string) {
    const baseTimes = JSON.parse(((await db.prepare('SELECT times FROM base_schedule WHERE direction=?').get(d)) as Row).times) as string[];
    const override = (await db.prepare('SELECT times FROM date_schedule WHERE direction=? AND date=?').get(d, day)) as Row | undefined;
    const overrideTimes = override ? JSON.parse(override.times) as string[] : null;
    return { baseTimes, overrideTimes, effective: overrideTimes ?? baseTimes };
  }
  async function schedule(d: Direction, day: string): Promise<Schedule> {
    const { baseTimes, overrideTimes, effective } = (await configuredTimes(d, day));
    const counts = (await db.prepare("SELECT assigned_time AS time, COUNT(*) AS orders, SUM(seats) AS seats FROM bookings WHERE direction=? AND assigned_date=? AND status='confirmed' AND deleted_at IS NULL GROUP BY assigned_time").all(d, day)) as Row[];
    const allTimes = [...new Set([...effective, ...counts.map(row => row.time as string)])].sort();
    const slots: Slot[] = allTimes.map(slotTime => {
      const count = counts.find(row => row.time === slotTime);
      return { time: slotTime, active: effective.includes(slotTime), bookingCount: count?.orders ?? 0, seatCount: count?.seats ?? 0 };
    });
    return { direction: d, date: day, baseTimes, overrideTimes, slots };
  }
  function future(day: string, slotTime: string): boolean {
    return new Date(`${day}T${slotTime}:00+04:00`).getTime() > now().getTime();
  }
  const tbilisiCalendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' });
  function todayInTbilisi(): string {
    const parts = tbilisiCalendar.formatToParts(now());
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
  }
  function staffDateWindow(day: string, calendarException = false) {
    const today = todayInTbilisi();
    const lastDay = new Date(`${today}T12:00:00Z`);
    lastDay.setUTCDate(lastDay.getUTCDate() + 1);
    if (day < today || (!calendarException && day > lastDay.toISOString().slice(0, 10))) reject(400,
      calendarException ? 'აირჩიეთ დღევანდელი ან მომავალი თარიღი.' : 'აირჩიეთ დღეს ან ხვალ.', 'DATE_OUT_OF_RANGE');
  }
  function publicTripWindow(d: Direction, day: string, slotTime?: string, window = publicBookingWindow(now())): PublicBookingWindow {
    if (d !== PUBLIC_BOOKING_DIRECTION) reject(400, 'საიტზე ხელმისაწვდომია მხოლოდ გორი → თბილისი.', 'PUBLIC_DIRECTION_UNAVAILABLE');
    if (day !== window.today && day !== window.tomorrow) reject(400, 'აირჩიეთ დღეს ან ხვალ.', 'PUBLIC_DATE_UNAVAILABLE');
    if (day === window.tomorrow && slotTime !== undefined && slotTime > window.tomorrowMaxTime) reject(400,
      'ხვალისთვის ჯავშანი მიიღება 13:00-ის ჩათვლით. მოგვიანო საათები გაიხსნება ხვალ, 00:00-ზე.', 'PUBLIC_TIME_UNAVAILABLE');
    return window;
  }
  async function activeSlot(d: Direction, day: string, slotTime: string, futureRequired = false) {
    if (!(await configuredTimes(d, day)).effective.includes(slotTime)) reject(409, 'არჩეული დრო გამორთულია. აირჩიეთ მოქმედი დრო.', 'SLOT_INACTIVE');
    if (futureRequired && !future(day, slotTime)) reject(400, 'აირჩიეთ მომავალი თარიღი და დრო.', 'SLOT_PAST');
  }
  async function getBooking(id: number) {
    const result = (await db.prepare('SELECT * FROM bookings WHERE id=?').get(id)) as Row | undefined;
    if (!result) reject(404, 'ჯავშანი ვერ მოიძებნა.', 'NOT_FOUND');
    return result;
  }
  async function activeBooking(id: number) {
    const result = (await getBooking(id));
    if (result.deleted_at) reject(409, 'ჯავშანი წაშლილია. ჯერ აღადგინეთ.', 'DELETED');
    return result;
  }
  async function availableWholeCar(d: Direction, day: unknown, slotTime: unknown, key: string, exceptId?: number, requireActive = true) {
    if (d !== 'gori-tbilisi') reject(400, 'ამ მიმართულებაზე დანიშნული მანქანების სია არ არის.', 'VEHICLE_UNAVAILABLE');
    const selectedDay = date(day); const selectedTime = time(slotTime);
    const capacity = await readTripCapacity(db, selectedDay, selectedTime, (await configuredTimes(d, selectedDay)).effective);
    const car = capacity.drivers.find(driver => driver.key === key && (!requireActive || driver.active));
    if (!car) reject(409, 'მანქანა ამ რეისზე აღარ არის დანიშნული.', 'VEHICLE_UNAVAILABLE');
    if (car.reservedBookingId && car.reservedBookingId !== exceptId) reject(409, 'მანქანა უკვე მთლიანად დაჯავშნილია.', 'VEHICLE_RESERVED');
    return car;
  }
  async function validateWholeCar(row: Row, day: string, slotTime: string) {
    if (row.booking_type === 'whole_car') await availableWholeCar(row.direction, day, slotTime, row.assigned_vehicle_key, row.id, false);
  }
  async function selectWholeCar(d: Direction, day: unknown, slotTime: unknown, key: string, exceptId: number | undefined, expectedRevision: unknown, requireAssignment: boolean, requireActive = true) {
    if (d !== DRIVER_DIRECTION) reject(400, 'ამ მიმართულებაზე მძღოლების სია არ არის.', 'VEHICLE_UNAVAILABLE');
    const selectedDay = date(day); const selectedTime = time(slotTime);
    const effective = (await configuredTimes(d, selectedDay)).effective;
    const options = await readWholeCarOptions(db, selectedDay, selectedTime, effective);
    const car = options.drivers.find(driver => driver.key === key);
    if (!car) reject(409, 'მძღოლი ან მანქანა აღარ არის ხელმისაწვდომი. განაახლეთ სია.', 'VEHICLE_UNAVAILABLE');
    if (car.reservedBookingId && car.reservedBookingId !== exceptId) reject(409, 'მანქანა უკვე მთლიანად დაჯავშნილია.', 'VEHICLE_RESERVED');
    if (expectedRevision !== undefined) {
      const revision = text(expectedRevision, 'მანქანის ვერსია', 64, 64);
      if (!/^[a-f0-9]{64}$/.test(revision)) reject(400, 'მანქანის ვერსია არასწორია.', 'VALIDATION');
      if (revision !== car.revision) reject(409, 'მძღოლის მონაცემები შეიცვალა. განაახლეთ არჩევანი და სცადეთ ხელახლა.', 'TRIP_CHANGED');
    }
    const changesAssignment = car.kind === 'roster' && (car.declined || !(car.assignedTimes ?? []).includes(selectedTime));
    if ((requireActive || changesAssignment) && !effective.includes(selectedTime)) reject(409, 'არჩეული დრო გამორთულია. აირჩიეთ მოქმედი დრო.', 'SLOT_INACTIVE');
    if (requireAssignment && changesAssignment && expectedRevision === undefined) reject(409, 'მძღოლის მისაბმელად განაახლეთ მანქანის არჩევანი.', 'TRIP_CHANGED');
    return { car, date: selectedDay, time: selectedTime, changesAssignment };
  }
  async function assignWholeCar(choice: { car: WholeCarDriver; date: string; time: string; changesAssignment: boolean }, employee?: User) {
    if (!choice.changesAssignment) return;
    await addDriverTripAssignment(db, choice.car.driverId!, choice.date, choice.time, now().toISOString(), true);
    await audit('trip.driver.add', employee, undefined, { direction: DRIVER_DIRECTION, date: choice.date, time: choice.time, addedKey: choice.car.key, existingTimes: choice.car.assignedTimes ?? [], activated: choice.car.declined, source: 'whole-car-booking' });
  }
  async function reassignWholeCar(row: Row, day: string, slotTime: string, suppliedKey: unknown, expectedRevision: unknown, employee?: User) {
    if (row.booking_type !== 'whole_car') return;
    const selectedKey = suppliedKey === undefined ? row.assigned_vehicle_key : suppliedKey;
    if (selectedKey === undefined || selectedKey === null || selectedKey === '') reject(400,
      'დადასტურებამდე აირჩიეთ მძღოლი განაცხადის რედაქტირებაში.', 'VEHICLE_REQUIRED');
    const key = text(selectedKey, 'დანიშნული მანქანა', 1, 100);
    const choice = await selectWholeCar(row.direction, day, slotTime, key, row.id, expectedRevision, true);
    await assignWholeCar(choice, employee);
    await db.prepare('UPDATE bookings SET assigned_vehicle_key=?,assigned_vehicle_name=?,seats=? WHERE id=?').run(key, choice.car.name, choice.car.capacity, row.id);
  }
  async function protectWholeCars(day: string) {
    const rows = await db.prepare("SELECT * FROM bookings WHERE booking_type='whole_car' AND status='confirmed' AND deleted_at IS NULL AND assigned_date=?").all(day);
    for (const row of rows) {
      // Retired identities stay attached to historical bookings. A global base
      // schedule edit must not demand that a historical car become active again.
      if (day < todayInTbilisi() && /^roster:[1-9]\d*$/.test(row.assigned_vehicle_key ?? '') &&
        await db.prepare('SELECT id FROM drivers WHERE id=? AND deleted_at IS NOT NULL').get(Number(row.assigned_vehicle_key.slice(7)))) continue;
      await validateWholeCar(row, day, row.assigned_time);
    }
  }
  async function inputBooking(body: Row, existing?: Row, employee = false) {
    const d = existing ? existing.direction as Direction : direction(body.direction);
    const name = text(body.name === undefined ? existing?.name ?? '' : body.name, 'სახელი', 0, 100);
    const number = phone(body.phone ?? existing?.phone);
    const bookingType = employee ? body.bookingType ?? existing?.booking_type ?? 'passenger' : body.bookingType ?? 'passenger';
    if (!['passenger', 'parcel', 'whole_car'].includes(bookingType)) reject(400, 'აირჩიეთ ჯავშნის ტიპი.', 'VALIDATION');
    let seats = bookingType === 'parcel' || bookingType === 'whole_car' ? 0 : seatCount(body.seats ?? existing?.seats, 8);
    let assignedVehicleKey: string | null = null;
    let assignedVehicleName: string | null = null;
    let wholeCarChoice: Awaited<ReturnType<typeof selectWholeCar>> | undefined;
    if (!employee && (body.assignedVehicleKey != null || body.assignedVehicleName != null || body.expectedVehicleRevision != null)) reject(400,
      'კონკრეტულ მანქანას ოპერატორი შეარჩევს.', 'PUBLIC_VEHICLE_SELECTION_UNAVAILABLE');
    if (bookingType === 'whole_car') {
      if (d !== DRIVER_DIRECTION) reject(400, 'ამ მიმართულებაზე მძღოლების სია არ არის.', 'VEHICLE_UNAVAILABLE');
      const selectedKey = body.assignedVehicleKey === undefined ? existing?.assigned_vehicle_key : body.assignedVehicleKey;
      const unassigned = selectedKey === undefined || selectedKey === null || selectedKey === '';
      const mayWaitUnassigned = !employee || (existing?.source === 'public' && existing.status === 'waiting');
      if (!unassigned || !mayWaitUnassigned) {
        assignedVehicleKey = text(selectedKey, 'დანიშნული მანქანა', 1, 100);
        const day = existing?.assigned_date ?? existing?.requested_date ?? body.requestedDate;
        const slotTime = existing?.assigned_time ?? existing?.requested_time ?? body.requestedTime;
        const retainsCar = existing?.booking_type === 'whole_car' && existing.assigned_vehicle_key === assignedVehicleKey;
        wholeCarChoice = await selectWholeCar(d, day, slotTime, assignedVehicleKey, existing?.id, body.expectedVehicleRevision, existing?.status !== 'waiting', !retainsCar);
        seats = wholeCarChoice.car.capacity; assignedVehicleName = wholeCarChoice.car.name;
      }
    }
    // Public service requests are accepted, but cannot create phone associations
    // or expose/choose the operator's concrete driver identities.
    const luggage = bookingFlag(body.luggage, employee ? existing?.luggage : 0);
    const dog = bookingFlag(body.dog, employee ? existing?.dog : 0);
    const preferredSeat = employee && bookingType === 'passenger' ? seatPreference(body.seatPreference, existing?.seat_preference) : null;
    const caller = employee ? body.callerPhone === undefined ? existing?.caller_phone ?? null
      : body.callerPhone === null || body.callerPhone === '' ? null : phone(body.callerPhone) : null;
    const address = text(body.goriAddress ?? existing?.gori_address, 'გორის მისამართი', 3, 500);
    let stopId: number | null = null;
    let stopName: string | null = null;
    if (d === 'tbilisi-gori') {
      stopId = numberId(body.pickupStopId ?? existing?.pickup_stop_id);
      const selected = (await db.prepare('SELECT * FROM stops WHERE id=?').get(stopId)) as Row | undefined;
      if (!selected || (!selected.active && stopId !== existing?.pickup_stop_id)) reject(400, 'აირჩიეთ მოქმედი გაჩერება თბილისში.', 'STOP_INACTIVE');
      stopName = existing && stopId === existing.pickup_stop_id ? existing.pickup_stop_name : selected.name;
    }
    return { direction: d, name, phone: number, seats, goriAddress: address, pickupStopId: stopId, pickupStopName: stopName,
      callerPhone: caller, luggage, dog, seatPreference: preferredSeat, bookingType, assignedVehicleKey, assignedVehicleName, wholeCarChoice };
  }
  async function saveProfile(row: Row) {
    await savePassengerProfile(db, row);
  }
  async function profile(number: string): Promise<PassengerProfile | null> {
    return readPassengerProfile(db, number, now());
  }
  async function createBooking(body: Row, employee?: User, source: 'public' | 'employee' | 'android' = employee ? 'employee' : 'public', prepared?: Awaited<ReturnType<typeof inputBooking>>) {
    const day = date(body.requestedDate, employee ? 'DATE_INVALID' : 'VALIDATION');
    const slotTime = time(body.requestedTime);
    if (!employee) publicTripWindow(direction(body.direction), day, slotTime);
    const input = prepared ?? (await inputBooking(body, undefined, Boolean(employee)));
    if (employee) staffDateWindow(day, source === 'android');
    (await activeSlot(input.direction, day, slotTime, true));
    if (input.wholeCarChoice) {
      // Group choices are validated against one initial snapshot. Siblings may
      // activate the same driver, but cannot reserve that exact departure twice.
      if (prepared) {
        const options = await readWholeCarOptions(db, day, slotTime, (await configuredTimes(input.direction, day)).effective);
        const current = options.drivers.find(car => car.key === input.assignedVehicleKey);
        if (!current) reject(409, 'მძღოლი ან მანქანა აღარ არის ხელმისაწვდომი. განაახლეთ სია.', 'VEHICLE_UNAVAILABLE');
        if (current.reservedBookingId) reject(409, 'მანქანა უკვე მთლიანად დაჯავშნილია.', 'VEHICLE_RESERVED');
      }
      await assignWholeCar(input.wholeCarChoice, employee);
    }
    const stamp = now().toISOString();
    const config = (await settings());
    const result = (await db.prepare(`INSERT INTO bookings(name,phone,seats,direction,gori_address,pickup_stop_id,pickup_stop_name,didube_name,didube_address,requested_date,requested_time,assigned_date,assigned_time,status,source,created_at,updated_at,caller_phone,luggage,dog,seat_preference,booking_type,assigned_vehicle_key,assigned_vehicle_name)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(input.name, input.phone, input.seats, input.direction, input.goriAddress, input.pickupStopId, input.pickupStopName, config.didubeName, config.didubeAddress, day, slotTime, employee ? day : null, employee ? slotTime : null, employee ? 'confirmed' : 'waiting', source, stamp, stamp,
      input.callerPhone, Number(input.luggage), Number(input.dog), input.seatPreference, input.bookingType, input.assignedVehicleKey, input.assignedVehicleName));
    const id = Number(result.lastInsertRowid);
    (await audit('create', employee, id, { source }));
    const created = await getBooking(id);
    if (input.wholeCarChoice) await protectWholeCars(day);
    if (employee) await saveProfile(created);
    return booking(created);
  }
  function groupBookingInputs(body: unknown): Row[] {
    if (!body || typeof body !== 'object' || Array.isArray(body)) reject(400, 'მოთხოვნის მონაცემები არასწორია.', 'VALIDATION');
    const inputs: unknown = (body as Row).bookings;
    if (!Array.isArray(inputs) || !inputs.length || inputs.some(input => !input || typeof input !== 'object' || Array.isArray(input))) {
      reject(400, 'დაამატეთ მგზავრების ჯავშნები.', 'VALIDATION');
    }
    return inputs;
  }
  async function idempotent(req: ContextRequest, res: Response, scope: string, operation: () => Promise<unknown>, status = 201, afterCommit?: () => Promise<void>) {
    const key = req.get('Idempotency-Key');
    if (!key) { const response = await transaction(operation); await afterCommit?.(); res.status(status).json(response); return; }
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) reject(400, 'მოთხოვნის იდენტიფიკატორი არასწორია.', 'VALIDATION');
    const requestHash = digest(JSON.stringify(req.body));
    const output = await transaction(async () => {
      const existing = (await db.prepare('SELECT * FROM idempotency WHERE scope=? AND key=?').get(scope, key)) as Row | undefined;
      if (existing) {
        if (existing.request_hash !== requestHash) reject(409, 'ეს მოთხოვნის იდენტიფიკატორი უკვე გამოყენებულია.', 'IDEMPOTENCY_CONFLICT');
        return { status: existing.status as number, response: JSON.parse(existing.response) as unknown };
      }
      const response = await operation();
      (await db.prepare('INSERT INTO idempotency(scope,key,request_hash,status,response,created_at) VALUES (?,?,?,?,?,?)').run(scope, key, requestHash, status, JSON.stringify(response), now().getTime()));
      return { status, response };
    });
    await afterCommit?.();
    const response = output.response;
    // Preserve the original raw-body idempotency hash while presenting legacy booking snapshots consistently.
    res.status(output.status).json(response && typeof response === 'object' && 'phone' in response && typeof response.phone === 'string'
      ? { ...response, phone: normalizePhone(response.phone) ?? response.phone } : response);
  }

  mountDriverPortal(app, { database: db, production, now, reject, rateLimit, configuredTimes, protectWholeCars,
    auditAttendance: (driverId, date, working) => audit('driver.attendance', undefined, undefined, { driverId, date, working, actorType: 'driver' }),
  });
  app.get('/api/auth/session', async (req, res) => {
    const count = ((await db.prepare('SELECT COUNT(*) AS count FROM users').get()) as Row).count;
    res.json({ user: (await session(req)), needsSetup: count === 0, requiresSetupToken: production });
  });
  app.post('/api/auth/setup', rateLimit('setup', 10, 15 * 60 * 1000), async (req, res, next) => {
    try {
      if (((await db.prepare('SELECT COUNT(*) AS count FROM users').get()) as Row).count) reject(409, 'საწყისი ანგარიში უკვე შექმნილია.', 'SETUP_COMPLETE');
      if (production && (!setupToken || typeof req.body.setupToken !== 'string' || !sameSecret(req.body.setupToken, setupToken))) reject(403, 'საწყისი ანგარიშის შექმნის კოდი არასწორია.', 'SETUP_TOKEN');
      const username = login(req.body.login);
      const name = text(req.body.name, 'სახელი', 2, 100);
      const hash = await passwordHash(password(req.body.password));
      const employee = await transaction(async () => {
        if (((await db.prepare('SELECT COUNT(*) AS count FROM users').get()) as Row).count) reject(409, 'საწყისი ანგარიში უკვე შექმნილია.', 'SETUP_COMPLETE');
        const created = (await db.prepare('INSERT INTO users(login,name,password_hash,created_at) VALUES (?,?,?,?)').run(username, name, hash, now().toISOString()));
        const result = user((await db.prepare('SELECT * FROM users WHERE id=?').get(Number(created.lastInsertRowid))) as Row);
        (await audit('staff.create', result, undefined, { userId: result.id }));
        return result;
      });
      (await setSession(res, employee.id));
      res.status(201).json({ user: employee });
    } catch (error) { next(error); }
  });
  app.post('/api/auth/login', rateLimit('login', 10, 15 * 60 * 1000), async (req, res, next) => {
    try {
      const username = login(req.body.login);
      if (typeof req.body.password !== 'string' || req.body.password.length < 1 || req.body.password.length > 512) reject(400, 'მიუთითეთ პაროლი.', 'VALIDATION');
      const pass = req.body.password;
      const row = (await db.prepare('SELECT * FROM users WHERE login=?').get(username)) as Row | undefined;
      // Perform the same password derivation for missing accounts to avoid a cheap account-enumeration timing signal.
      const valid = await passwordMatches(pass, row?.password_hash ?? `${'0'.repeat(32)}:${'0'.repeat(128)}`);
      if (!row || !valid) reject(401, 'მომხმარებლის სახელი ან პაროლი არასწორია.', 'INVALID_LOGIN');
      (await setSession(res, row.id));
      res.json({ user: user(row) });
    } catch (error) { next(error); }
  });
  app.post('/api/auth/logout', async (req, res) => {
    const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${SESSION_COOKIE}=`));
    if (cookie) (await db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(cookie.slice(SESSION_COOKIE.length + 1))));
    res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure: production, path: '/' });
    res.json({ ok: true });
  });
  app.get('/api/public/config', async (_req, res) => {
    res.json({ stops: ((await db.prepare('SELECT * FROM stops WHERE active=1 ORDER BY id').all()) as Row[]).map(stop), ...(await settings()), bookingWindow: publicBookingWindow(now()) });
  });
  app.get('/api/public/slots', async (req, res) => {
    const d = direction(req.query.direction);
    const day = date(req.query.date);
    const window = publicTripWindow(d, day);
    const scheduled = await schedule(d, day);
    const activeTimes = scheduled.slots.filter(slot => slot.active).map(slot => slot.time);
    const baseSlots = scheduled.slots.filter(slot => slot.active && future(day, slot.time)
      && (day !== window.tomorrow || slot.time <= window.tomorrowMaxTime));
    const capacities = d === DRIVER_DIRECTION && baseSlots.length > 0
      ? await readDaySlotCapacities(db, day, activeTimes)
      : new Map<string, { totalSeats: number; freeSeats: number; freeWholeCars: number }>();
    const slots = baseSlots
      .map(slot => {
        const cap = capacities.get(slot.time);
        return cap && cap.totalSeats > 0
          ? { ...slot, totalSeats: cap.totalSeats, freeSeats: cap.freeSeats, freeWholeCars: cap.freeWholeCars }
          : slot;
      })
      .filter(slot => !(slot.totalSeats !== undefined && slot.totalSeats > 0 && slot.freeSeats !== undefined && slot.freeSeats <= 0));
    res.json({ slots, bookingWindow: window });
  });
  app.post('/api/bookings', rateLimit('public-booking', 40, 15 * 60 * 1000), async (req, res) => {
    await idempotent(req, res, 'public-booking', async () => {
      const created = await createBooking(req.body);
      const managementUrl = await issuePublicBookingAccess(db, created.id, now());
      return { id: created.id, managementUrl };
    });
  });
  app.get('/api/public/push/config', (_req, res) => {
    res.json({ publicKey: getPublicPushKey() });
  });
  app.put('/api/public/push-devices', rateLimit('public-push-device', 300, 15 * 60 * 1_000), async (req, res) => {
    const token = validateExpoPushToken(req.body?.token);
    if (!token) reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    const rawPrevious = req.body?.previousToken;
    const previousToken = rawPrevious === undefined || rawPrevious === null || rawPrevious === ''
      ? null
      : validateExpoPushToken(rawPrevious);
    if (rawPrevious !== undefined && rawPrevious !== null && rawPrevious !== '' && !previousToken) {
      reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    }
    await upsertPushDevice(db, token, {
      previousToken,
      platform: req.body?.platform,
      locale: req.body?.locale,
      now: now(),
    });
    res.json({ registered: true });
  });
  app.delete('/api/public/push-devices', rateLimit('public-push-device', 300, 15 * 60 * 1_000), async (req, res) => {
    const token = validateExpoPushToken(req.body?.token);
    if (!token) reject(400, 'შეტყობინებების პარამეტრები არასწორია.', 'VALIDATION');
    await removePushDevice(db, token);
    res.json({ registered: false });
  });
  app.get('/api/internal/passenger-push/drain', async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || !timingSafeEqual(Buffer.from(digest(req.get('Authorization') ?? '')), Buffer.from(digest('Bearer ' + secret)))) reject(401, 'წვდომა აკრძალულია.', 'UNAUTHORIZED');
    // Expired subscriptions contain provider capabilities and should be removed.
    await db.prepare('DELETE FROM passenger_push_subscriptions WHERE expires_at<=?').run(now().getTime());
    const processed = await drainPassengerPush(db, now, options.deliverPush);
    await remindPassengers();
    res.json({ processed });
  });
  mountPublicBookingManagement(app, { database: db, now, reject, rateLimit,
    audit: (action, bookingId, details) => audit(action, undefined, bookingId, details),
  });

  function deviceTokenHash(req: Request): string {
    const authorization = req.get('Authorization');
    if (!authorization || !/^Bearer gtdevice_[a-f0-9]{64}$/.test(authorization)) reject(401, 'მოწყობილობის ავტორიზაცია აუცილებელია.', 'DEVICE_UNAUTHORIZED');
    return digest(authorization.slice('Bearer '.length));
  }
  async function authenticatedDevice(req: Request): Promise<Row> {
    const device = await db.prepare('SELECT id,name FROM call_devices WHERE token_hash=? AND active=1').get(deviceTokenHash(req));
    if (!device) reject(401, 'მოწყობილობის წვდომა გაუქმებულია ან კოდი არასწორია.', 'DEVICE_UNAUTHORIZED');
    return device;
  }
  const pendingWebsite = "source='public' AND status='waiting' AND deleted_at IS NULL";
  function afterBookingId(value: unknown): number | null {
    if (value === undefined) return null;
    if (typeof value !== 'string' || !/^(0|[1-9]\d{0,9})$/.test(value) || Number(value) > 2147483647) {
      reject(400, 'არასწორი ჯავშნის ნომერი.', 'VALIDATION');
    }
    return Number(value);
  }
  app.get('/api/integrations/android/website-bookings/alerts', async (req, res) => {
    const tokenHash = deviceTokenHash(req);
    const after = afterBookingId(req.query.afterId);
    // Establish a silent baseline on first use. The cursor includes handled and
    // deleted orders, so restoring an older order never generates another alert.
    // Both maxima share one snapshot. An idle poll touches only indexed keys.
    const pending = after === null ? 'NULL' : `(SELECT MAX(id) FROM bookings WHERE id>? AND ${pendingWebsite})`;
    const stamp = now().getTime();
    const args = [...(after === null ? [] : [after]), stamp, stamp, stamp, stamp, tokenHash];
    const row = await db.prepare(`SELECT (SELECT MAX(id) FROM bookings) AS cursor, ${pending} AS latest, ${pushDueSql} AS push_due, ${reminderDueSql} AS remind_due
      FROM call_devices WHERE token_hash=? AND active=1`).get(...args);
    if (!row) reject(401, 'მოწყობილობის წვდომა გაუქმებულია ან კოდი არასწორია.', 'DEVICE_UNAUTHORIZED');
    if (row.push_due) await flushPassengerPush();
    if (row.remind_due) await remindPassengers();
    res.json({ cursor: Number(row.cursor ?? 0), latestPendingId: row.latest == null ? null : Number(row.latest) });
  });
  app.get('/api/integrations/android/website-bookings', async (req, res) => {
    await authenticatedDevice(req);
    const after = afterBookingId(req.query.afterId) ?? 0;
    const pageSize = 20;
    const rows = await db.prepare(`SELECT id, requested_date, requested_time, direction, booking_type, seats, luggage, dog
      FROM bookings WHERE id>? AND ${pendingWebsite} ORDER BY id LIMIT ?`).all(after, pageSize + 1);
    const bookings = rows.slice(0, pageSize).map(row => ({
      id: Number(row.id), requestedDate: row.requested_date, requestedTime: row.requested_time,
      direction: row.direction, bookingType: row.booking_type, seats: Number(row.seats),
      luggage: Boolean(row.luggage), dog: Boolean(row.dog),
    }));
    res.json({ bookings, nextAfterId: rows.length > pageSize ? bookings[pageSize - 1].id : null });
  });
  app.get('/api/integrations/android/connection', rateLimit('android-connection', 60, 60 * 1000), async (req, res) => {
    const device = await authenticatedDevice(req);
    res.json({ connected: true, device: { id: device.id, name: device.name } });
  });
  app.post('/api/integrations/android/heartbeat', rateLimit('android-heartbeat', 60, 60 * 1000), async (req, res) => {
    const device = await authenticatedDevice(req);
    const version = (value: unknown) => {
      if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._ +()-]{0,31}$/.test(value)) reject(400,
        'მიუთითეთ აპისა და Android-ის სწორი ვერსია.', 'VALIDATION');
      return value;
    };
    const appVersion = version(req.body.appVersion);
    const androidVersion = version(req.body.androidVersion);
    if (typeof req.body.monitoring !== 'boolean' || !Number.isSafeInteger(req.body.pendingCount)
      || req.body.pendingCount < 0 || req.body.pendingCount > 100_000) reject(400,
      'მოწყობილობის სტატუსი არასწორია.', 'VALIDATION');
    const oldestPendingAt = req.body.oldestPendingAt === null ? null : occurredAt(req.body.oldestPendingAt);
    const lastError = req.body.lastError;
    // Only technical codes are stored. Arbitrary messages can contain phone
    // numbers, URLs or authentication material and are never accepted here.
    if (lastError !== null && (typeof lastError !== 'string' || !/^(network|http_[1-5][0-9]{2}|permission|storage|unknown)$/.test(lastError))) reject(400,
      'მოწყობილობის შეცდომის კოდი არასწორია.', 'VALIDATION');
    const receivedAt = now().toISOString();
    const result = await db.prepare(`INSERT INTO call_device_heartbeats(device_id,received_at,app_version,android_version,monitoring,pending_count,oldest_pending_at,last_error)
      SELECT id,?,?,?,?,?,?,? FROM call_devices WHERE id=? AND active=1
      ON CONFLICT(device_id) DO UPDATE SET received_at=excluded.received_at,app_version=excluded.app_version,
        android_version=excluded.android_version,monitoring=excluded.monitoring,pending_count=excluded.pending_count,
        oldest_pending_at=excluded.oldest_pending_at,last_error=excluded.last_error`)
      .run(receivedAt, appVersion, androidVersion, Number(req.body.monitoring), req.body.pendingCount, oldestPendingAt, lastError, device.id);
    if (result.changes !== 1) reject(401, 'მოწყობილობის წვდომა გაუქმებულია ან კოდი არასწორია.', 'DEVICE_UNAUTHORIZED');
    // A heartbeat proves connectivity, not a new call. Preserve last_seen_at,
    // call identities, the operator queue and the business audit history.
    res.json({ receivedAt });
  });
  app.post('/api/integrations/android/calls', rateLimit('android-calls', 120, 60 * 1000), async (req, res) => {
    const device = await authenticatedDevice(req);
    const kind = req.body.kind;
    if (!['incoming', 'missed', 'rejected', 'outgoing'].includes(kind)) reject(400, 'ზარის ტიპი არასწორია.', 'VALIDATION');
    if (kind === 'outgoing') {
      (await db.prepare('UPDATE call_devices SET last_seen_at=? WHERE id=?').run(now().toISOString(), device.id));
      res.json({ ignored: true });
      return;
    }
    const eventId = text(req.body.eventId, 'ზარის იდენტიფიკატორი', 1, 128);
    const caller = req.body.phone === null ? null : phone(req.body.phone);
    const timestamp = occurredAt(req.body.occurredAt);
    const duration = req.body.durationSeconds;
    if (typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration < 0) reject(400, 'ზარის ხანგრძლივობა არასწორია.', 'VALIDATION');
    const explicitPhase = req.body.phase !== undefined;
    const phase = explicitPhase ? req.body.phase : 'completed';
    if (!['ringing', 'answered', 'completed'].includes(phase)
      || (phase !== 'completed' && (kind !== 'incoming' || duration !== 0))
      || (kind !== 'incoming' && duration !== 0)) reject(400, 'ზარის ეტაპი არასწორია.', 'VALIDATION');
    const status = kind === 'incoming' ? phase : kind;
    // The legacy E164 identity keeps retries from existing Android installations valid after national-number migration.
    const hash = digest(JSON.stringify({ phone: caller === null ? null : legacyPhoneKey(caller), occurredAt: timestamp, durationSeconds: duration, kind }));
    const result = await transaction(async () => {
      (await db.prepare('UPDATE call_devices SET last_seen_at=? WHERE id=?').run(now().toISOString(), device.id));
      const existing = (await db.prepare('SELECT * FROM call_inquiries WHERE device_id=? AND event_id=?').get(device.id, eventId)) as Row | undefined;
      if (existing) {
        const conflict = () => reject(409, 'ზარის იდენტიფიკატორი უკვე გამოყენებულია სხვა მონაცემებით.', 'IDEMPOTENCY_CONFLICT');
        const previousPhone = existing.phone === null ? null : normalizePhone(existing.phone) ?? existing.phone;
        const previousStatus = existing.call_status ?? existing.phase;
        const terminal = ['completed', 'missed', 'rejected'].includes(previousStatus);
        if (!explicitPhase && kind === 'incoming' && previousStatus !== 'ringing') {
          // Payloads from old applications retain strict idempotency, without permitting a phase transition.
          if (existing.request_hash !== hash) {
            const originalCaller = existing.phase === 'completed' && existing.legacy_hash === 1 ? originalPhoneForRetry(req.body.phone) : undefined;
            const originalHash = originalCaller === undefined ? undefined
              : digest(JSON.stringify({ phone: originalCaller, occurredAt: timestamp, durationSeconds: duration, kind }));
            if (existing.request_hash !== originalHash) conflict();
          }
          return { id: existing.id as number, duplicate: true };
        }
        if (existing.occurred_at !== timestamp
          || (previousPhone !== null && caller !== null && previousPhone !== caller)) conflict();
        if (phase === 'ringing') {
          if (existing.ringing_hash && existing.ringing_hash !== hash) conflict();
          if (!existing.ringing_hash) await db.prepare('UPDATE call_inquiries SET ringing_hash=? WHERE id=?').run(hash, existing.id);
          // A delayed ring cannot erase an answer, terminal outcome, enriched phone or booking.
          return { id: existing.id as number, duplicate: true };
        }
        if (phase === 'answered') {
          const previousHash = existing.answered_hash ?? (previousStatus === 'answered' ? existing.request_hash : null);
          if (previousHash && previousHash !== hash) conflict();
          if (terminal) {
            if (!previousHash) await db.prepare('UPDATE call_inquiries SET answered_hash=? WHERE id=?').run(hash, existing.id);
            return { id: existing.id as number, duplicate: true };
          }
          if (previousStatus === 'answered') return { id: existing.id as number, duplicate: true };
        } else if (terminal) {
          if (previousStatus !== status || existing.request_hash !== hash) conflict();
          return { id: existing.id as number, duplicate: true };
        }
        // The advancing stage may reveal a hidden number, but never remove a known one.
        // Completed incoming retries retain their older strict identity contract.
        if (phase === 'completed' && kind === 'incoming' && previousPhone !== null && caller === null) conflict();
        const nextPhone = previousPhone ?? caller;
        const legacyPhase = phase === 'completed' ? 'completed' : 'answered';
        await db.prepare('UPDATE call_inquiries SET phone=?,duration_seconds=?,phase=?,call_status=?,request_hash=?,answered_hash=COALESCE(answered_hash,?) WHERE id=?')
          .run(nextPhone, duration, legacyPhase, status, hash, phase === 'answered' ? hash : null, existing.id);
        if (nextPhone !== null && previousPhone === null && existing.booking_id !== null) await db.prepare(`UPDATE bookings SET caller_phone=?
          WHERE (id IN (SELECT booking_id FROM call_booking_links WHERE call_id=?) OR id=?)
            AND source='android' AND caller_phone IS NULL`)
          .run(nextPhone, existing.id, existing.booking_id);
        await audit(phase === 'completed' ? 'call.complete' : 'call.answer', undefined, undefined,
          { callId: existing.id, deviceId: device.id, callStatus: status });
        return { id: existing.id as number, duplicate: true };
      }
      const legacyPhase = phase === 'completed' ? 'completed' : 'answered';
      const created = (await db.prepare('INSERT INTO call_inquiries(device_id,event_id,request_hash,phone,occurred_at,duration_seconds,created_at,phase,answered_hash,legacy_hash,call_status,ringing_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(device.id, eventId, hash, caller, timestamp, duration, now().toISOString(), legacyPhase, phase === 'answered' ? hash : null, 0, status, phase === 'ringing' ? hash : null));
      const id = Number(created.lastInsertRowid);
      (await audit('call.receive', undefined, undefined, { callId: id, deviceId: device.id }));
      return { id, duplicate: false };
    });
    res.status(result.duplicate ? 200 : 201).json(result);
  });

  app.use('/api/admin', async (req: ContextRequest, _res, next) => {
    const employee = (await session(req));
    if (!employee) return next(new HttpError(401, 'პანელში შესასვლელად გაიარეთ ავტორიზაცია.', 'UNAUTHORIZED'));
    req.employee = employee;
    next();
  });
  async function getCall(id: number) {
    const row = (await db.prepare('SELECT call_inquiries.*,call_devices.name AS device_name FROM call_inquiries JOIN call_devices ON call_devices.id=call_inquiries.device_id WHERE call_inquiries.id=?').get(id)) as Row | undefined;
    if (!row) reject(404, 'ზარი ვერ მოიძებნა.', 'NOT_FOUND');
    return row;
  }
  async function enrichedCalls(rows: Row[], suppliedContacts?: Map<string, string>): Promise<CallInquiry[]> {
    const contacts = suppliedContacts ?? await readPreferredBookingPhones(db, rows.flatMap(row => row.phone === null ? [] : [row.phone]));
    const profiles = await readPassengerProfiles(db, [...contacts.values()], now());
    return rows.map(row => {
      const caller = row.phone === null ? null : normalizePhone(row.phone) ?? row.phone;
      const contact = caller === null ? null : contacts.get(caller) ?? caller;
      return callInquiry(row, contact === null ? null : profiles.get(contact) ?? null, contact);
    });
  }
  async function callContact(inquiry: Row, explicitContact: unknown): Promise<{ caller: string | null; contact: string | null }> {
    const caller = inquiry.phone === null ? null : normalizePhone(inquiry.phone) ?? inquiry.phone;
    const contact = explicitContact === undefined ? caller === null ? null
      : (await readPreferredBookingPhones(db, [caller])).get(caller) ?? caller : phone(explicitContact);
    return { caller, contact };
  }
  app.get(['/api/admin/devices', '/api/admin/devices/status'], async (_req, res) => {
    const rows = await db.prepare(`SELECT d.id,d.name,d.active,d.created_at,d.last_seen_at,
      h.received_at AS heartbeat_received_at,h.app_version,h.android_version,h.monitoring,h.pending_count,h.oldest_pending_at,h.last_error
      FROM call_devices d LEFT JOIN call_device_heartbeats h ON h.device_id=d.id ORDER BY d.id DESC`).all();
    const stamp = now().getTime();
    res.json({ devices: rows.map(row => callDevice(row, stamp)) });
  });
  app.post('/api/admin/devices', async (req: ContextRequest, res) => {
    const name = text(req.body.name, 'მოწყობილობის სახელი', 2, 100);
    const token = `gtdevice_${randomBytes(32).toString('hex')}`;
    const device = await transaction(async () => {
      const created = (await db.prepare('INSERT INTO call_devices(name,token_hash,created_at) VALUES (?,?,?)').run(name, digest(token), now().toISOString()));
      const id = Number(created.lastInsertRowid);
      (await audit('device.create', req.employee, undefined, { deviceId: id }));
      return callDevice((await db.prepare('SELECT * FROM call_devices WHERE id=?').get(id)) as Row);
    });
    res.status(201).json({ device, token });
  });
  app.patch('/api/admin/devices/:id', async (req: ContextRequest, res) => {
    if (typeof req.body.active !== 'boolean') reject(400, 'მიუთითეთ მოწყობილობის აქტიურობა.', 'VALIDATION');
    const id = numberId(req.params.id);
    const device = await transaction(async () => {
      if (!(await db.prepare('SELECT id FROM call_devices WHERE id=?').get(id))) reject(404, 'მოწყობილობა ვერ მოიძებნა.', 'NOT_FOUND');
      (await db.prepare('UPDATE call_devices SET active=? WHERE id=?').run(Number(req.body.active), id));
      (await audit('device.edit', req.employee, undefined, { deviceId: id, active: req.body.active }));
      return callDevice((await db.prepare('SELECT * FROM call_devices WHERE id=?').get(id)) as Row);
    });
    res.json(device);
  });
  app.get('/api/admin/incoming-counts', async (_req, res) => {
    // Header polling needs counts, not every call's passenger history and address.
    const stamp = now().getTime();
    const row = await db.prepare(`SELECT
      ${pushDueSql} AS push_due,
      ${reminderDueSql} AS remind_due,
      (SELECT COUNT(*) FROM call_inquiries WHERE deleted_at IS NULL AND booking_id IS NULL) AS calls,
      (SELECT COUNT(*) FROM bookings WHERE deleted_at IS NULL AND status='waiting') AS bookings,
      (SELECT COUNT(*) FROM bookings WHERE deleted_at IS NULL AND status='waiting' AND source='public') AS website,
      (SELECT MAX(id) FROM bookings WHERE deleted_at IS NULL AND status='waiting' AND source='public') AS last_website_id,
      (SELECT MAX(id) FROM bookings WHERE source='public') AS last_created_website_id,
      (SELECT MAX(id) FROM audit_log WHERE action='public.cancel') AS last_public_cancel_id`).get(stamp, stamp, stamp, stamp);
    if (row?.push_due) await flushPassengerPush();
    if (row?.remind_due) await remindPassengers();
    const lastPassengerCancelId = row?.last_public_cancel_id == null ? null : Number(row.last_public_cancel_id);
    let recentPassengerCancellations: Array<Record<string, unknown>> | undefined;
    if (lastPassengerCancelId !== null) {
      const cancelSince = new Date(stamp - 24 * 60 * 60 * 1_000).toISOString();
      const cancelRows = (await db.prepare(`SELECT a.id AS cancel_id, a.created_at AS cancelled_at, a.details,
        b.id AS booking_id, b.name, b.phone, b.direction, b.seats, b.booking_type,
        COALESCE(b.assigned_date, b.requested_date) AS trip_date,
        COALESCE(b.assigned_time, b.requested_time) AS trip_time,
        b.gori_address, b.pickup_stop_name
        FROM audit_log a
        JOIN bookings b ON b.id = a.booking_id
        WHERE a.action = 'public.cancel'
          AND b.deleted_at IS NOT NULL
          AND a.created_at >= ?
          AND (SELECT action FROM audit_log WHERE booking_id = b.id
               AND action IN ('website.reject','delete','public.cancel','restore')
               ORDER BY id DESC LIMIT 1) = 'public.cancel'
        ORDER BY a.id DESC LIMIT 5`).all(cancelSince)) as Row[];
      recentPassengerCancellations = cancelRows.map(item => {
        let previousStatus: 'waiting' | 'confirmed' = 'waiting';
        try {
          const parsed = typeof item.details === 'string' ? JSON.parse(item.details) : item.details;
          if (parsed?.previousStatus === 'confirmed') previousStatus = 'confirmed';
        } catch { /* Default to waiting if details JSON is absent. */ }
        return {
          cancelId: Number(item.cancel_id),
          bookingId: Number(item.booking_id),
          name: String(item.name ?? ''),
          phone: normalizePhone(item.phone) ?? String(item.phone ?? ''),
          direction: item.direction as Direction,
          date: String(item.trip_date ?? ''),
          time: String(item.trip_time ?? ''),
          seats: Number(item.seats ?? 0),
          bookingType: (item.booking_type ?? 'passenger') as NonNullable<Booking['bookingType']>,
          goriAddress: String(item.gori_address ?? ''),
          pickupStopName: item.pickup_stop_name == null ? null : String(item.pickup_stop_name),
          previousStatus,
          cancelledAt: String(item.cancelled_at ?? ''),
        };
      });
    }
    const calls = Number(row?.calls ?? 0);
    const bookings = Number(row?.bookings ?? 0);
    res.json({
      calls,
      bookings,
      total: calls + bookings,
      website: Number(row?.website ?? 0),
      lastWebsiteId: row?.last_website_id == null ? null : Number(row.last_website_id),
      lastCreatedWebsiteId: row?.last_created_website_id == null ? null : Number(row.last_created_website_id),
      ...(lastPassengerCancelId !== null ? { lastPassengerCancelId, recentPassengerCancellations } : {}),
    });
  });
  app.get('/api/admin/calls', async (req, res) => {
    const scope = req.query.scope ?? 'incoming';
    if (!['incoming', 'deleted', 'converted'].includes(String(scope))) reject(400, 'არასწორი ფილტრი.', 'VALIDATION');
    const conditions = [scope === 'deleted' ? 'call_inquiries.deleted_at IS NOT NULL' : 'call_inquiries.deleted_at IS NULL'];
    if (scope === 'incoming') conditions.push('booking_id IS NULL');
    if (scope === 'converted') conditions.push('booking_id IS NOT NULL');
    const serverNow = now();
    const activeSince = scope === 'incoming' ? new Date(serverNow.getTime() - ANSWERED_LIVENESS_MS).toISOString() : undefined;
    // Match callDisplayStatus before slicing pages. A delayed upload of an old
    // answer must not restart its priority window, even if it just reached us.
    const activeFirst = (prefix = '') => scope === 'incoming'
      ? `CASE WHEN COALESCE(${prefix}call_status,${prefix}phase,'completed')='answered' AND ${prefix}created_at>=? AND ${prefix}occurred_at>=? THEN 0 ELSE 1 END,`
      : '';
    const priorityArgs = activeSince ? [activeSince, activeSince] : [];
    if (req.query.page !== undefined || req.query.pageSize !== undefined) {
      const requestedPage = req.query.page === undefined ? 1 : numberId(req.query.page);
      const pageSize = req.query.pageSize === undefined ? 15 : numberId(req.query.pageSize);
      if (![15, 30, 50].includes(pageSize)) reject(400, 'არასწორი გვერდის ზომა.', 'VALIDATION');
      const escaped = (value: string) => value.replace(/[\\%_]/g, character => `\\${character}`);
      const values: string[] = [];
      const filters: string[] = [];
      // Phone aliases remain readable during rolling deployments, without following
      // a caller/contact pair into a different passenger identity.
      const canonicalPhoneSql = (field: string) => {
        const compact = `REPLACE(REPLACE(REPLACE(REPLACE(TRIM(${field}),' ',''),'(',''),')',''),'-','')`;
        const digits = `REPLACE(${compact},'+','')`;
        const international = `CASE WHEN LENGTH(${digits})>=11 AND SUBSTR(${digits},1,2)='00' THEN SUBSTR(${digits},3) ELSE ${digits} END`;
        const nonDigits = [...'0123456789'].reduce((value, digit) => `REPLACE(${value},'${digit}','')`, digits);
        return `CASE WHEN ${compact} IS NULL OR LENGTH(${nonDigits})<>0
            OR (${compact}<>${digits} AND ${compact}<>('+'||${digits})) THEN NULL
          WHEN LENGTH(${international})=12 AND SUBSTR(${international},1,3)='995' THEN SUBSTR(${international},4)
          WHEN LENGTH(${digits})=9 AND SUBSTR(${compact},1,1)<>'+' THEN ${digits}
          WHEN LENGTH(${international}) BETWEEN 9 AND 15 AND SUBSTR(${international},1,1)<>'0' THEN '+'||(${international})
          ELSE NULL END`;
      };
      const aliasesSql = (field: string) => `${field},'+995'||${field},'995'||${field},'00995'||${field}`;
      const columns = 'id,phone,occurred_at,duration_seconds,phase,call_status,created_at,deleted_at,booking_id,device_name';
      const query = `WITH queue_calls AS (
        SELECT call_inquiries.id,call_inquiries.phone,call_inquiries.occurred_at,call_inquiries.duration_seconds,
          call_inquiries.phase,call_inquiries.call_status,call_inquiries.created_at,call_inquiries.deleted_at,call_inquiries.booking_id,
          call_devices.name AS device_name,${canonicalPhoneSql('call_inquiries.phone')} AS caller_key
        FROM call_inquiries JOIN call_devices ON call_devices.id=call_inquiries.device_id
        WHERE ${conditions.join(' AND ')}
      ), queue_contacts AS (
        SELECT queue_calls.*,COALESCE((
          SELECT ${canonicalPhoneSql('bookings.phone')} FROM bookings
          WHERE status='confirmed' AND caller_phone IN (${aliasesSql('queue_calls.caller_key')})
            AND ${canonicalPhoneSql('bookings.phone')} IS NOT NULL
          ORDER BY created_at DESC,id DESC LIMIT 1
        ),caller_key) AS contact_key FROM queue_calls
      )`;
      if (req.query.search) {
        const search = text(req.query.search, 'ძიება', 1, 100).toLocaleLowerCase('ka-GE');
        const phoneSearch = normalizePhone(search) ?? search.replace(/\D/g, '');
        if (phoneSearch) {
          filters.push("(caller_key LIKE ? ESCAPE '\\' OR contact_key LIKE ? ESCAPE '\\')");
          values.push(`%${escaped(phoneSearch)}%`, `%${escaped(phoneSearch)}%`);
        }
        filters.push("LOWER(device_name) LIKE ? ESCAPE '\\'");
        values.push(`%${escaped(search)}%`);
        filters.push(`LOWER(COALESCE((SELECT name FROM passenger_profiles
          WHERE passenger_profiles.phone IN (${aliasesSql('queue_contacts.contact_key')}) AND TRIM(name)<>''
          ORDER BY updated_at DESC,CASE WHEN passenger_profiles.phone=queue_contacts.contact_key THEN 0 ELSE 1 END,phone
          LIMIT 1),'')) LIKE ? ESCAPE '\\'`);
        values.push(`%${escaped(search)}%`);
      }
      const where = filters.length ? ` WHERE (${filters.join(' OR ')})` : '';
      const counted = await db.prepare(`${query} SELECT COUNT(*) AS total FROM queue_contacts${where}`).get(...values);
      const total = Number(counted?.total ?? 0);
      const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
      const rows = await db.prepare(`${query} SELECT ${columns},contact_key FROM queue_contacts${where}
        ORDER BY ${activeFirst()}occurred_at DESC,id DESC LIMIT ? OFFSET ?`).all(...values, ...priorityArgs, pageSize, (page - 1) * pageSize) as Row[];
      const contacts = new Map(rows.flatMap(row => row.phone === null ? []
        : [[normalizePhone(row.phone) ?? row.phone, typeof row.contact_key === 'string'
          ? normalizePhone(row.contact_key) ?? row.contact_key : normalizePhone(row.phone) ?? row.phone] as [string, string]]));
      res.json({ calls: await enrichedCalls(rows, contacts), total, page, pageSize, serverNow: serverNow.toISOString(), ...(activeSince ? { activeSince } : {}) });
      return;
    }
    const rows = (await db.prepare(`SELECT call_inquiries.*,call_devices.name AS device_name FROM call_inquiries JOIN call_devices ON call_devices.id=call_inquiries.device_id WHERE ${conditions.join(' AND ')} ORDER BY ${activeFirst('call_inquiries.')}occurred_at DESC,call_inquiries.id DESC`).all(...priorityArgs)) as Row[];
    let calls = await enrichedCalls(rows);
    if (req.query.search) {
      const search = text(req.query.search, 'ძიება', 1, 100).toLocaleLowerCase('ka-GE');
      const phoneSearch = normalizePhone(search) ?? search.replace(/\D/g, '');
      calls = calls.filter(call => Boolean(phoneSearch && (call.phone?.includes(phoneSearch) || call.bookingPhone?.includes(phoneSearch)))
        || call.deviceName.toLocaleLowerCase('ka-GE').includes(search)
        || Boolean(call.passengerProfile?.name.toLocaleLowerCase('ka-GE').includes(search)));
    }
    res.json({ calls });
  });
  app.get('/api/admin/calls/:id/bookings', async (req, res) => {
    const rows = await transaction(async () => {
      const inquiry = await getCall(numberId(req.params.id));
      const { caller, contact } = await callContact(inquiry, req.query.phone);
      return readActiveCallBookings(db, caller, contact, todayInTbilisi());
    });
    res.json({ bookings: rows.map(booking) });
  });
  app.post('/api/admin/calls/:callId/bookings/:bookingId/delete', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const inquiry = await getCall(numberId(req.params.callId));
      const { caller, contact } = await callContact(inquiry, req.body.phone);
      const row = await getBooking(numberId(req.params.bookingId));
      if (!callBookingRelated(row, caller, contact)) reject(404, 'ჯავშანი ვერ მოიძებნა.', 'NOT_FOUND');
      if (row.deleted_at) return booking(row);
      if ((row.assigned_date ?? row.requested_date) < todayInTbilisi()) reject(409, 'ეს ჯავშანი აღარ არის აქტიური.', 'BOOKING_INACTIVE');
      const stamp = now().toISOString();
      await db.prepare('UPDATE bookings SET deleted_at=?,updated_at=? WHERE id=?').run(stamp, stamp, row.id);
      await audit('delete', req.employee, row.id, { callId: inquiry.id, source: 'incoming-call' });
      return booking(await getBooking(row.id));
    });
    res.json(result);
  });
  app.post('/api/admin/calls/:id/convert', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const inquiry = (await getCall(numberId(req.params.id)));
      if (inquiry.booking_id) return booking((await getBooking(inquiry.booking_id)));
      if (inquiry.deleted_at) reject(409, 'ზარი წაშლილია. ჯერ აღადგინეთ.', 'DELETED');
      const created = (await createBooking({ ...req.body, callerPhone: inquiry.phone }, req.employee, 'android'));
      await db.prepare('INSERT INTO call_booking_links(call_id,booking_id) VALUES (?,?)').run(inquiry.id, created.id);
      (await db.prepare('UPDATE call_inquiries SET booking_id=? WHERE id=?').run(created.id, inquiry.id));
      (await audit('call.convert', req.employee, created.id, { callId: inquiry.id }));
      return created;
    });
    res.json(result);
  });
  app.post('/api/admin/calls/:id/convert-group', async (req: ContextRequest, res) => {
    const callId = numberId(req.params.id);
    // A lost group response must be safe to retry without creating any sibling twice.
    // The call ID scopes the key across operators who share access to this inquiry.
    if (!req.get('Idempotency-Key')) reject(400, 'მოთხოვნის იდენტიფიკატორი აუცილებელია.', 'VALIDATION');
    await idempotent(req, res, `call-convert-group:${callId}`, async () => {
      const inquiry = await getCall(callId);
      if (inquiry.booking_id !== null) reject(409, 'ამ ზარის ჯავშნები უკვე შექმნილია.', 'CALL_CONVERTED');
      if (inquiry.deleted_at) reject(409, 'ზარი წაშლილია. ჯერ აღადგინეთ.', 'DELETED');
      const inputs = groupBookingInputs(req.body).map(input => ({ ...input, callerPhone: inquiry.phone }));
      const prepared = [];
      for (const input of inputs) prepared.push(await inputBooking(input, undefined, true));
      const created: Booking[] = [];
      for (const [index, input] of inputs.entries()) {
        const child = await createBooking(input, req.employee, 'android', prepared[index]);
        await db.prepare('INSERT INTO call_booking_links(call_id,booking_id) VALUES (?,?)').run(inquiry.id, child.id);
        await audit('call.convert', req.employee, child.id, { callId: inquiry.id });
        created.push(child);
      }
      const membership = await assignTravelGroup(db, created.map(child => child.id));
      created.forEach((child, index) => Object.assign(child, membership[index]));
      // Retain the first-booking sentinel for existing queue/history and old clients.
      await db.prepare('UPDATE call_inquiries SET booking_id=? WHERE id=?').run(created[0].id, inquiry.id);
      return { bookings: created };
    });
  });
  app.post('/api/admin/calls/:id/delete', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const inquiry = (await getCall(numberId(req.params.id)));
      if (!inquiry.deleted_at) {
        (await db.prepare('UPDATE call_inquiries SET deleted_at=? WHERE id=?').run(now().toISOString(), inquiry.id));
        (await audit('call.delete', req.employee, inquiry.booking_id ?? undefined, { callId: inquiry.id }));
      }
      return (await enrichedCalls([await getCall(inquiry.id)]))[0];
    });
    res.json(result);
  });
  app.post('/api/admin/calls/:id/restore', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const inquiry = (await getCall(numberId(req.params.id)));
      if (inquiry.deleted_at) {
        (await db.prepare('UPDATE call_inquiries SET deleted_at=NULL WHERE id=?').run(inquiry.id));
        (await audit('call.restore', req.employee, inquiry.booking_id ?? undefined, { callId: inquiry.id }));
      }
      return (await enrichedCalls([await getCall(inquiry.id)]))[0];
    });
    res.json(result);
  });
  // Website requests stay separate from the familiar phone queue. Edits are
  // proposals only: a car and passenger profile are changed upon confirmation.
  async function waitingWebsiteBooking(req: ContextRequest) {
    const row = await getBooking(numberId(req.params.id));
    if (row.source !== 'public') reject(404, 'საიტის განაცხადი ვერ მოიძებნა.', 'NOT_FOUND');
    if (typeof req.body.expectedUpdatedAt !== 'string' || req.body.expectedUpdatedAt.length > 64) reject(400,
      'განაცხადის ვერსია აუცილებელია.', 'VALIDATION');
    if (row.status !== 'waiting' || row.deleted_at || req.body.expectedUpdatedAt !== row.updated_at) reject(409,
      'განაცხადი უკვე შეიცვალა ან დამუშავდა. განაახლეთ სია და შეამოწმეთ მონაცემები.', 'BOOKING_CHANGED');
    return row;
  }
  function websiteUpdatedAt(row: Row) {
    // A version must change even when two operations share a millisecond or the
    // clock is fixed in tests. Existing records keep their original timestamps.
    return new Date(Math.max(now().getTime(), new Date(row.updated_at).getTime() + 1)).toISOString();
  }
  function requireWebsiteKey(req: Request) {
    if (!req.get('Idempotency-Key')) reject(400, 'მოთხოვნის იდენტიფიკატორი აუცილებელია.', 'VALIDATION');
  }
  app.get('/api/admin/website-bookings', async (req, res) => {
    const requestedPage = req.query.page === undefined ? 1 : numberId(req.query.page);
    const pageSize = req.query.pageSize === undefined ? 15 : numberId(req.query.pageSize);
    if (![15, 30, 50].includes(pageSize)) reject(400, 'არასწორი გვერდის ზომა.', 'VALIDATION');
    const conditions = "source='public' AND status='waiting' AND deleted_at IS NULL";
    const count = await db.prepare(`SELECT COUNT(*) AS count FROM bookings WHERE ${conditions}`).get();
    const total = Number(count?.count ?? 0);
    const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
    const rows = await db.prepare(`SELECT * FROM bookings WHERE ${conditions} ORDER BY created_at,id LIMIT ? OFFSET ?`)
      .all(pageSize, (page - 1) * pageSize);
    res.json({ bookings: rows.map(booking), total, page, pageSize });
  });
  app.get('/api/admin/website-bookings/:id', async (req, res) => {
    const row = await getBooking(numberId(req.params.id));
    if (row.source !== 'public') reject(404, 'საიტის განაცხადი ვერ მოიძებნა.', 'NOT_FOUND');
    if (row.status !== 'waiting' || row.deleted_at) reject(409,
      'განაცხადი უკვე დამუშავდა. განაახლეთ სია.', 'BOOKING_CHANGED');
    res.json(booking(row));
  });
  app.patch('/api/admin/website-bookings/:id', async (req: ContextRequest, res) => {
    requireWebsiteKey(req);
    await idempotent(req, res, `website.edit:${req.employee!.id}:${numberId(req.params.id)}`, async () => {
      const row = await waitingWebsiteBooking(req);
      const selectedDirection = direction(req.body.direction ?? row.direction);
      const day = date(req.body.requestedDate ?? row.requested_date, 'DATE_INVALID');
      const slotTime = time(req.body.requestedTime ?? row.requested_time);
      // Public customers may request any future date, unlike the short manual
      // intake window. Operators retain that date range in the website inbox.
      staffDateWindow(day, true);
      await activeSlot(selectedDirection, day, slotTime, true);
      const draft = { ...row, direction: selectedDirection, requested_date: day, requested_time: slotTime };
      const input = await inputBooking(req.body, draft, true);
      await db.prepare(`UPDATE bookings SET name=?,phone=?,seats=?,direction=?,gori_address=?,pickup_stop_id=?,pickup_stop_name=?,
        requested_date=?,requested_time=?,updated_at=?,caller_phone=?,luggage=?,dog=?,seat_preference=?,booking_type=?,assigned_vehicle_key=?,assigned_vehicle_name=? WHERE id=?`)
        .run(input.name, input.phone, input.seats, input.direction, input.goriAddress, input.pickupStopId, input.pickupStopName,
          day, slotTime, websiteUpdatedAt(row), input.callerPhone, Number(input.luggage), Number(input.dog), input.seatPreference,
          input.bookingType, input.assignedVehicleKey, input.assignedVehicleName, row.id);
      await audit('website.edit', req.employee, row.id, { fields: Object.keys(req.body).filter(key => key !== 'expectedUpdatedAt') });
      return booking(await getBooking(row.id));
    }, 200);
  });
  app.post('/api/admin/website-bookings/:id/confirm', async (req: ContextRequest, res) => {
    requireWebsiteKey(req);
    await idempotent(req, res, `website.confirm:${req.employee!.id}:${numberId(req.params.id)}`, async () => {
      const row = await waitingWebsiteBooking(req);
      const day = date(row.requested_date, 'DATE_INVALID');
      const slotTime = time(row.requested_time);
      staffDateWindow(day, true);
      await activeSlot(row.direction, day, slotTime, true);
      if (req.body.assignedVehicleKey !== undefined && req.body.assignedVehicleKey !== row.assigned_vehicle_key) reject(400,
        'მანქანის შესაცვლელად ჯერ შეინახეთ განაცხადი.', 'VALIDATION');
      await reassignWholeCar(row, day, slotTime, row.assigned_vehicle_key, req.body.expectedVehicleRevision, req.employee);
      await db.prepare("UPDATE bookings SET assigned_date=?,assigned_time=?,status='confirmed',updated_at=? WHERE id=?")
        .run(day, slotTime, websiteUpdatedAt(row), row.id);
      if (row.booking_type === 'whole_car') await protectWholeCars(day);
      await audit('website.confirm', req.employee, row.id, { date: day, time: slotTime });
      await queuePassengerDecision(db, row.id, 'confirmed', now());
      await scheduleReminders(db, row.id, now());
      const confirmed = await getBooking(row.id);
      await saveProfile(confirmed);
      return booking(confirmed);
    }, 200, () => flushPassengerPush(numberId(req.params.id)));
  });
  app.post('/api/admin/website-bookings/:id/reject', async (req: ContextRequest, res) => {
    requireWebsiteKey(req);
    await idempotent(req, res, `website.reject:${req.employee!.id}:${numberId(req.params.id)}`, async () => {
      const row = await waitingWebsiteBooking(req);
      const stamp = websiteUpdatedAt(row);
      await db.prepare('UPDATE bookings SET deleted_at=?,updated_at=? WHERE id=?').run(stamp, stamp, row.id);
      await audit('website.reject', req.employee, row.id);
      await queuePassengerDecision(db, row.id, 'rejected', now());
      return booking(await getBooking(row.id));
    }, 200, () => flushPassengerPush(numberId(req.params.id)));
  });
  app.get('/api/admin/bookings', async (req, res) => {
    const scope = req.query.scope ?? 'all';
    if (!['all', 'incoming', 'scheduled', 'deleted'].includes(String(scope))) reject(400, 'არასწორი ფილტრი.', 'VALIDATION');
    const conditions: string[] = [scope === 'deleted' ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL'];
    const values: (string | number)[] = [];
    if (scope === 'incoming') conditions.push("status='waiting'");
    if (scope === 'scheduled') conditions.push("status='confirmed'");
    if (req.query.excludeSource !== undefined) {
      if (req.query.excludeSource !== 'public') reject(400, 'არასწორი წყაროს ფილტრი.', 'VALIDATION');
      conditions.push("source<>'public'");
    }
    if (req.query.direction) { conditions.push('direction=?'); values.push(direction(req.query.direction)); }
    if (req.query.date) { conditions.push(`${scope === 'scheduled' ? 'assigned_date' : 'COALESCE(assigned_date,requested_date)'}=?`); values.push(date(req.query.date)); }
    if (req.query.time) { conditions.push(`${scope === 'scheduled' ? 'assigned_time' : 'COALESCE(assigned_time,requested_time)'}=?`); values.push(time(req.query.time)); }
    if (req.query.search) {
      const search = text(req.query.search, 'ძიება', 1, 100).replace(/[\\%_]/g, character => `\\${character}`);
      const digits = normalizePhone(search) ?? search.replace(/[^\d]/g, '');
      conditions.push("(name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR caller_phone LIKE ? ESCAPE '\\')"); values.push(`%${search}%`, `%${digits || search}%`, `%${digits || search}%`);
    }
    const rows = (await db.prepare(`SELECT bookings.*,
      (SELECT action FROM audit_log WHERE booking_id = bookings.id
       AND action IN ('website.reject','delete','public.cancel','restore')
       ORDER BY id DESC LIMIT 1) AS last_disposition
      FROM bookings WHERE ${conditions.join(' AND ')} ORDER BY COALESCE(assigned_date,requested_date),COALESCE(assigned_time,requested_time),id DESC`).all(...values)) as Row[];
    res.json({ bookings: rows.map(booking) });
  });
  app.post('/api/admin/bookings', async (req: ContextRequest, res) => {
    (await idempotent(req, res, `employee-booking:${req.employee!.id}`, async () => (await createBooking(req.body, req.employee))));
  });
  app.post('/api/admin/bookings/group', async (req: ContextRequest, res) => {
    if (!req.get('Idempotency-Key')) reject(400, 'მოთხოვნის იდენტიფიკატორი აუცილებელია.', 'VALIDATION');
    await idempotent(req, res, `employee-booking-group:${req.employee!.id}`, async () => {
      const inputs = groupBookingInputs(req.body);
      const prepared = [];
      for (const input of inputs) prepared.push(await inputBooking(input, undefined, true));
      const created: Booking[] = [];
      for (const [index, input] of inputs.entries()) created.push(await createBooking(input, req.employee, 'employee', prepared[index]));
      const membership = await assignTravelGroup(db, created.map(child => child.id));
      created.forEach((child, index) => Object.assign(child, membership[index]));
      return { bookings: created };
    });
  });
  app.patch('/api/admin/bookings/:id', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const row = (await activeBooking(numberId(req.params.id)));
      if (req.body.direction !== undefined && req.body.direction !== row.direction) reject(400, 'მიმართულების შეცვლა დაუშვებელია.', 'VALIDATION');
      const input = (await inputBooking(req.body, row, true));
      const originalCaller = row.caller_phone === null ? null : normalizePhone(row.caller_phone) ?? row.caller_phone;
      if (row.source === 'android' && input.callerPhone !== originalCaller && input.callerPhone !== row.caller_phone) reject(400, 'შემომავალი ზარის ნომრის შეცვლა დაუშვებელია.', 'CALLER_IMMUTABLE');
      if (input.wholeCarChoice && row.status === 'confirmed') await assignWholeCar(input.wholeCarChoice, req.employee);
      (await db.prepare('UPDATE bookings SET name=?,phone=?,seats=?,gori_address=?,pickup_stop_id=?,pickup_stop_name=?,updated_at=?,caller_phone=?,luggage=?,dog=?,seat_preference=?,booking_type=?,assigned_vehicle_key=?,assigned_vehicle_name=? WHERE id=?').run(input.name, input.phone, input.seats, input.goriAddress, input.pickupStopId, input.pickupStopName, now().toISOString(), input.callerPhone,
        Number(input.luggage), Number(input.dog), input.seatPreference, input.bookingType, input.assignedVehicleKey, input.assignedVehicleName, row.id));
      (await audit('edit', req.employee, row.id, { fields: Object.keys(req.body) }));
      const edited = await getBooking(row.id);
      if (input.wholeCarChoice && row.status === 'confirmed') await protectWholeCars(row.assigned_date);
      await saveProfile(edited);
      return booking(edited);
    });
    res.json(result);
  });
  app.post('/api/admin/bookings/:id/confirm', async (req: ContextRequest, res) => {
    (await idempotent(req, res, `confirm:${numberId(req.params.id)}`, async () => {
      const row = (await activeBooking(numberId(req.params.id)));
      const day = date(req.body.date, 'DATE_INVALID');
      const slotTime = time(req.body.time);
      if (row.status === 'confirmed') {
        if (row.assigned_date !== day || row.assigned_time !== slotTime) reject(409, 'ჯავშანი უკვე დადასტურებულია. გამოიყენეთ გადატანა.', 'ALREADY_CONFIRMED');
        return booking(row);
      }
      staffDateWindow(day);
      (await activeSlot(row.direction, day, slotTime, true));
      await reassignWholeCar(row, day, slotTime, req.body.assignedVehicleKey, req.body.expectedVehicleRevision, req.employee);
      (await db.prepare("UPDATE bookings SET assigned_date=?,assigned_time=?,status='confirmed',updated_at=? WHERE id=?").run(day, slotTime, now().toISOString(), row.id));
      if (row.booking_type === 'whole_car') await protectWholeCars(day);
      (await audit('confirm', req.employee, row.id, { date: day, time: slotTime }));
      if (row.source === 'public') {
        await queuePassengerDecision(db, row.id, 'confirmed', now());
        await scheduleReminders(db, row.id, now());
      }
      const confirmed = await getBooking(row.id);
      await saveProfile(confirmed);
      return booking(confirmed);
    }, 200, () => flushPassengerPush(numberId(req.params.id))));
  });
  app.post('/api/admin/bookings/:id/move', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const row = (await activeBooking(numberId(req.params.id)));
      if (row.status !== 'confirmed') reject(409, 'ჯერ დაადასტურეთ ჯავშანი.', 'NOT_CONFIRMED');
      const day = date(req.body.date, 'DATE_INVALID');
      const slotTime = time(req.body.time);
      staffDateWindow(day);
      (await activeSlot(row.direction, day, slotTime, true));
      await reassignWholeCar(row, day, slotTime, req.body.assignedVehicleKey, req.body.expectedVehicleRevision, req.employee);
      (await db.prepare('UPDATE bookings SET assigned_date=?,assigned_time=?,updated_at=? WHERE id=?').run(day, slotTime, now().toISOString(), row.id));
      if (row.booking_type === 'whole_car') await protectWholeCars(day);
      (await audit('move', req.employee, row.id, { fromDate: row.assigned_date, fromTime: row.assigned_time, date: day, time: slotTime }));
      const moved = row.source === 'public' && (row.assigned_date !== day || row.assigned_time !== slotTime);
      if (moved) {
        await queuePassengerDecision(db, row.id, 'confirmed', now());
        await scheduleReminders(db, row.id, now());
      }
      return { booking: booking((await getBooking(row.id))), moved };
    });
    if (result.moved) await flushPassengerPush(result.booking.id);
    res.json(result.booking);
  });
  app.post('/api/admin/bookings/:id/delete', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const row = (await getBooking(numberId(req.params.id)));
      if (!row.deleted_at) {
        const stamp = now().toISOString();
        (await db.prepare('UPDATE bookings SET deleted_at=?,updated_at=? WHERE id=?').run(stamp, stamp, row.id));
        (await audit('delete', req.employee, row.id));
        if (row.source === 'public') {
          if (row.status === 'waiting') await queuePassengerDecision(db, row.id, 'rejected', now());
          else await clearPassengerDecision(db, row.id);
          await scheduleReminders(db, row.id, now());
        }
      }
      return booking((await getBooking(row.id)));
    });
    if (result.source === 'public') await flushPassengerPush(result.id);
    res.json(result);
  });
  app.post('/api/admin/bookings/:id/restore', async (req: ContextRequest, res) => {
    const result = await transaction(async () => {
      const row = (await getBooking(numberId(req.params.id)));
      if (!row.deleted_at) return booking(row);
      let day: string | null = row.assigned_date;
      let slotTime: string | null = row.assigned_time;
      if (row.status === 'confirmed') {
        const rescheduling = req.body.date !== undefined || req.body.time !== undefined;
        day = date(req.body.date === undefined ? row.assigned_date : req.body.date, 'DATE_INVALID');
        slotTime = time(req.body.time === undefined ? row.assigned_time : req.body.time);
        if (rescheduling) staffDateWindow(day);
        (await activeSlot(row.direction, day, slotTime, rescheduling));
        await reassignWholeCar(row, day, slotTime, req.body.assignedVehicleKey, req.body.expectedVehicleRevision, req.employee);
      }
      (await db.prepare('UPDATE bookings SET deleted_at=NULL,assigned_date=?,assigned_time=?,updated_at=? WHERE id=?').run(day, slotTime, now().toISOString(), row.id));
      if (row.booking_type === 'whole_car' && row.status === 'confirmed') await protectWholeCars(day!);
      if (row.source === 'public') {
        await clearPassengerDecision(db, row.id);
        await scheduleReminders(db, row.id, now());
      }
      (await audit('restore', req.employee, row.id, { date: day, time: slotTime }));
      return booking((await getBooking(row.id)));
    });
    res.json(result);
  });
  app.get('/api/admin/schedule', async (req, res) => {
    res.json((await schedule(direction(req.query.direction), date(req.query.date))));
  });
  function driverDirection(value: unknown) {
    if (value !== DRIVER_DIRECTION) reject(400, 'მძღოლების რიგი ამ ეტაპზე მხოლოდ გორი → თბილისი მიმართულებისთვის არის.', 'DRIVER_DIRECTION');
    return DRIVER_DIRECTION;
  }
  app.get('/api/admin/drivers/schedule', async (req, res) => {
    const d = driverDirection(req.query.direction);
    const day = date(req.query.date);
    const result = await transaction(async () => readDriverSchedule(db, day, (await configuredTimes(d, day)).effective));
    res.json(result);
  });
  async function driverOperation(operation: () => Promise<unknown>) {
    try { return await operation(); }
    catch (error) { if (error instanceof DriverAccountError) reject(error.status, error.message, error.code); throw error; }
  }
  app.post('/api/admin/drivers', async (req: ContextRequest, res) => {
    if (!req.get('Idempotency-Key')) reject(400, 'მოთხოვნის იდენტიფიკატორი აუცილებელია.', 'VALIDATION');
    await idempotent(req, res, `driver-create:${req.employee!.id}`, () => driverOperation(() => createManagedDriver(db, req.body, { employeeId: req.employee!.id, now, today: todayInTbilisi() })));
  });
  app.patch('/api/admin/drivers/:id', async (req: ContextRequest, res) => {
    const id = numberId(req.params.id);
    await idempotent(req, res, `driver-edit:${req.employee!.id}:${id}`, () => driverOperation(() => updateManagedDriver(db, id, req.body, { employeeId: req.employee!.id, now, today: todayInTbilisi() })), 200);
  });
  app.delete('/api/admin/drivers/:id', async (req: ContextRequest, res) => {
    const id = numberId(req.params.id);
    await idempotent(req, res, `driver-delete:${req.employee!.id}:${id}`, () => driverOperation(() => archiveManagedDriver(db, id, req.body, { employeeId: req.employee!.id, now, today: todayInTbilisi() })), 200);
  });
  app.get('/api/admin/trips/capacity', async (req, res) => {
    const d = driverDirection(req.query.direction);
    const day = date(req.query.date);
    const slotTime = time(req.query.time);
    const result = await transaction(async () => readTripCapacity(db, day, slotTime, (await configuredTimes(d, day)).effective));
    res.json(result);
  });
  app.get('/api/admin/trips/whole-car-options', async (req, res) => {
    const d = driverDirection(req.query.direction);
    const day = date(req.query.date);
    const slotTime = time(req.query.time);
    const result = await transaction(async () => readWholeCarOptions(db, day, slotTime, (await configuredTimes(d, day)).effective));
    res.json(result);
  });
  app.post('/api/admin/trips/drivers', async (req: ContextRequest, res) => {
    const d = driverDirection(req.body.direction);
    const day = date(req.body.date);
    const slotTime = time(req.body.time);
    const action = req.body.action;
    if (!['add', 'remove', 'replace'].includes(action)) reject(400, 'აირჩიეთ მძღოლის ცვლილება.', 'VALIDATION');
    const expectedRevision = text(req.body.expectedRevision, 'რეისის ვერსია', 64, 64);
    if (!/^[a-f0-9]{64}$/.test(expectedRevision)) reject(400, 'რეისის ვერსია არასწორია.', 'VALIDATION');
    let removeKey: string | undefined;
    if (action === 'remove' || action === 'replace') {
      removeKey = text(req.body.removeKey, 'მძღოლი', 1, 100);
      if (!/^roster:[1-9]\d*$/.test(removeKey) && !/^temporary:[a-f0-9-]{36}$/.test(removeKey)) reject(400, 'მძღოლის არჩევანი არასწორია.', 'VALIDATION');
    } else if (req.body.removeKey !== undefined) reject(400, 'მძღოლის არჩევანი არასწორია.', 'VALIDATION');
    let rosterIds: number[] = [];
    let temporary: { name: string; capacity: number } | undefined;
    if (req.body.driverIds !== undefined) {
      const ids = req.body.driverIds;
      if (action !== 'add' || req.body.driver !== undefined || !Array.isArray(ids) || !ids.length) reject(400, 'აირჩიეთ დასამატებელი მძღოლები.', 'VALIDATION');
      rosterIds = ids.map(numberId);
      if (new Set(rosterIds).size !== rosterIds.length) reject(400, 'ერთი მძღოლი რამდენჯერმე ვერ დაემატება.', 'VALIDATION');
    } else if (action === 'add' || action === 'replace') {
      const choice = req.body.driver;
      if (!choice || typeof choice !== 'object' || Array.isArray(choice)) reject(400, 'აირჩიეთ მძღოლი.', 'VALIDATION');
      if (choice.kind === 'roster') rosterIds = [numberId(choice.id)];
      else if (choice.kind === 'temporary') temporary = { name: text(choice.name, 'მძღოლის სახელი', 1, 100), capacity: seatCount(choice.capacity, 8) };
      else reject(400, 'აირჩიეთ მძღოლი.', 'VALIDATION');
    } else if (req.body.driver !== undefined) reject(400, 'მძღოლის არჩევანი არასწორია.', 'VALIDATION');
    const result = await transaction(async () => {
      await activeSlot(d, day, slotTime);
      const effective = (await configuredTimes(d, day)).effective;
      const current = await readTripCapacity(db, day, slotTime, effective);
      if (current.revision !== expectedRevision) reject(409, 'მძღოლების განრიგი შეიცვალა. განაახლეთ სია და სცადეთ ხელახლა.', 'TRIP_CHANGED');
      const removed = removeKey ? current.drivers.find(driver => driver.key === removeKey) : undefined;
      if (removed?.reservedBookingId) reject(409, 'მანქანა მთლიანად დაჯავშნილია. ჯერ შეცვალეთ ჯავშანი.', 'VEHICLE_RESERVED');
      if (removeKey && !removed) reject(409, 'მძღოლი ამ რეისზე აღარ არის დანიშნული. განაახლეთ სია.', 'TRIP_CHANGED');
      const available = new Map(current.availableDrivers.map(driver => [driver.id, driver]));
      for (const id of rosterIds) {
        const driver = available.get(id);
        if (!driver) {
          const exists = await db.prepare('SELECT id FROM drivers WHERE id=? AND deleted_at IS NULL').get(id);
          if (!exists) reject(404, 'მძღოლი ვერ მოიძებნა.', 'NOT_FOUND');
          reject(409, 'მძღოლმა ამ დღეს უარი თქვა. ჯერ შეცვალეთ მისი დღის სტატუსი.', 'DRIVER_DECLINED');
        }
        if (driver.assignedTimes?.includes(slotTime)) reject(409, 'მძღოლი ამ რეისზე უკვე დანიშნულია.', 'DRIVER_ALREADY_ASSIGNED');
      }
      const timestamp = now().toISOString();
      if (removed?.driverId !== null && removed?.driverId !== undefined) await removeDriverTripAssignment(db, removed.driverId, day, slotTime, timestamp);
      else if (removed) await db.prepare('UPDATE temporary_trip_drivers SET removed_at=? WHERE id=? AND direction=? AND date=? AND time=? AND removed_at IS NULL')
        .run(timestamp, removed.key.slice('temporary:'.length), d, day, slotTime);
      const addedKeys: string[] = [];
      for (const id of rosterIds) {
        await addDriverTripAssignment(db, id, day, slotTime, timestamp);
        addedKeys.push(`roster:${id}`);
      }
      if (temporary) {
        const id = randomUUID();
        const last = await db.prepare('SELECT COALESCE(MAX(sort_order),0) AS last FROM temporary_trip_drivers WHERE direction=? AND date=? AND time=?').get(d, day, slotTime);
        await db.prepare('INSERT INTO temporary_trip_drivers(id,direction,date,time,name,capacity,sort_order,created_at) VALUES (?,?,?,?,?,?,?,?)')
          .run(id, d, day, slotTime, temporary.name, temporary.capacity, (last?.last ?? 0) + 1, timestamp);
        addedKeys.push(`temporary:${id}`);
      }
      await protectWholeCars(day);
      const additions = addedKeys.length > 1 ? { addedKeys } : { addedKey: addedKeys[0] };
      await audit(`trip.driver.${action}`, req.employee, undefined, { direction: d, date: day, time: slotTime, removeKey, ...additions });
      return readTripCapacity(db, day, slotTime, effective);
    });
    res.status(action === 'add' ? 201 : 200).json(result);
  });
  app.patch('/api/admin/drivers/:id/phone', async (req: ContextRequest, res) => {
    if (!Object.hasOwn(req.body, 'phone') || Object.keys(req.body).some(key => key !== 'phone')) reject(400, 'მოთხოვნის მონაცემები არასწორია.', 'VALIDATION');
    try {
      res.json(await setDriverPhone(db, { driverId: numberId(req.params.id), phone: req.body.phone, employeeId: req.employee!.id, now }));
    } catch (error) {
      if (error instanceof DriverAccountError) reject(error.status, error.message, error.code);
      throw error;
    }
  });
  app.patch('/api/admin/drivers/:id/day', async (req: ContextRequest, res) => {
    const d = driverDirection(req.body.direction);
    const day = date(req.body.date);
    const id = numberId(req.params.id);
    const hasDeclined = Object.hasOwn(req.body, 'declined');
    if (Object.hasOwn(req.body, 'assignment')) reject(400, 'მძღოლი რეისზე ჯავშნების გვერდიდან დანიშნეთ.', 'VALIDATION');
    if (!hasDeclined || typeof req.body.declined !== 'boolean') reject(400, 'მძღოლის სტატუსი არასწორია.', 'VALIDATION');
    const result = await transaction(async () => {
      if (!await db.prepare('SELECT id FROM drivers WHERE id=? AND deleted_at IS NULL').get(id)) reject(404, 'მძღოლი ვერ მოიძებნა.', 'NOT_FOUND');
      const effective = (await configuredTimes(d, day)).effective;
      await db.prepare(`INSERT INTO driver_day_overrides(driver_id,date,declined,assignment_mode,manual_time,updated_at) VALUES (?,?,?,'manual',NULL,?)
        ON CONFLICT(driver_id,date) DO UPDATE SET declined=excluded.declined,updated_at=excluded.updated_at`)
        .run(id, day, Number(req.body.declined), now().toISOString());
      await protectWholeCars(day);
      await audit('driver.day', req.employee, undefined, { driverId: id, direction: d, date: day, declined: req.body.declined });
      return readDriverSchedule(db, day, effective);
    });
    res.json(result);
  });
  app.put('/api/admin/schedule/base', async (req: ContextRequest, res) => {
    const d = direction(req.body.direction);
    const list = times(req.body.times);
    await transaction(async () => {
      const reservedDays = d === DRIVER_DIRECTION ? await db.prepare(`SELECT DISTINCT assigned_date AS date FROM bookings
        WHERE direction=? AND booking_type='whole_car' AND status='confirmed' AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM date_schedule WHERE date_schedule.direction=bookings.direction AND date_schedule.date=bookings.assigned_date)`)
        .all(d) : [];
      (await db.prepare('UPDATE base_schedule SET times=? WHERE direction=?').run(JSON.stringify(list), d));
      for (const row of reservedDays) await protectWholeCars(row.date);
      (await audit('schedule.base', req.employee, undefined, { direction: d, times: list }));
    });
    res.json({ ok: true });
  });
  app.put('/api/admin/schedule/date', async (req: ContextRequest, res) => {
    const d = direction(req.body.direction);
    const day = date(req.body.date);
    const list = times(req.body.times);
    await transaction(async () => {
      (await db.prepare('INSERT INTO date_schedule(direction,date,times) VALUES (?,?,?) ON CONFLICT(direction,date) DO UPDATE SET times=excluded.times').run(d, day, JSON.stringify(list)));
      if (d === DRIVER_DIRECTION) await protectWholeCars(day);
      (await audit('schedule.date', req.employee, undefined, { direction: d, date: day, times: list }));
    });
    res.json({ ok: true });
  });
  app.delete('/api/admin/schedule/date', async (req: ContextRequest, res) => {
    const d = direction(req.query.direction);
    const day = date(req.query.date);
    await transaction(async () => {
      (await db.prepare('DELETE FROM date_schedule WHERE direction=? AND date=?').run(d, day));
      if (d === DRIVER_DIRECTION) await protectWholeCars(day);
      (await audit('schedule.reset', req.employee, undefined, { direction: d, date: day }));
    });
    res.json({ ok: true });
  });
  app.get('/api/admin/stops', async (_req, res) => { res.json({ stops: ((await db.prepare('SELECT * FROM stops ORDER BY id').all()) as Row[]).map(stop) }); });
  app.post('/api/admin/stops', async (req: ContextRequest, res) => {
    const name = text(req.body.name, 'გაჩერების სახელი', 2, 150);
    const address = text(req.body.address, 'მისამართი', 3, 500);
    const result = await transaction(async () => {
      const created = (await db.prepare('INSERT INTO stops(name,address) VALUES (?,?)').run(name, address));
      const id = Number(created.lastInsertRowid);
      (await audit('stop.create', req.employee, undefined, { stopId: id }));
      return stop((await db.prepare('SELECT * FROM stops WHERE id=?').get(id)) as Row);
    });
    res.status(201).json(result);
  });
  app.patch('/api/admin/stops/:id', async (req: ContextRequest, res) => {
    const id = numberId(req.params.id);
    const result = await transaction(async () => {
      const row = (await db.prepare('SELECT * FROM stops WHERE id=?').get(id)) as Row | undefined;
      if (!row) reject(404, 'გაჩერება ვერ მოიძებნა.', 'NOT_FOUND');
      const name = text(req.body.name ?? row.name, 'გაჩერების სახელი', 2, 150);
      const address = text(req.body.address ?? row.address, 'მისამართი', 3, 500);
      if (req.body.active !== undefined && typeof req.body.active !== 'boolean') reject(400, 'არასწორი აქტიურობის მნიშვნელობა.', 'VALIDATION');
      const active = req.body.active === undefined ? row.active : Number(req.body.active);
      (await db.prepare('UPDATE stops SET name=?,address=?,active=? WHERE id=?').run(name, address, active, id));
      (await audit('stop.edit', req.employee, undefined, { stopId: id, fields: Object.keys(req.body) }));
      return stop((await db.prepare('SELECT * FROM stops WHERE id=?').get(id)) as Row);
    });
    res.json(result);
  });
  app.get('/api/admin/settings', async (_req, res) => { res.json((await settings())); });
  app.put('/api/admin/settings', async (req: ContextRequest, res) => {
    const name = text(req.body.didubeName, 'დიდუბის ადგილის სახელი', 2, 150);
    const address = text(req.body.didubeAddress, 'დიდუბის მისამართი', 3, 500);
    await transaction(async () => {
      (await db.prepare('UPDATE settings SET value=? WHERE key=?').run(name, 'didubeName'));
      (await db.prepare('UPDATE settings SET value=? WHERE key=?').run(address, 'didubeAddress'));
      (await audit('settings.edit', req.employee));
    });
    res.json((await settings()));
  });
  app.get('/api/admin/push/broadcast', async (_req, res) => {
    res.json(await readPushBroadcastSummary(db));
  });
  app.post('/api/admin/push/broadcast', rateLimit('admin-push-broadcast', 20, 15 * 60 * 1_000), async (req: ContextRequest, res) => {
    const title = text(req.body?.title, 'შეტყობინების სათაური', 2, 100);
    const body = text(req.body?.body, 'შეტყობინების ტექსტი', 2, 500);
    const result = await sendPushBroadcast(db, { title, body, employeeId: req.employee!.id, now: now() }, options.deliverBroadcast);
    await audit('push.broadcast', req.employee, undefined, {
      broadcastId: result.id, totalDevices: result.totalDevices, sentCount: result.sentCount, failedCount: result.failedCount, removedCount: result.removedCount,
    });
    const summary = await readPushBroadcastSummary(db);
    res.status(201).json({ broadcast: result, ...summary });
  });
  app.get('/api/admin/sms/summary', async (_req, res) => {
    res.json(await readSmsBroadcastSummary(db, now(), options.fetchSmsBalance ?? fetchSenderGeBalance));
  });
  app.put('/api/admin/sms/config', rateLimit('admin-sms-config', 30, 15 * 60 * 1_000), async (req: ContextRequest, res) => {
    const apiKey = text(req.body?.apiKey, 'Sender.ge API გასაღები', 12, 128);
    if (!/^[a-zA-Z0-9_-]+$/.test(apiKey)) reject(400, 'API გასაღების ფორმატი არასწორია.', 'VALIDATION');
    await saveSmsApiKey(db, apiKey);
    await audit('sms.config', req.employee);
    res.json(await readSmsBroadcastSummary(db, now(), options.fetchSmsBalance ?? fetchSenderGeBalance));
  });
  app.post('/api/admin/sms/test', rateLimit('admin-sms-test', 30, 15 * 60 * 1_000), async (req: ContextRequest, res) => {
    const apiKey = await readSmsApiKey(db);
    if (!apiKey) reject(400, 'ჯერ შეიყვანეთ და შეინახეთ Sender.ge API გასაღები.', 'SMS_NOT_CONFIGURED');
    const target = normalizeGeorgianMobile9(req.body?.phone);
    if (!target) reject(400, 'მიუთითეთ სწორი ქართული მობილური ნომერი (მაგ. 579 53 53 20).', 'VALIDATION');
    const content = text(req.body?.content, 'SMS ტექსტი', 2, 500);
    const smsno: 1 | 2 = Number(req.body?.smsno) === 1 ? 1 : 2;
    const deliver = options.deliverSms ?? sendSenderGeSms;
    const outcome = await deliver(apiKey, { phone: target, content, smsno });
    if (!outcome.ok) reject(502, `SMS ვერ გაიგზავნა: ${outcome.error}`, 'SMS_SEND_FAILED');
    await audit('sms.test', req.employee, undefined, { phone: target, smsno, qnt: outcome.qnt, messageId: outcome.messageId });
    const balance = await (options.fetchSmsBalance ?? fetchSenderGeBalance)(apiKey);
    res.json({ ok: true, phone: target, messageId: outcome.messageId, qnt: outcome.qnt, balance });
  });
  app.post('/api/admin/sms/campaigns', rateLimit('admin-sms-campaign', 20, 15 * 60 * 1_000), async (req: ContextRequest, res) => {
    const apiKey = await readSmsApiKey(db);
    if (!apiKey) reject(400, 'ჯერ შეიყვანეთ და შეინახეთ Sender.ge API გასაღები.', 'SMS_NOT_CONFIGURED');
    const content = text(req.body?.content, 'SMS ტექსტი', 2, 500);
    const smsno: 1 | 2 = Number(req.body?.smsno) === 1 ? 1 : 2;
    const rawAudience = req.body?.audience;
    const audience: SmsAudience = rawAudience === 'ordered' || rawAudience === 'recent30' ? rawAudience : 'all';
    try {
      const campaign = await createSmsCampaign(db, { content, smsno, audience, employeeId: req.employee!.id, now: now() });
      await audit('sms.campaign.create', req.employee, undefined, { campaignId: campaign.id, audience, smsno, totalRecipients: campaign.totalRecipients });
      const summary = await readSmsBroadcastSummary(db, now(), options.fetchSmsBalance ?? fetchSenderGeBalance);
      res.status(201).json({ campaign, ...summary });
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'NO_RECIPIENTS') reject(400, 'არჩეულ ჯგუფში გასაგზავნი ნომერი ვერ მოიძებნა.', 'NO_RECIPIENTS');
      throw cause;
    }
  });
  app.post('/api/admin/sms/campaigns/:id/step', async (req: ContextRequest, res) => {
    const id = numberId(req.params.id);
    const batchSize = req.body?.batchSize === undefined ? 40 : Number(req.body.batchSize);
    if (!Number.isFinite(batchSize) || batchSize < 1 || batchSize > 100) reject(400, 'პარტიის ზომა არასწორია.', 'VALIDATION');
    try {
      const result = await stepSmsCampaign(db, id, { batchSize, concurrency: 10, now: now() }, options.deliverSms ?? sendSenderGeSms);
      if (result.campaign.status === 'completed' || result.stoppedReason === 'insufficient_balance') {
        await audit('sms.campaign.update', req.employee, undefined, {
          campaignId: result.campaign.id, status: result.campaign.status,
          sentCount: result.campaign.sentCount, failedCount: result.campaign.failedCount, smsUnits: result.campaign.smsUnits,
        });
      }
      res.json(result);
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'NOT_FOUND') reject(404, 'კამპანია ვერ მოიძებნა.', 'NOT_FOUND');
      if (cause instanceof Error && cause.message === 'NOT_CONFIGURED') reject(400, 'Sender.ge API გასაღები არ არის მითითებული.', 'SMS_NOT_CONFIGURED');
      throw cause;
    }
  });
  app.post('/api/admin/sms/campaigns/:id/pause', async (req: ContextRequest, res) => {
    const id = numberId(req.params.id);
    try {
      const campaign = await pauseSmsCampaign(db, id, now());
      res.json({ campaign });
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'NOT_FOUND') reject(404, 'კამპანია ვერ მოიძებნა.', 'NOT_FOUND');
      throw cause;
    }
  });
  app.get('/api/admin/passengers/profile', async (req, res) => {
    res.json({ profile: await profile(phone(req.query.phone)) });
  });
  app.get('/api/admin/passengers', async (req, res) => {
    let passengers = await listPassengers(db, now());
    if (req.query.search) {
      const search = text(req.query.search, 'ძიება', 1, 100).toLocaleLowerCase('ka-GE');
      const canonicalSearch = normalizePhone(search);
      const phoneSearch = canonicalSearch ?? search.replace(/\D/g, '');
      passengers = passengers.filter(passenger => passenger.name.toLocaleLowerCase('ka-GE').includes(search)
        || passenger.address.toLocaleLowerCase('ka-GE').includes(search)
        || Boolean(phoneSearch && (canonicalSearch ? passenger.phone === canonicalSearch : passenger.phone.includes(phoneSearch))));
    }
    res.json({ passengers });
  });
  app.get('/api/admin/passengers/:phone', async (req, res) => {
    const canonical = phone(req.params.phone);
    const rows = await passengerBookings(db, canonical);
    if (!rows.length) reject(404, 'მგზავრი ვერ მოიძებნა.', 'NOT_FOUND');
    const [passengerProfile, stops] = await Promise.all([profile(canonical), db.prepare('SELECT id,name,address,active FROM stops').all()]);
    res.json({ passenger: passengerSummary(rows, passengerProfile, stops), profile: passengerProfile, bookings: rows.sort(comparePassengerTrips).map(booking) });
  });
  app.get('/api/admin/analytics', async (req, res) => {
    const from = req.query.from ? date(req.query.from) : '0001-01-01';
    const to = req.query.to ? date(req.query.to) : '9999-12-31';
    if (from > to) reject(400, 'პერიოდის დასაწყისი უნდა იყოს დასასრულამდე.', 'VALIDATION');
    const rows = (await db.prepare('SELECT * FROM bookings WHERE COALESCE(assigned_date,requested_date) BETWEEN ? AND ?').all(from, to)) as Row[];
    const active = rows.filter(row => !row.deleted_at);
    const days = new Map<string, { date: string; orders: number; seats: number }>();
    for (const row of active) {
      const day = row.assigned_date ?? row.requested_date;
      const item = days.get(day) ?? { date: day, orders: 0, seats: 0 };
      item.orders++; item.seats += row.seats;
      days.set(day, item);
    }
    const output: Analytics = {
      totals: { incoming: active.filter(row => row.status === 'waiting').length, confirmed: active.filter(row => row.status === 'confirmed').length, deleted: rows.filter(row => row.deleted_at).length, seats: active.reduce((total, row) => total + row.seats, 0) },
      directions: DIRECTIONS.map(d => ({ direction: d, orders: active.filter(row => row.direction === d).length, seats: active.filter(row => row.direction === d).reduce((total, row) => total + row.seats, 0) })),
      days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    };
    res.json(output);
  });
  app.get('/api/admin/staff', async (_req, res) => { res.json({ users: ((await db.prepare('SELECT id,login,name FROM users ORDER BY id').all()) as Row[]).map(user) }); });
  app.post('/api/admin/staff', async (req: ContextRequest, res, next) => {
    try {
      const username = login(req.body.login);
      const name = text(req.body.name, 'სახელი', 2, 100);
      if ((await db.prepare('SELECT id FROM users WHERE login=?').get(username))) reject(409, 'მომხმარებლის სახელი უკვე გამოყენებულია.', 'LOGIN_TAKEN');
      const hash = await passwordHash(password(req.body.password));
      const result = await transaction(async () => {
        if ((await db.prepare('SELECT id FROM users WHERE login=?').get(username))) reject(409, 'მომხმარებლის სახელი უკვე გამოყენებულია.', 'LOGIN_TAKEN');
        const created = (await db.prepare('INSERT INTO users(login,name,password_hash,created_at) VALUES (?,?,?,?)').run(username, name, hash, now().toISOString()));
        (await audit('staff.create', req.employee, undefined, { userId: Number(created.lastInsertRowid) }));
        return user((await db.prepare('SELECT id,login,name FROM users WHERE id=?').get(Number(created.lastInsertRowid))) as Row);
      });
      res.status(201).json(result);
    } catch (error) { next(error); }
  });
  app.use('/api', async (_req, res) => { res.status(404).json({ error: 'მისამართი ვერ მოიძებნა.', code: 'NOT_FOUND' }); });
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof HttpError) { res.status(error.status).json({ error: error.message, ...(error.code ? { code: error.code } : {}) }); return; }
    if (error instanceof SyntaxError && 'body' in error) { res.status(400).json({ error: 'მოთხოვნის მონაცემები არასწორია.', code: 'VALIDATION' }); return; }
    if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') { res.status(413).json({ error: 'მოთხოვნა ზედმეტად დიდია.', code: 'VALIDATION' }); return; }
    console.error('API error:', error instanceof Error ? error.name : 'UnknownError');
    res.status(500).json({ error: 'სერვერის შეცდომა. სცადეთ ხელახლა.', code: 'INTERNAL' });
  });
  // Existing local installations receive one trusted-history backfill. Future writes update profiles
  // in the same transaction as the operator's confirmed booking; public waiting requests never do.
  try { await transaction(async () => {
    if (await db.prepare("SELECT value FROM settings WHERE key='passengerProfilesBackfilled'").get()) return;
    const existing = await db.prepare('SELECT * FROM bookings ORDER BY updated_at,id').all();
    for (const row of existing) {
      try {
        const canonical = phone(row.phone);
        await saveProfile({ ...row, phone: canonical });
      } catch (error) { if (!(error instanceof HttpError)) throw error; }
    }
    await db.prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO NOTHING').run('passengerProfilesBackfilled', '1');
  });
    if (!(options.deferPhoneMigration ?? process.env.PHONE_MIGRATION_DEFERRED === '1')) await migratePhoneStorage(db);
    await migratePickupMemory(db);
    await migratePassengerAddresses(db);
  } catch (error) {
    await db.close().catch(() => {});
    throw error;
  }
  return { app, db, close: () => db.close() };
}
