import { Platform } from 'react-native';
import { PUBLIC_BOOKING_OFFICE_PHONE } from '../../shared/public-booking';
import { formatPhone } from '../../shared/phone';

export const office = 'tel:+995' + PUBLIC_BOOKING_OFFICE_PHONE;
export const officeLabel = formatPhone(PUBLIC_BOOKING_OFFICE_PHONE);
export type DayWindow = { today: string; tomorrow: string; tomorrowMaxTime: string; serverNow: string };
export type Service = 'passenger' | 'whole_car' | 'parcel';
export type Order = {
  direction: 'gori-tbilisi';
  requestedDate: string;
  requestedTime: string;
  seats: number;
  bookingType: Service;
  luggage: boolean;
  dog: boolean;
  phone: string;
  goriAddress: string;
};
export type Booking = Omit<Order, 'requestedTime' | 'requestedDate' | 'direction'> & {
  id: number;
  date: string;
  time: string;
  direction: string;
  pickupStopName: string | null;
  didubeName: string;
  didubeAddress: string;
  status: 'waiting' | 'confirmed' | 'cancelled';
  staffDecision?: 'rejected';
};
export type Snapshot = {
  booking: Booking;
  serverNow: string;
  cancellation: { allowed: boolean; reason: string | null; deadline: string | null };
};
export type Receipt = { id: number; token: string };
export type Attempt = { key: string; body: Order };
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}
export const offline = 'კავშირი ვერ დამყარდა. შეამოწმეთ ინტერნეტი და სცადეთ ხელახლა.';
export const explain = (e: unknown) => (e instanceof ApiError ? e.message : offline);
const rawConfiguredSite = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
const configuredSite =
  Platform.OS === 'web' && rawConfiguredSite === 'http://10.0.2.2:3000' ? 'https://green-taxi.ge' : rawConfiguredSite;
export const site = configuredSite || (Platform.OS === 'web' ? location.origin : 'https://green-taxi.ge');
export const livePreview =
  process.env.EXPO_PUBLIC_SCHEDULE_PREVIEW === '1' ||
  (Platform.OS === 'web' && site === 'http://127.0.0.1:3195');
const base = site + '/api';
export function privateReceipt(input: string): Receipt | null {
  const value = input.trim();
  const path = value.startsWith(site + '/') ? value.slice(site.length) : value;
  const matched = /^\/booking\/([1-9]\d{0,9})#(gtbooking_[A-Za-z0-9_-]{43})$/.exec(path);
  if (!matched || Number(matched[1]) > 2147483647) return null;
  return { id: Number(matched[1]), token: matched[2] };
}
function destination(name: string, address: string) {
  // The existing server can return seed labels until the operator sets the terminal.
  const unset = (value: string) => !value?.trim() || /სატესტო|ადმინისტრატორმა უნდა დააზუსტოს/.test(value);
  return [unset(name) ? 'დიდუბე' : name, unset(address) ? '' : address].filter(Boolean).join(' · ');
}
export function stops(b: Booking) {
  const terminal = destination(b.didubeName, b.didubeAddress);
  return b.direction === 'gori-tbilisi'
    ? [b.goriAddress, terminal]
    : [b.pickupStopName || 'თბილისი', b.goriAddress];
}

async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  // Keep the simulator preview read-only, including background tasks and private links.
  if (livePreview) {
    const schedule =
      path === '/public/config' ||
      /^\/public\/slots\?direction=gori-tbilisi&date=\d{4}-\d{2}-\d{2}$/.test(path);
    if (method !== 'GET' || !schedule) throw new ApiError('მხოლოდ განრიგის ნახვაა შესაძლებელი.', 403);
  }
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 15000);
  try {
    const response = await fetch(base + path, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      signal: abort.signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok)
      throw new ApiError(typeof data?.error === 'string' ? data.error : offline, response.status, data?.code);
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

export type SlotInfo = {
  time: string;
  active: boolean;
  totalSeats?: number;
  freeSeats?: number;
  freeWholeCars?: number;
};
type PublicConfig = {
  bookingWindow: DayWindow;
  didubeName: string;
  didubeAddress: string;
};
let cachedConfig: { data: PublicConfig; at: number } | null = null;
const cachedSlots = new Map<string, { slots: SlotInfo[]; window: DayWindow; at: number }>();

async function loadConfig(force = false): Promise<PublicConfig> {
  if (!force && cachedConfig && performance.now() - cachedConfig.at < 45_000) return cachedConfig.data;
  const data = await request<PublicConfig>('/public/config');
  cachedConfig = { data, at: performance.now() };
  return data;
}

async function loadSlots(date: string, force = false) {
  const hit = cachedSlots.get(date);
  if (!force && hit && performance.now() - hit.at < 20_000) return hit;
  const { slots, bookingWindow: window } = await request<{
    slots: SlotInfo[];
    bookingWindow: DayWindow;
  }>('/public/slots?direction=gori-tbilisi&date=' + encodeURIComponent(date));
  const entry = { slots, window, at: performance.now() };
  cachedSlots.set(date, entry);
  return entry;
}

export async function departures(chosen: string, force = false) {
  const { bookingWindow: w, didubeName, didubeAddress } = await loadConfig(force);
  const date = chosen === w.tomorrow ? chosen : w.today;
  const other = date === w.today ? w.tomorrow : w.today;
  // Prefetch the sibling day in parallel so toggling Today <-> Tomorrow is instant.
  void loadSlots(other, false).catch(() => {});
  const { slots, window } = await loadSlots(date, force);
  const now = Date.parse(window.serverNow);
  if (!Number.isFinite(now) || (date !== window.today && date !== window.tomorrow))
    throw new Error('Invalid booking window');
  const open = slots.filter(
    (s) =>
      s.active &&
      !(s.totalSeats && s.totalSeats > 0 && s.freeSeats !== undefined && s.freeSeats <= 0) &&
      Date.parse(date + 'T' + s.time + ':00+04:00') > now &&
      (date === window.today || s.time <= window.tomorrowMaxTime),
  );
  return {
    window,
    date,
    terminal: destination(didubeName, didubeAddress),
    slots: open,
    times: open.map((s) => s.time),
    at: performance.now(),
  };
}

export async function createOrder(attempt: Attempt): Promise<Receipt> {
  const { id, managementUrl } = await request<{ id: number; managementUrl: string }>(
    '/bookings',
    'POST',
    attempt.body,
    { 'Idempotency-Key': attempt.key },
  );
  const link = privateReceipt(managementUrl);
  if (!link || link.id !== id) throw new Error('Invalid receipt');
  return link;
}
const owner = (r: Receipt) => ({ Authorization: 'Bearer ' + r.token });
export async function readOrder(r: Receipt, cancel = false) {
  const data = await request<Snapshot>(
    '/public/bookings/' + r.id + (cancel ? '/cancel' : ''),
    cancel ? 'POST' : 'GET',
    cancel ? {} : undefined,
    owner(r),
  );
  if (
    data.booking.id !== r.id ||
    !['waiting', 'confirmed', 'cancelled'].includes(data.booking.status) ||
    typeof data.cancellation.allowed !== 'boolean' ||
    !Number.isFinite(Date.parse(data.serverNow))
  )
    throw new Error('Invalid booking');
  return data;
}
export const subscribe = (r: Receipt, token: string, previousToken: string | null) =>
  request('/public/bookings/' + r.id + '/native-push', 'PUT', { token, previousToken }, owner(r));
export const unsubscribe = (r: Receipt, token: string) =>
  request('/public/bookings/' + r.id + '/native-push', 'DELETE', { token }, owner(r));
export const registerDevice = (token: string, previousToken: string | null, platform: string, locale: string) =>
  request('/public/push-devices', 'PUT', { token, previousToken, platform, locale });
export const unregisterDevice = (token: string) =>
  request('/public/push-devices', 'DELETE', { token });
