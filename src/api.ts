export type Direction = 'gori-tbilisi' | 'tbilisi-gori';
export const directions: Record<Direction, string> = {
  'gori-tbilisi': 'გორი → თბილისი',
  'tbilisi-gori': 'თბილისი → გორი',
};
export type User = { id: number; login: string; name: string };
export type Stop = { id: number; name: string; address: string; active: boolean };
export type { PublicBookingWindow } from '../shared/public-booking';
import type { PublicBookingWindow } from '../shared/public-booking';
export type PublicConfig = { stops: Stop[]; didubeName: string; didubeAddress: string; bookingWindow?: PublicBookingWindow };
export type Slot = {
  time: string;
  active: boolean;
  bookingCount: number;
  seatCount: number;
  totalSeats?: number;
  freeSeats?: number;
  freeWholeCars?: number;
};
export type PushBroadcastRecord = {
  id: number;
  title: string;
  body: string;
  sentCount: number;
  failedCount: number;
  removedCount: number;
  createdAt: string;
  createdByName: string | null;
};
export type PushBroadcastSummary = {
  deviceCount: number;
  recent: PushBroadcastRecord[];
};
export type SmsAudience = 'all' | 'ordered' | 'recent30';
export type SmsCampaignStatus = 'pending' | 'sending' | 'paused' | 'completed' | 'failed';
export type SmsBalance = { balance: number; overdraft: number; overdue: number };
export type SmsAudienceCounts = {
  totalRecords: number;
  all: number;
  ordered: number;
  recent30: number;
  excluded: { testOrFake: number; foreign: number; landline: number; invalid: number };
};
export type SmsBroadcastRecord = {
  id: number;
  content: string;
  smsno: 1 | 2;
  audience: SmsAudience;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  pendingCount: number;
  smsUnits: number;
  status: SmsCampaignStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  createdByName: string | null;
};
export type SmsBroadcastSummary = {
  configured: boolean;
  maskedKey: string | null;
  balance: SmsBalance | null;
  counts: SmsAudienceCounts;
  recent: SmsBroadcastRecord[];
};
export type PublicSlots = { slots: Slot[]; bookingWindow: PublicBookingWindow };
export type PublicBookingManagement = {
  booking: {
    id: number; phone: string; direction: Direction; bookingType: BookingType; seats: number;
    luggage: boolean; dog: boolean; goriAddress: string; pickupStopName: string | null;
    didubeName: string; didubeAddress: string; date: string; time: string;
    status: 'waiting' | 'confirmed' | 'cancelled'; staffDecision?: 'rejected';
  };
  cancellation: { allowed: boolean; reason: 'ALREADY_CANCELLED' | 'DEPARTURE_TOO_CLOSE' | null; deadline: string | null };
  serverNow: string;
  officePhone: string;
};
export type SeatPreference = 'front' | 'back' | 'middle';
export type BookingType = 'passenger' | 'parcel' | 'whole_car';
export type DriverIdentity = { id: number; name: string; login: string; phone: string | null; capacity: number };
export type DriverDayStatus = { date: string; working: boolean; assignedTime: string | null; assignedTimes?: string[]; activeAssignedTimes?: string[]; assignmentActive: boolean };
export type DriverBooking = {
  id: number; name: string; phone: string; direction: Direction; seats: number; bookingType: BookingType;
  callerPhone?: string | null;
  travelGroupId?: string | null; travelGroupOrder?: number | null;
  luggage: boolean; dog: boolean; seatPreference: SeatPreference | null; goriAddress: string; pickupStopName: string | null;
  didubeName: string; didubeAddress: string; date: string; time: string;
};
export type DriverSession = { driver: DriverIdentity | null; today: string; tomorrow: string };
export type DriverDashboard = {
  driver: DriverIdentity; today: string; tomorrow: string; days: DriverDayStatus[]; date: string;
  bookings: DriverBooking[]; bookingScope: 'assigned' | 'trip' | 'mixed';
  trip: { direction: Direction; time: string; active: boolean } | null;
  trips?: { direction: Direction; time: string; active: boolean }[];
};
export type Booking = {
  source?: 'public' | 'employee' | 'android';
  bookingType?: BookingType; assignedVehicleKey?: string | null; assignedVehicleName?: string | null;
  id: number; name: string; phone: string; seats: number; direction: Direction;
  callerPhone?: string | null; luggage?: boolean; dog?: boolean; seatPreference?: SeatPreference | null;
  travelGroupId?: string | null; travelGroupOrder?: number | null;
  goriAddress: string; pickupStopId: number | null; pickupStopName: string | null;
  didubeName: string; didubeAddress: string;
  requestedDate: string; requestedTime: string; assignedDate: string | null;
  assignedTime: string | null; status: 'waiting' | 'confirmed';
  deletedAt: string | null; cancelledByPassenger?: boolean; createdAt: string; updatedAt: string;
};
export type PassengerCancellationAlert = {
  cancelId: number;
  bookingId: number;
  name: string;
  phone: string;
  direction: Direction;
  date: string;
  time: string;
  seats: number;
  bookingType: BookingType;
  goriAddress: string;
  pickupStopName: string | null;
  previousStatus: 'waiting' | 'confirmed';
  cancelledAt: string;
};
export type Schedule = { direction: Direction; date: string; baseTimes: string[]; overrideTimes: string[] | null; slots: Slot[] };
export type DriverDay = {
  id: number; name: string; phone?: string | null; capacity: number; revision?: number; order: number; queuePosition: number;
  declined: boolean; assignmentMode: 'auto' | 'manual';
  automaticTime: string | null; assignedTime: string | null; assignedTimes?: string[]; assignmentActive: boolean;
};
export type DriverSchedule = {
  direction: 'gori-tbilisi'; date: string; anchorDate: string; firstDriverId: number | null;
  times: string[]; drivers: DriverDay[];
};
export type TripDriver = {
  key: string; driverId: number | null; kind: 'roster' | 'temporary'; name: string;
  reservedBookingId?: number | null; capacity: number; filledSeats: number; freeSeats: number; active: boolean;
};
export type TripCapacity = {
  direction: 'gori-tbilisi'; date: string; time: string; active: boolean;
  bookingCount: number; bookedSeats: number; totalSeats: number; freeSeats: number;
  uncoveredSeats: number; revision: string; drivers: TripDriver[]; availableDrivers: DriverDay[];
};
export type TripDriverSelection = { kind: 'roster'; id: number } | { kind: 'temporary'; name: string; capacity: number };
export type WholeCarDriver = {
  key: string; driverId: number | null; kind: 'roster' | 'temporary'; name: string; capacity: number;
  queuePosition: number | null; assignedTime: string | null; assignedTimes?: string[]; declined: boolean; revision: string; reservedBookingId?: number;
};
export type WholeCarOptions = {
  direction: 'gori-tbilisi'; date: string; time: string; active: boolean; revision: string; drivers: WholeCarDriver[];
};
export type TripDriverMutation = {
  direction: 'gori-tbilisi'; date: string; time: string; expectedRevision: string;
  action: 'add' | 'remove' | 'replace'; removeKey?: string; driver?: TripDriverSelection; driverIds?: number[];
};
export type Passenger = {
  name: string; phone: string; address: string; addressCity: 'gori' | 'tbilisi' | null;
  orderCount: number; seats: number; latestDate: string;
};
export type SavedPassengerAddress = {
  city: 'gori' | 'tbilisi'; address: string; pickupStopId: number | null;
  pickupStopName: string | null; updatedAt: string;
};
export type PassengerProfile = {
  phone: string; name: string; goriAddress: string; goriPickupAddress: string;
  pickupStopId: number | null; pickupStopName: string | null; updatedAt: string;
  addresses?: SavedPassengerAddress[];
  departureTimes?: Partial<Record<Direction, string[]>>;
};
export type PassengerDetail = { passenger: Passenger; profile: PassengerProfile | null; bookings: Booking[] };
export type Analytics = {
  totals: { incoming: number; confirmed: number; deleted: number; seats: number };
  directions: { direction: Direction; orders: number; seats: number }[];
  days: { date: string; orders: number; seats: number }[];
};
export type CallDeviceHeartbeat = {
  receivedAt: string; appVersion: string; androidVersion: string; monitoring: boolean;
  pendingCount: number; oldestPendingAt: string | null; lastError: string | null;
};
export type CallDevice = {
  id: number; name: string; active: boolean; createdAt: string; lastSeenAt: string | null;
  heartbeat?: CallDeviceHeartbeat | null; connectionState?: 'online' | 'stale' | 'unknown' | 'disabled';
};
export type CallInquiry = {
  id: number; phone: string | null; occurredAt: string; durationSeconds: number;
  deviceName: string; createdAt: string; deletedAt: string | null; bookingId: number | null;
  phase: 'answered' | 'completed'; passengerProfile: PassengerProfile | null;
  callStatus?: 'ringing' | 'answered' | 'completed' | 'missed' | 'rejected';
  bookingPhone?: string | null;
};
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
}
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.', response.status, data.code);
  return data as T;
}
export function today(): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (type: string) => parts.find(part => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function addDays(date: string, count: number): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + count);
  return parsed.toISOString().slice(0, 10);
}
