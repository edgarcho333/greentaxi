import { BookingTypeFields, BookingTypeSummary, type BookingTypeValue } from './BookingTypeFields';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, History, Clock3, Loader2, Phone, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOff, Plus, Smartphone, X } from 'lucide-react';
import { ApiError, addDays, directions, request, today, type Booking, type CallInquiry, type Direction, type PassengerProfile, type PublicConfig, type Schedule } from '../../api';
import { callDisplayStatus, type CallDisplayStatus } from '../../../shared/call-liveness';
import { formatPhone, normalizePhone, phoneDialNumber } from '../../../shared/phone';
import SavedAddressPicker, { savedGoriAddresses } from './SavedAddressPicker';
import { BookingOptions, BookingOptionsSummary, type BookingOptionsValue } from './BookingOptions';
import './call-queue.css';

type Props = { scope: 'incoming' | 'deleted'; search: string; refresh: number; config: PublicConfig; onChange: () => void };
type Draft = BookingOptionsValue & BookingTypeValue & {
  id: string; phone: string; direction: Direction; goriPickupAddress: string; goriDestinationAddress: string;
  pickupStopId: string; date: string; time: string; seats: number;
  departureTimes: PassengerProfile['departureTimes']; timeSource: 'empty' | 'profile' | 'manual';
  dirty: { phone: boolean; pickup: boolean; destination: boolean; stop: boolean };
};
type ScheduleEntry = { schedule?: Schedule; loading: boolean; loadedAt: number; error?: string };
type ActiveBookingsEntry = { bookings?: Booking[]; loading: boolean; loadedAt: number; error?: string };
type CallsResponse = { calls: CallInquiry[]; total?: number; page?: number; pageSize?: number; serverNow?: string };
type CallsResult = CallsResponse & { context: string; requestedPage: number; clockOffset: number; retainedIds?: number[] };
type QueueCall = CallInquiry & { displayStatus: CallDisplayStatus };
type QueueFocus = { element: HTMLElement; selection?: { start: number; end: number; direction: 'forward' | 'backward' | 'none' } };
const callDate = (value: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tbilisi', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
const shortDate = (value: string) => value.split('-').reverse().slice(0, 2).join('/');
const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const preferredPhone = (call: CallInquiry) => call.bookingPhone ?? call.phone;
const profileFor = (call: CallInquiry) => preferredPhone(call) && call.passengerProfile && normalizePhone(preferredPhone(call)!) !== null && normalizePhone(preferredPhone(call)!) === normalizePhone(call.passengerProfile.phone) ? call.passengerProfile : null;
const scheduleKey = (direction: Direction, date: string) => `${direction}:${date}`;
const activeBookingsKey = (call: CallInquiry, draft: Draft) => `${normalizePhone(call.phone || '') || `hidden:${call.id}`}:${normalizePhone(draft.phone) || ''}`;
const futureTime = (date: string, time: string, now: number) => /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time) && new Date(`${date}T${time}:00+04:00`).getTime() > now;
const message = (cause: unknown) => cause instanceof Error ? cause.message : 'მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.';

function newDraft(call: CallInquiry): Draft {
  const profile = profileFor(call);
  return {
    id: 'first', phone: preferredPhone(call) ? formatPhone(preferredPhone(call)!) : '', direction: 'gori-tbilisi',
    goriPickupAddress: profile?.goriPickupAddress || '', goriDestinationAddress: profile?.goriAddress || '',
    pickupStopId: profile?.pickupStopId ? String(profile.pickupStopId) : '', date: today(), time: '', seats: 1,
    luggage: false, dog: false, seatPreference: null, bookingType: 'passenger', assignedVehicleKey: '',
    departureTimes: profile?.departureTimes, timeSource: 'empty',
    dirty: { phone: false, pickup: false, destination: false, stop: false },
  };
}
function additionalDraft(first: Draft): Draft {
  return {
    id: crypto.randomUUID(), phone: '', direction: first.direction, date: first.date, time: first.time,
    timeSource: first.time ? 'manual' : 'empty', seats: 1,
    goriPickupAddress: '', goriDestinationAddress: '', pickupStopId: '', departureTimes: undefined,
    luggage: false, dog: false, seatPreference: null, bookingType: 'passenger', assignedVehicleKey: '',
    dirty: { phone: true, pickup: false, destination: false, stop: false },
  };
}
function bookingInput(draft: Draft) {
  return {
    phone: normalizePhone(draft.phone), seats: draft.bookingType === 'parcel' ? 0 : draft.seats, bookingType: draft.bookingType, assignedVehicleKey: draft.assignedVehicleKey || null, expectedVehicleRevision: draft.expectedVehicleRevision, direction: draft.direction,
    luggage: draft.luggage, dog: draft.dog, seatPreference: draft.seatPreference,
    goriAddress: (draft.direction === 'gori-tbilisi' ? draft.goriPickupAddress : draft.goriDestinationAddress).trim(),
    pickupStopId: draft.direction === 'tbilisi-gori' ? Number(draft.pickupStopId) : null,
    requestedDate: draft.date, requestedTime: draft.time,
  };
}
function withProfile(draft: Draft, profile: PassengerProfile | null): Draft {
  const next = {
    ...draft,
    goriPickupAddress: draft.dirty.pickup ? draft.goriPickupAddress : profile?.goriPickupAddress || '',
    goriDestinationAddress: draft.dirty.destination ? draft.goriDestinationAddress : profile?.goriAddress || '',
    pickupStopId: draft.dirty.stop ? draft.pickupStopId : profile?.pickupStopId ? String(profile.pickupStopId) : '',
    departureTimes: profile?.departureTimes,
  };
  const sameTimes = (['gori-tbilisi', 'tbilisi-gori'] as const).every(direction => (next.departureTimes?.[direction] || []).join(',') === (draft.departureTimes?.[direction] || []).join(','));
  return next.goriPickupAddress === draft.goriPickupAddress && next.goriDestinationAddress === draft.goriDestinationAddress && next.pickupStopId === draft.pickupStopId && sameTimes ? draft : next;
}
function withPhone(draft: Draft, phone: string): Draft {
  const previousPhone = normalizePhone(draft.phone);
  const nextPhone = normalizePhone(phone);
  if (nextPhone === previousPhone) return { ...draft, phone };
  // Editing a contact must not clear the trip chosen by the operator, including
  // intermediate incomplete phone values while replacing digits.
  const keepManualTime = draft.timeSource === 'manual';
  return {
    ...draft, phone, time: keepManualTime ? draft.time : '', timeSource: keepManualTime ? 'manual' : 'empty', departureTimes: undefined,
    goriPickupAddress: draft.dirty.pickup ? draft.goriPickupAddress : '',
    goriDestinationAddress: draft.dirty.destination ? draft.goriDestinationAddress : '',
    pickupStopId: draft.dirty.stop ? draft.pickupStopId : '',
  };
}
function withContext(draft: Draft, direction: Direction, date: string): Draft {
  return draft.direction === direction && draft.date === date ? draft : { ...draft, assignedVehicleKey: '', expectedVehicleRevision: undefined, direction, date, time: '', timeSource: 'empty' };
}

export default function CallQueue({ scope, search, refresh, config, onChange }: Props) {
  const queueElement = useRef<HTMLElement | null>(null);
  const queueFocus = useRef<QueueFocus | null>(null);
  const [callResult, setCallResult] = useState<CallsResult>({ context: '', requestedPage: 1, calls: [], clockOffset: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [completionNotice, setCompletionNotice] = useState('');
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [drafts, setDrafts] = useState<Record<number, Draft[]>>({});
  const [schedules, setSchedules] = useState<Record<string, ScheduleEntry>>({});
  const [activeBookings, setActiveBookings] = useState<Record<string, ActiveBookingsEntry>>({});
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [profileLoadingIds, setProfileLoadingIds] = useState<Set<string>>(new Set());
  const groupAttempts = useRef(new Map<number, { body: string; key: string; call: CallInquiry; search: string }>());
  const [pageSize, setPageSize] = useState(15);
  const context = JSON.stringify([scope, search, pageSize]);
  const [pagination, setPagination] = useState({ context, page: 1 });
  // Deriving the first page from the context prevents a search/scope change
  // from briefly requesting the previous filter's later page.
  const requestedPage = pagination.context === context ? pagination.page : 1;
  const setPage = (page: number) => setPagination({ context, page });
  const waitingForPage = callResult.context !== context || callResult.requestedPage !== requestedPage;
  const calls = waitingForPage ? [] : callResult.calls;
  const serverPaged = !waitingForPage && callResult.total !== undefined && callResult.page !== undefined && callResult.pageSize !== undefined;
  const totalCalls = callResult.context === context ? callResult.total ?? calls.length : 0;
  const pageCount = Math.max(1, Math.ceil(totalCalls / pageSize));
  const currentPage = Math.min(serverPaged ? callResult.page! : requestedPage, pageCount);
  const visibleCalls = useMemo(() => {
    // Advance from the server's clock even if a refresh fails. The badge and priority
    // use the same snapshot, including for retained drafts and older API responses.
    const asOf = now + callResult.clockOffset;
    const projected = calls.map(call => ({ ...call, displayStatus: callDisplayStatus(call, asOf) }));
    if (scope === 'incoming') {
      const priority = (call: QueueCall) => call.displayStatus === 'answered' ? 2 : callResult.retainedIds?.includes(call.id) ? 1 : 0;
      projected.sort((first, second) => priority(second) - priority(first)
        || Date.parse(second.occurredAt) - Date.parse(first.occurredAt) || second.id - first.id);
    }
    return serverPaged ? projected : projected.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  }, [calls, callResult.clockOffset, callResult.retainedIds, now, scope, currentPage, pageSize, serverPaged]);
  const [pendingRestore, setPendingRestore] = useState<CallInquiry | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const lockedIds = useRef(new Set<number>());
  const settledIds = useRef(new Map<string, number>());
  const mutationEpoch = useRef(0);
  const scheduleCache = useRef<Record<string, ScheduleEntry>>({});
  const scheduleControllers = useRef(new Map<string, AbortController>());
  const activeBookingsCache = useRef<Record<string, ActiveBookingsEntry>>({});
  const activeBookingsControllers = useRef(new Map<string, AbortController>());
  const removedBookingEpochs = useRef(new Map<number, number>());
  const mounted = useRef(true);
  const pendingPassengerFocus = useRef<{ callId: number; passengerId: string } | null>(null);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  useLayoutEffect(() => {
    const focused = queueFocus.current; queueFocus.current = null;
    // Moving a keyed row can blur its control. Restore only that same control,
    // without stealing focus from another operator action or scrolling the page.
    if (!focused?.element.isConnected || document.activeElement !== document.body) return;
    focused.element.focus({ preventScroll: true });
    if (focused.selection && (focused.element instanceof HTMLInputElement || focused.element instanceof HTMLTextAreaElement)) {
      const { start, end, direction } = focused.selection;
      focused.element.setSelectionRange(start, end, direction);
    }
  }, [visibleCalls]);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; scheduleControllers.current.forEach(controller => controller.abort()); activeBookingsControllers.current.forEach(controller => controller.abort()); }; }, []);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let controller: AbortController | null = null;
    setLoading(true); setError('');
    const rememberFocus = () => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !queueElement.current?.contains(focused) || !focused.closest('[data-call-parent-id]')) return;
      queueFocus.current = { element: focused };
      if ((focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) && focused.selectionStart !== null && focused.selectionEnd !== null) {
        queueFocus.current.selection = { start: focused.selectionStart, end: focused.selectionEnd, direction: focused.selectionDirection ?? 'none' };
      }
    };
    const load = () => {
      if (document.visibilityState === 'hidden' || inFlight) return;
      inFlight = true; controller = new AbortController();
      const startedEpoch = mutationEpoch.current;
      const signal = controller.signal;
      return request<CallsResponse>(`/admin/calls?${new URLSearchParams({ scope, page: String(requestedPage), pageSize: String(pageSize), ...(search ? { search } : {}) })}`, { signal }).then(result => {
        if (!active || signal.aborted) return;
        const incoming = result.calls.filter(call => (settledIds.current.get(`${scope}:${call.id}`) || 0) <= startedEpoch);
        // A committed request may lose its response. Keep that call visible until
        // the same idempotency key is acknowledged, so polling cannot erase drafts.
        const retainedIds: number[] = [];
        if (scope === 'incoming') for (const attempt of groupAttempts.current.values()) {
          if (attempt.search === search && !incoming.some(call => call.id === attempt.call.id)) {
            incoming.push(attempt.call); retainedIds.push(attempt.call.id);
          }
        }
        rememberFocus();
        const paged = Number.isInteger(result.total) && result.total! >= 0 && Number.isInteger(result.page) && result.page! >= 1 && result.pageSize === pageSize;
        const responsePage = paged ? result.page! : requestedPage;
        // The server may clamp the last page after another operator processes
        // its final call. Keep the controls and subsequent polls on that page.
        if (paged && responsePage !== requestedPage) setPagination({ context, page: responsePage });
        const receivedAt = Date.now();
        const serverNow = Date.parse(result.serverNow ?? '');
        const clockOffset = Number.isFinite(serverNow) ? serverNow - receivedAt : 0;
        setCallResult({ context, requestedPage: responsePage, calls: incoming, clockOffset, retainedIds, ...(paged ? { total: result.total, page: result.page, pageSize: result.pageSize } : {}) });
        for (const [key, epoch] of settledIds.current) if (key.startsWith(`${scope}:`) && epoch <= startedEpoch) settledIds.current.delete(key);
        setError(''); setNow(receivedAt);
      }).catch(cause => { if (active && !signal.aborted) setError(message(cause)); }).finally(() => { inFlight = false; if (active && !signal.aborted) setLoading(false); });
    };
    void load();
    const refreshVisible = () => { rememberFocus(); setNow(Date.now()); void load(); };
    const timer = scope === 'incoming' ? window.setInterval(refreshVisible, 2_000) : undefined;
    window.addEventListener('focus', refreshVisible); document.addEventListener('visibilitychange', refreshVisible);
    return () => { active = false; controller?.abort(); if (timer) window.clearInterval(timer); window.removeEventListener('focus', refreshVisible); document.removeEventListener('visibilitychange', refreshVisible); };
  }, [scope, search, refresh, version, context, requestedPage, pageSize]);

  useEffect(() => {
    if (scope !== 'incoming') return;
    setDrafts(previous => {
      let changed = false;
      const next = { ...previous };
      for (const call of visibleCalls) {
        if (groupAttempts.current.has(call.id)) continue;
        const passengers = previous[call.id];
        const previousDraft = passengers?.[0];
        const phone = preferredPhone(call);
        // Once a contact is selected, polling must not move its address to a
        // newly preferred contact from another booking made by the same caller.
        const canEnrichPhone = previousDraft && !normalizePhone(previousDraft.phone) && !Object.values(previousDraft.dirty).some(Boolean);
        const existing = canEnrichPhone && phone ? withPhone(previousDraft, formatPhone(phone)) : previousDraft;
        const profile = profileFor(call);
        const updated = existing && phone && normalizePhone(existing.phone) === normalizePhone(phone) ? withProfile(existing, profile) : existing || newDraft(call);
        if (updated !== previousDraft) { next[call.id] = passengers ? [updated, ...passengers.slice(1)] : [updated]; changed = true; }
      }
      return changed ? next : previous;
    });
  }, [visibleCalls, scope]);

  const loadSchedule = useCallback((direction: Direction, date: string, force = false) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const key = scheduleKey(direction, date);
    const cached = scheduleCache.current[key];
    if (cached?.loading || (!force && cached && Date.now() - cached.loadedAt < 30_000)) return;
    const controller = new AbortController();
    scheduleControllers.current.set(key, controller);
    const pending: ScheduleEntry = { ...cached, loading: true, loadedAt: cached?.loadedAt || 0, error: undefined };
    scheduleCache.current[key] = pending; setSchedules(previous => ({ ...previous, [key]: pending }));
    void request<Schedule>(`/admin/schedule?${new URLSearchParams({ direction, date })}`, { signal: controller.signal }).then(schedule => {
      if (!mounted.current || controller.signal.aborted || scheduleControllers.current.get(key) !== controller) return;
      const entry = { schedule, loading: false, loadedAt: Date.now() };
      scheduleCache.current[key] = entry; setSchedules(previous => ({ ...previous, [key]: entry }));
    }).catch(cause => {
      if (!mounted.current || controller.signal.aborted) return;
      const entry = { loading: false, loadedAt: Date.now(), error: message(cause) };
      scheduleCache.current[key] = entry; setSchedules(previous => ({ ...previous, [key]: entry }));
    }).finally(() => { if (scheduleControllers.current.get(key) === controller) scheduleControllers.current.delete(key); });
  }, []);
  const loadActiveBookings = useCallback((call: CallInquiry, draft: Draft, force = false) => {
    if (document.visibilityState === 'hidden') return;
    const key = activeBookingsKey(call, draft);
    const cached = activeBookingsCache.current[key];
    if (cached?.loading || (!force && cached && Date.now() - cached.loadedAt < 1_500)) return;
    const controller = new AbortController();
    activeBookingsControllers.current.set(key, controller);
    const pending: ActiveBookingsEntry = { ...cached, loading: true, loadedAt: cached?.loadedAt || 0, error: undefined };
    activeBookingsCache.current[key] = pending; setActiveBookings(previous => ({ ...previous, [key]: pending }));
    const startedEpoch = mutationEpoch.current;
    const contact = normalizePhone(draft.phone);
    const query = contact ? `?${new URLSearchParams({ phone: contact })}` : '';
    void request<{ bookings: Booking[] }>(`/admin/calls/${call.id}/bookings${query}`, { signal: controller.signal }).then(result => {
      if (!mounted.current || controller.signal.aborted || activeBookingsControllers.current.get(key) !== controller) return;
      const entry: ActiveBookingsEntry = {
        bookings: result.bookings.filter(booking => (removedBookingEpochs.current.get(booking.id) || 0) <= startedEpoch),
        loading: false, loadedAt: Date.now(),
      };
      activeBookingsCache.current[key] = entry; setActiveBookings(previous => ({ ...previous, [key]: entry }));
    }).catch(cause => {
      if (!mounted.current || controller.signal.aborted) return;
      const entry: ActiveBookingsEntry = { ...cached, loading: false, loadedAt: Date.now(), error: message(cause) };
      activeBookingsCache.current[key] = entry; setActiveBookings(previous => ({ ...previous, [key]: entry }));
    }).finally(() => { if (activeBookingsControllers.current.get(key) === controller) activeBookingsControllers.current.delete(key); });
  }, []);
  useEffect(() => {
    if (scope !== 'incoming') return;
    for (const call of visibleCalls) {
      for (const draft of drafts[call.id] || []) loadActiveBookings(call, draft);
    }
  }, [scope, visibleCalls, drafts, now, loadActiveBookings]);
  useEffect(() => {
    if (scope !== 'incoming') return;
    for (const call of visibleCalls) {
      for (const draft of draftsRef.current[call.id] || []) loadActiveBookings(call, draft, true);
    }
  }, [refresh, version, scope, loadActiveBookings]);
  useEffect(() => {
    if (scope !== 'incoming') return;
    for (const call of visibleCalls) for (const draft of drafts[call.id] || []) loadSchedule(draft.direction, draft.date);
  }, [scope, visibleCalls, drafts, now, loadSchedule]);
  useEffect(() => {
    if (scope !== 'incoming') return;
    const keys = new Map<string, Draft>();
    for (const call of visibleCalls) for (const draft of draftsRef.current[call.id] || []) keys.set(scheduleKey(draft.direction, draft.date), draft);
    for (const draft of keys.values()) loadSchedule(draft.direction, draft.date, true);
  }, [refresh, version, scope, loadSchedule]);
  useEffect(() => {
    if (scope !== 'incoming') return;
    const currentDay = today();
    setDrafts(previous => {
      let changed = false;
      const next = { ...previous };
      for (const [id, passengers] of Object.entries(previous)) {
        if (lockedIds.current.has(Number(id)) || groupAttempts.current.has(Number(id))) continue;
        const updatedPassengers = passengers.map(draft => {
          let updated = draft;
          if (draft.date < currentDay) updated = { ...draft, date: currentDay, time: '', timeSource: 'empty' };
          const entry = schedules[scheduleKey(updated.direction, updated.date)];
          if (updated.time && (!futureTime(updated.date, updated.time, now) || (entry?.schedule && !entry.schedule.slots.some(slot => slot.active && slot.time === updated.time)))) {
            updated = { ...updated, time: '', timeSource: updated.timeSource === 'manual' ? 'manual' : 'empty' };
          }
          if (!updated.time && updated.timeSource !== 'manual' && entry?.schedule && !entry.loading && !entry.error) {
            const preferred = updated.departureTimes?.[updated.direction]?.find(time => futureTime(updated.date, time, now) && entry.schedule!.slots.some(slot => slot.active && slot.time === time));
            if (preferred) updated = { ...updated, time: preferred, timeSource: 'profile' };
          }
          return updated.date !== draft.date || updated.time !== draft.time ? { ...updated, assignedVehicleKey: '', expectedVehicleRevision: undefined } : updated;
        });
        if (updatedPassengers.some((draft, index) => draft !== passengers[index])) { next[Number(id)] = updatedPassengers; changed = true; }
      }
      return changed ? next : previous;
    });
  }, [now, schedules, scope, drafts]);

  const updateDraft = useCallback((id: number, passengerId: string, update: (draft: Draft) => Draft) => {
    if (lockedIds.current.has(id) || groupAttempts.current.has(id)) return;
    setDrafts(previous => previous[id] ? { ...previous, [id]: previous[id].map(draft => {
      if (draft.id !== passengerId) return draft;
      const next = update(draft);
      return next.direction !== draft.direction || next.date !== draft.date || next.time !== draft.time ? { ...next, assignedVehicleKey: '', expectedVehicleRevision: undefined } : next;
    }) } : previous);
    setRowErrors(previous => previous[id] ? { ...previous, [id]: '' } : previous);
  }, []);
  const setProfileLoading = useCallback((id: number, passengerId: string, loading: boolean) => {
    const key = `${id}:${passengerId}`;
    setProfileLoadingIds(previous => {
      if (previous.has(key) === loading) return previous;
      const next = new Set(previous);
      if (loading) next.add(key); else next.delete(key);
      return next;
    });
  }, []);
  const addPassenger = (id: number) => {
    if (lockedIds.current.has(id) || groupAttempts.current.has(id)) return;
    const first = draftsRef.current[id]?.[0];
    if (!first) return;
    const next = additionalDraft(first);
    pendingPassengerFocus.current = { callId: id, passengerId: next.id };
    setDrafts(previous => previous[id]?.length ? { ...previous, [id]: [...previous[id], next] } : previous);
    setRowErrors(previous => ({ ...previous, [id]: '' }));
  };
  useEffect(() => {
    const pending = pendingPassengerFocus.current;
    if (!pending) return;
    const input = document.querySelector<HTMLInputElement>(`[data-call-parent-id="${pending.callId}"][data-passenger-id="${pending.passengerId}"] input[type="tel"]`);
    if (!input) return;
    pendingPassengerFocus.current = null;
    input.scrollIntoView({ block: 'center', behavior: 'auto' });
    input.focus({ preventScroll: true });
  }, [drafts]);
  const removePassenger = (id: number, passengerId: string) => {
    if (lockedIds.current.has(id) || groupAttempts.current.has(id) || passengerId === 'first') return;
    setDrafts(previous => previous[id] ? { ...previous, [id]: previous[id].filter(draft => draft.id !== passengerId) } : previous);
    setRowErrors(previous => ({ ...previous, [id]: '' }));
  };
  const setBusy = (id: number, busy: boolean) => setBusyIds(previous => { const next = new Set(previous); if (busy) next.add(id); else next.delete(id); return next; });
  async function cancelBooking(call: CallInquiry, booking: Booking): Promise<boolean> {
    if (lockedIds.current.has(call.id) || groupAttempts.current.has(call.id)) return false;
    const passengers = draftsRef.current[call.id] || [];
    const draft = passengers.find(item => {
      const entry = activeBookingsCache.current[activeBookingsKey(call, item)];
      return entry && !entry.loading && !entry.error && entry.bookings?.some(existing => existing.id === booking.id);
    });
    if (!draft) return false;
    lockedIds.current.add(call.id); setBusy(call.id, true); setRowErrors(previous => ({ ...previous, [call.id]: '' }));
    try {
      const phone = normalizePhone(draft.phone);
      await request<Booking>(`/admin/calls/${call.id}/bookings/${booking.id}/delete`, { method: 'POST', body: JSON.stringify(phone ? { phone } : {}) });
      removedBookingEpochs.current.set(booking.id, ++mutationEpoch.current);
      const next: Record<string, ActiveBookingsEntry> = {};
      for (const [key, cached] of Object.entries(activeBookingsCache.current)) {
        next[key] = { ...cached, loadedAt: 0, bookings: cached.bookings?.filter(item => item.id !== booking.id) };
      }
      activeBookingsCache.current = next; setActiveBookings(next);
      setVersion(value => value + 1); onChange();
      return true;
    } catch (cause) {
      setRowErrors(previous => ({ ...previous, [call.id]: message(cause) }));
      loadActiveBookings(call, draft, true);
      return false;
    } finally { lockedIds.current.delete(call.id); if (mounted.current) setBusy(call.id, false); }
  }
  async function act(call: CallInquiry, action: 'convert' | 'delete' | 'restore') {
    if (lockedIds.current.has(call.id)) return;
    const passengers = draftsRef.current[call.id] || [];
    const attempted = action === 'convert' ? groupAttempts.current.get(call.id) : undefined;
    if (action !== 'convert' && groupAttempts.current.has(call.id)) return;
    if (action === 'convert' && !attempted && (!passengers.length || passengers.some(draft => !validDraft(draft, scheduleCache.current[scheduleKey(draft.direction, draft.date)], config, Date.now()) || profileLoadingIds.has(`${call.id}:${draft.id}`)))) return;
    lockedIds.current.add(call.id); setBusy(call.id, true); setRowErrors(previous => ({ ...previous, [call.id]: '' })); setRestoreError(''); setCompletionNotice('');
    try {
      const grouped = action === 'convert' && (passengers.length > 1 || groupAttempts.current.has(call.id));
      // Retry the immutable submitted payload even if its departure time has
      // elapsed while waiting for the response; the server replays the result.
      const body = attempted?.body || (action === 'convert' ? JSON.stringify(grouped ? { bookings: passengers.map(bookingInput) } : bookingInput(passengers[0])) : '{}');
      let key: string | undefined;
      if (grouped) {
        const previous = groupAttempts.current.get(call.id);
        const attempt = previous?.body === body ? previous : { body, key: crypto.randomUUID(), call, search };
        groupAttempts.current.set(call.id, attempt);
        key = attempt.key;
      }
      await request<Booking | CallInquiry | { bookings: Booking[] }>(`/admin/calls/${call.id}/${grouped ? 'convert-group' : action}`, { method: 'POST', body, ...(key ? { headers: { 'Idempotency-Key': key } } : {}) });
      groupAttempts.current.delete(call.id);
      settledIds.current.set(`${scope}:${call.id}`, ++mutationEpoch.current);
      if (action === 'delete') settledIds.current.delete(`deleted:${call.id}`);
      if (action === 'restore') settledIds.current.delete(`incoming:${call.id}`);
      setCallResult(previous => ({ ...previous, calls: previous.calls.filter(item => item.id !== call.id) }));
      setDrafts(previous => { const next = { ...previous }; delete next[call.id]; return next; });
      if (action === 'restore') setPendingRestore(null);
      setVersion(value => value + 1); onChange();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
        groupAttempts.current.delete(call.id);
        if (action === 'convert' && cause.code === 'CALL_CONVERTED') {
          settledIds.current.set(`${scope}:${call.id}`, ++mutationEpoch.current);
          setCallResult(previous => ({ ...previous, calls: previous.calls.filter(item => item.id !== call.id) }));
          setDrafts(previous => { const next = { ...previous }; delete next[call.id]; return next; });
          setCompletionNotice('ეს ზარი უკვე დამუშავებულია. შენახული ჯავშნები იხილეთ „ჯავშნები“-ში.');
          setVersion(value => value + 1); onChange();
          return;
        }
      }
      if (action === 'restore') setRestoreError(message(cause));
      else setRowErrors(previous => ({ ...previous, [call.id]: message(cause) }));
      if (action === 'convert' && cause instanceof ApiError && ['SLOT_PAST', 'SLOT_INACTIVE', 'DATE_OUT_OF_RANGE'].includes(cause.code || '')) {
        setDrafts(previous => previous[call.id] ? { ...previous, [call.id]: previous[call.id].map(draft => {
          const entry = scheduleCache.current[scheduleKey(draft.direction, draft.date)];
          return validDraft(draft, entry, config, Date.now()) ? draft : { ...draft, time: '', timeSource: 'manual' };
        }) } : previous);
        for (const draft of passengers) loadSchedule(draft.direction, draft.date, true);
      }
    } finally { lockedIds.current.delete(call.id); if (mounted.current) setBusy(call.id, false); }
  }
  useEffect(() => {
    if (!pendingRestore) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !lockedIds.current.has(pendingRestore.id)) setPendingRestore(null); };
    document.addEventListener('keydown', close); return () => document.removeEventListener('keydown', close);
  }, [pendingRestore]);
  const restoreBusy = pendingRestore ? busyIds.has(pendingRestore.id) : false;
  const restore = (event: FormEvent) => { event.preventDefault(); if (pendingRestore) void act(pendingRestore, 'restore'); };

  return <section ref={queueElement} className="admin-table-card admin-calls-card">
    <div className="admin-table-heading"><div><h2><Smartphone size={17} />{scope === 'incoming' ? 'სატელეფონო განაცხადები' : 'წაშლილი სატელეფონო განაცხადები'}<span className="admin-call-count">{totalCalls}</span></h2><span>{scope === 'incoming' ? 'აირჩიეთ მისამართი, დღე და დრო · ჯავშანი ავტომატურად დადასტურდება' : 'ზარის აღდგენა მას შემოსულ განაცხადებში დააბრუნებს'}</span></div><button className="admin-text-button" onClick={() => setVersion(value => value + 1)} disabled={loading}>განახლება</button></div>
    {completionNotice && <div className="admin-call-completion-notice" role="status">{completionNotice}</div>}
    {error && <div className="admin-error" role="alert">{error}<button onClick={() => setVersion(value => value + 1)}>ხელახლა ცდა</button></div>}
    {(loading || (waitingForPage && !error)) && !calls.length ? <div className="admin-call-empty"><Loader2 size={18} className="admin-spin" />ზარები იტვირთება…</div> : !calls.length ? <div className="admin-call-empty"><Phone size={17} /><span>{scope === 'incoming' ? 'სატელეფონო განაცხადები ჯერ არ არის. ტელეფონის დაკავშირება შეგიძლიათ პარამეტრებში.' : 'წაშლილი სატელეფონო განაცხადები არ არის.'}</span></div> : <>
      <div className="admin-table-scroll admin-call-table-scroll"><table className={`admin-booking-table admin-calls-table admin-calls-inline-table ${scope === 'deleted' ? 'is-history' : ''}`}><thead><tr><th>ქალაქი</th><th>ტელეფონი</th><th>მისამართი</th><th>ჯავშანი</th></tr></thead><tbody>{visibleCalls.map(call => {
        if (scope === 'deleted') return <HistoryCallRow key={call.id} call={call} busy={busyIds.has(call.id)} onRestore={() => { setPendingRestore(call); setRestoreError(''); }} />;
        const passengers = drafts[call.id] || [newDraft(call)];
        const groupValid = !!drafts[call.id] && passengers.every(draft => validDraft(draft, schedules[scheduleKey(draft.direction, draft.date)], config, now) && !profileLoadingIds.has(`${call.id}:${draft.id}`));
        const entries = passengers.map(draft => activeBookings[activeBookingsKey(call, draft)]);
        const loaded = entries.filter((entry): entry is ActiveBookingsEntry => !!entry);
        const activeEntry: ActiveBookingsEntry | undefined = loaded.length ? {
          bookings: [...new Map(loaded.flatMap(entry => entry.bookings || []).map(booking => [booking.id, booking])).values()],
          loading: loaded.length !== passengers.length || loaded.some(entry => entry.loading),
          loadedAt: Math.min(...loaded.map(entry => entry.loadedAt)),
          error: loaded.find(entry => entry.error)?.error,
        } : undefined;
        return <Fragment key={call.id}>{passengers.map((draft, index) => <IncomingCallRow key={draft.id} call={call} draft={draft} passengerIndex={index} passengerCount={passengers.length} initialized={!!drafts[call.id]} entry={schedules[scheduleKey(draft.direction, draft.date)]} activeEntry={activeEntry} config={config} now={now} busy={busyIds.has(call.id)} pendingGroup={groupAttempts.current.has(call.id) && !busyIds.has(call.id)} error={rowErrors[call.id] || ''} groupValid={groupValid} update={update => updateDraft(call.id, draft.id, update)} setProfileLoading={setProfileLoading} retry={() => { const current = draftsRef.current[call.id]?.find(item => item.id === draft.id); if (current) loadSchedule(current.direction, current.date, true); }} retryActive={() => { for (const current of draftsRef.current[call.id] || []) loadActiveBookings(call, current, true); }} onCancelBooking={booking => cancelBooking(call, booking)} onConfirm={() => void act(call, 'convert')} onReject={() => void act(call, 'delete')} onAddPassenger={() => addPassenger(call.id)} onRemovePassenger={() => removePassenger(call.id, draft.id)} />)}</Fragment>;
      })}</tbody></table></div>
      <nav className="admin-pagination admin-call-pagination" aria-label="სატელეფონო განაცხადების გვერდები"><div className="admin-page-buttons"><button className="admin-icon-button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label="წინა გვერდი"><ChevronLeft size={17} /></button><span>{currentPage} / {pageCount}</span><button className="admin-icon-button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} aria-label="შემდეგი გვერდი"><ChevronRight size={17} /></button><span>{totalCalls ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, totalCalls)} / {totalCalls}</span></div><label>გვერდზე<select aria-label="ზარები გვერდზე" value={pageSize} onChange={event => setPageSize(Number(event.target.value))}><option>15</option><option>30</option><option>50</option></select></label></nav>
    </>}
    {pendingRestore && <div className="admin-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !restoreBusy) setPendingRestore(null); }}><section className="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-call-dialog-title"><header><div><h2 id="admin-call-dialog-title">სატელეფონო განაცხადის აღდგენა</h2><p>{pendingRestore.phone ? formatPhone(pendingRestore.phone) : 'დამალული ნომერი'} · {callDate(pendingRestore.occurredAt)}</p></div><button className="admin-icon-button" disabled={restoreBusy} onClick={() => setPendingRestore(null)} aria-label="დახურვა"><X size={20} /></button></header><form className="admin-booking-form" onSubmit={restore}><p className="admin-call-dialog-copy">ზარი დაბრუნდება შემოსულებში. მგზავრობის მონაცემებს ოპერატორი შეავსებს.</p>{restoreError && <div className="admin-error" role="alert">{restoreError}</div>}<footer className="admin-dialog-footer"><button type="button" className="admin-secondary" disabled={restoreBusy} onClick={() => setPendingRestore(null)}>გაუქმება</button><button className="admin-primary" disabled={restoreBusy}>{restoreBusy && <Loader2 size={16} className="admin-spin" />}აღდგენა</button></footer></form></section></div>}
  </section>;
}

function validDraft(draft: Draft, entry: ScheduleEntry | undefined, config: PublicConfig, now: number) {
  return !!normalizePhone(draft.phone) && (draft.bookingType === 'parcel' || (draft.bookingType === 'whole_car' ? !!draft.assignedVehicleKey && !!draft.expectedVehicleRevision : draft.seats >= 1 && draft.seats <= 8)) &&
    (draft.direction === 'gori-tbilisi' ? draft.goriPickupAddress : draft.goriDestinationAddress).trim().length >= 3 &&
    (draft.direction === 'gori-tbilisi' || config.stops.some(stop => stop.active && stop.id === Number(draft.pickupStopId))) &&
    !!entry?.schedule && !entry.loading && !entry.error && entry.schedule.slots.some(slot => slot.active && slot.time === draft.time) && futureTime(draft.date, draft.time, now);
}

function CallDetails({ call }: { call: QueueCall }) {
  const status = call.displayStatus;
  const label = { ringing: 'რეკავს', answered: 'მიმდინარეობს', completed: 'დასრულებულია', missed: 'გამოტოვებული', rejected: 'უარყოფილი', unconfirmed: 'სტატუსი დაუდასტურებელია' }[status];
  const Icon = { ringing: PhoneIncoming, answered: PhoneCall, completed: Phone, missed: PhoneMissed, rejected: PhoneOff, unconfirmed: Clock3 }[status];
  return <div className={`admin-call-details status-${status} ${status === 'answered' ? 'is-live' : ''}`}><time dateTime={call.occurredAt}>{callDate(call.occurredAt)}</time><span className="admin-call-status" data-call-status={status} title={status === 'unconfirmed' ? 'ტელეფონიდან ზარის საბოლოო სტატუსი ჯერ არ მიღებულა.' : undefined}><Icon size={15} aria-hidden="true" />{label}{status === 'completed' && <small>{duration(call.durationSeconds)}</small>}</span></div>;
}
function CallMetadata({ call }: { call: QueueCall }) {
  return <div className="admin-call-metadata"><CallDetails call={call} /><span className="admin-call-device"><Smartphone size={12} aria-hidden="true" />{call.deviceName}</span></div>;
}

function IncomingCallRow({ call, draft, passengerIndex, passengerCount, initialized, entry, activeEntry, config, now, busy, pendingGroup, error, groupValid, update, setProfileLoading: reportProfileLoading, retry, retryActive, onCancelBooking, onConfirm, onReject, onAddPassenger, onRemovePassenger }: {
  call: QueueCall; draft: Draft; passengerIndex: number; passengerCount: number; initialized: boolean; entry?: ScheduleEntry; activeEntry?: ActiveBookingsEntry; config: PublicConfig; now: number; busy: boolean; pendingGroup: boolean; error: string; groupValid: boolean;
  update: (updater: (draft: Draft) => Draft) => void; setProfileLoading: (callId: number, passengerId: string, loading: boolean) => void; retry: () => void; retryActive: () => void; onCancelBooking: (booking: Booking) => Promise<boolean>; onConfirm: () => void; onReject: () => void; onAddPassenger: () => void; onRemovePassenger: () => void;
}) {
  const timeStrip = useRef<HTMLDivElement>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [lookedUpProfile, setLookedUpProfile] = useState<{ phone: string; profile: PassengerProfile | null } | null>(null);
  const editingLocked = busy || pendingGroup;
  const first = passengerIndex === 0;
  const last = passengerIndex === passengerCount - 1;
  useEffect(() => {
    reportProfileLoading(call.id, draft.id, profileLoading);
    return () => reportProfileLoading(call.id, draft.id, false);
  }, [reportProfileLoading, call.id, draft.id, profileLoading]);
  const currentDay = today();
  const tomorrow = addDays(currentDay, 1);
  const times = entry?.schedule?.slots.filter(slot => slot.active && futureTime(draft.date, slot.time, now)) || [];
  const stops = config.stops.filter(stop => stop.active);
  const normalizedPhone = normalizePhone(draft.phone);
  const callBookingPhone = normalizePhone(preferredPhone(call) || '');
  const profile = normalizedPhone && normalizedPhone === callBookingPhone ? profileFor(call) : lookedUpProfile?.phone === normalizedPhone ? lookedUpProfile.profile : null;
  const savedAddresses = savedGoriAddresses(profile);
  const savedStopIds = new Set((profile?.addresses || []).filter(address => address.city === 'tbilisi').map(address => address.pickupStopId));
  if (profile?.pickupStopId) savedStopIds.add(profile.pickupStopId);
  useEffect(() => {
    if (!initialized || !normalizedPhone || normalizedPhone === callBookingPhone) { setProfileLoading(false); return; }
    const controller = new AbortController();
    setProfileLoading(true);
    const timer = window.setTimeout(() => {
      void request<{ profile: PassengerProfile | null }>(`/admin/passengers/profile?${new URLSearchParams({ phone: normalizedPhone })}`, { signal: controller.signal }).then(result => {
        if (!controller.signal.aborted && (!result.profile || normalizePhone(result.profile.phone) === normalizedPhone)) {
          setLookedUpProfile({ phone: normalizedPhone, profile: result.profile });
          update(previous => normalizePhone(previous.phone) === normalizedPhone ? withProfile(previous, result.profile) : previous);
        }
      }).catch(() => { /* A profile lookup never blocks entering a new customer's address. */ }).finally(() => { if (!controller.signal.aborted) setProfileLoading(false); });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [callBookingPhone, normalizedPhone, initialized]);
  useEffect(() => {
    if (!draft.time) { timeStrip.current?.scrollTo({ left: 0 }); return; }
    const selected = timeStrip.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (selected && timeStrip.current) {
      const strip = timeStrip.current;
      if (selected.offsetLeft < strip.scrollLeft || selected.offsetLeft + selected.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: Math.max(0, selected.offsetLeft - strip.clientWidth / 2 + selected.offsetWidth / 2), behavior: 'auto' });
    }
  }, [draft.direction, draft.date, draft.time, entry?.loadedAt]);
  const changePhone = (value: string) => update(previous => {
    const next = { ...withPhone(previous, value), dirty: { ...previous.dirty, phone: true } };
    const phone = normalizePhone(value);
    return phone && phone === callBookingPhone ? withProfile(next, profileFor(call)) : next;
  });
  return <tr className={`call-inline-row ${first ? 'is-first-passenger' : 'is-additional-passenger'} ${last ? 'is-last-passenger' : ''}`} data-call-id={first ? call.id : undefined} data-call-parent-id={call.id} data-passenger-id={draft.id} data-call-phase={call.phase} aria-busy={busy}>
    <td data-label="ქალაქი" className="admin-call-city">{passengerCount > 1 && <div className="admin-call-passenger-heading"><strong>მგზავრი {passengerIndex + 1}</strong>{!first && <button type="button" className="admin-call-remove-passenger" aria-label="მგზავრის წაშლა" disabled={editingLocked} onClick={onRemovePassenger}><X size={20} /></button>}</div>}<select aria-label="გამგზავრების ქალაქი" value={draft.direction} disabled={editingLocked || !initialized} onChange={event => update(previous => withContext(previous, event.target.value as Direction, previous.date))}><option value="gori-tbilisi">გორი</option><option value="tbilisi-gori">თბილისი</option></select><small>{draft.direction === 'gori-tbilisi' ? '→ თბილისი' : '→ გორი'}</small></td>
    <td data-label="ტელეფონი" className="admin-call-phone-cell">
      {first && <div className="admin-call-caller"><span>ზარის ნომერი{passengerCount > 1 && <small> · {passengerCount} ჯავშანი</small>}</span><strong aria-label="ზარის ნომერი">{call.phone ? formatPhone(call.phone) : 'დამალული ნომერი'}</strong></div>}
      <label className="admin-call-contact"><span>ჯავშნის ნომერი</span><input aria-label="ტელეფონის ნომერი" type="tel" inputMode="tel" placeholder="568 69 48 79" value={draft.phone} disabled={editingLocked || !initialized} onChange={event => changePhone(event.target.value)} onBlur={() => update(previous => ({ ...previous, phone: normalizePhone(previous.phone) ? formatPhone(previous.phone) : previous.phone }))} /></label>
      <small>{profileLoading ? 'მისამართი იტვირთება…' : profile ? 'მისამართი შენახულია' : call.phone ? 'SIM ზარი' : 'დამალული ნომერი'}</small>
      {normalizedPhone && <a className="admin-call-dial" href={`tel:${phoneDialNumber(normalizedPhone) || normalizedPhone}`} aria-label={`${formatPhone(normalizedPhone)}: დარეკვა`}><Phone size={18} />დარეკვა</a>}
    </td>
    <td data-label="მისამართი" className="admin-call-address-cell">
      {draft.direction === 'gori-tbilisi' ? <><SavedAddressPicker addresses={savedAddresses} value={draft.goriPickupAddress} disabled={editingLocked || !initialized} onChoose={address => update(previous => ({ ...previous, goriPickupAddress: address, dirty: { ...previous.dirty, pickup: true } }))} /><textarea aria-label="აყვანის მისამართი გორში" placeholder="ქუჩა, სახლის ნომერი…" maxLength={500} value={draft.goriPickupAddress} disabled={editingLocked || !initialized} onChange={event => update(previous => ({ ...previous, goriPickupAddress: event.target.value, dirty: { ...previous.dirty, pickup: true } }))} /></> : <><select aria-label="აყვანის გაჩერება თბილისში" value={draft.pickupStopId} disabled={editingLocked || !initialized} onChange={event => update(previous => ({ ...previous, pickupStopId: event.target.value, dirty: { ...previous.dirty, stop: true } }))}><option value="">აირჩიეთ გაჩერება</option>{stops.map(stop => <option key={stop.id} value={stop.id}>{stop.name}{stop.address ? ` — ${stop.address}` : ''}{savedStopIds.has(stop.id) ? ' · შენახული' : ''}</option>)}</select><div className="admin-call-destination"><SavedAddressPicker addresses={savedAddresses} value={draft.goriDestinationAddress} disabled={editingLocked || !initialized} onChoose={address => update(previous => ({ ...previous, goriDestinationAddress: address, dirty: { ...previous.dirty, destination: true } }))} /><label>ჩამოსვლის მისამართი გორში<textarea aria-label="ჩამოსვლის მისამართი გორში" placeholder="ქუჩა, სახლის ნომერი…" maxLength={500} value={draft.goriDestinationAddress} disabled={editingLocked || !initialized} onChange={event => update(previous => ({ ...previous, goriDestinationAddress: event.target.value, dirty: { ...previous.dirty, destination: true } }))} /></label></div></>}
      <BookingOptions typeControls={<BookingTypeFields inline value={draft} direction={draft.direction} date={draft.date} time={draft.time} disabled={editingLocked || !initialized} onChange={value => update(previous => ({ ...previous, ...value, seats: 1, seatPreference: null, timeSource: value.assignedVehicleKey && value.expectedVehicleRevision ? 'manual' : previous.timeSource }))} />} passenger={draft.bookingType === 'passenger'} value={{ luggage: draft.luggage, dog: draft.dog, seatPreference: draft.seatPreference }} disabled={editingLocked || !initialized} onChange={options => update(previous => ({ ...previous, ...options }))} />
    </td>
    <td data-label="ჯავშანი" className="admin-call-booking-cell"><div className="admin-call-booking-controls">
      {first && <><CallMetadata call={call} /><ActiveCallBookings call={call} phone={normalizedPhone} entry={activeEntry} busy={editingLocked} onCancel={onCancelBooking} onRetry={retryActive} /></>}
      <div className="admin-call-day-row" role="group" aria-label="დღე"><button type="button" aria-pressed={draft.date === currentDay} disabled={editingLocked || !initialized} onClick={() => update(previous => withContext(previous, previous.direction, currentDay))}>დღეს<small>{shortDate(currentDay)}</small></button><button type="button" aria-pressed={draft.date === tomorrow} disabled={editingLocked || !initialized} onClick={() => update(previous => withContext(previous, previous.direction, tomorrow))}>ხვალ<small>{shortDate(tomorrow)}</small></button><label className={`admin-call-custom-date ${draft.date !== currentDay && draft.date !== tomorrow ? 'is-selected' : ''}`} title="აირჩიეთ სხვა თარიღი"><CalendarDays size={16} />{draft.date !== currentDay && draft.date !== tomorrow && <span>{shortDate(draft.date)}</span>}<input aria-label="აირჩიეთ სხვა თარიღი" type="date" min={currentDay} value={draft.date} disabled={editingLocked || !initialized} onChange={event => { if (event.target.value >= today()) update(previous => withContext(previous, previous.direction, event.target.value)); }} /></label></div>
      <div className="admin-call-time-row"><button type="button" className="admin-call-carousel-arrow" aria-label="წინა საათები" disabled={editingLocked || !times.length} onClick={() => timeStrip.current?.scrollBy({ left: -Math.max(150, timeStrip.current.clientWidth * .8), behavior: 'smooth' })}><ChevronLeft size={15} /></button><div className="admin-call-time-carousel" role="group" aria-label="დრო" ref={timeStrip}>{entry?.error ? <button type="button" className="admin-call-schedule-retry" disabled={busy} onClick={retry}>ხელახლა ცდა</button> : entry?.loading && !entry.schedule ? <span><Loader2 size={13} className="admin-spin" />დრო იტვირთება…</span> : !times.length ? <span>ამ დღისთვის დრო არ არის</span> : times.map(slot => <button type="button" key={slot.time} aria-pressed={draft.time === slot.time} disabled={editingLocked || !initialized || entry?.loading} onClick={() => update(previous => ({ ...previous, time: slot.time, timeSource: 'manual' }))}>{slot.time}</button>)}</div><button type="button" className="admin-call-carousel-arrow" aria-label="შემდეგი საათები" disabled={editingLocked || !times.length} onClick={() => timeStrip.current?.scrollBy({ left: Math.max(150, timeStrip.current.clientWidth * .8), behavior: 'smooth' })}><ChevronRight size={15} /></button></div>
      {draft.time && draft.timeSource === 'profile' && <small className="admin-call-time-note">დრო წინა მგზავრობებიდან</small>}
      {draft.bookingType === 'passenger' && <div className="admin-call-bottom-row"><div className="admin-call-seat-group" role="group" aria-label="ადგილების რაოდენობა"><span>ადგილები</span><div>{Array.from({ length: 8 }, (_, index) => index + 1).map(value => <button key={value} type="button" aria-pressed={draft.seats === value} disabled={editingLocked || !initialized} onClick={() => update(previous => ({ ...previous, seats: value }))}>{value}</button>)}</div></div></div>}
      {last && <div className="admin-call-group-actions">{!pendingGroup && <button type="button" className="admin-call-add-passenger" disabled={editingLocked || !initialized} onClick={onAddPassenger}><Plus size={22} />მგზავრის დამატება</button>}{pendingGroup ? <p className="admin-call-pending-notice">გაგზავნის პასუხს ველოდებით. ხელახლა გაგზავნა იგივე ჯავშნებს შეამოწმებს.</p> : passengerCount > 1 && <p>თითოეული მგზავრი ცალკე ჯავშნად შეინახება.</p>}<div className="admin-call-decision"><button type="button" className="admin-call-accept" disabled={busy || (!pendingGroup && !groupValid)} onClick={onConfirm}>{busy ? <Loader2 size={14} className="admin-spin" /> : <Check size={14} />}{pendingGroup ? 'განმეორებით გაგზავნა' : passengerCount > 1 ? `ყველა ჯავშნის დადასტურება (${passengerCount})` : 'დადასტურება'}</button><button type="button" className="admin-call-reject" disabled={editingLocked} onClick={onReject}><X size={14} />უარი</button></div></div>}
      {entry?.error && <div className="admin-call-row-error" role="alert">{entry.error}</div>}{last && error && <div className="admin-call-row-error" role="alert">{error}</div>}
    </div></td>
  </tr>;
}

function ActiveCallBookings({ call, phone, entry, busy, onCancel, onRetry }: {
  call: CallInquiry; phone: string | null; entry?: ActiveBookingsEntry; busy: boolean;
  onCancel: (booking: Booking) => Promise<boolean>; onRetry: () => void;
}) {
  const [pendingId, setPendingId] = useState<number | null>(null);
  const context = `${call.phone || ''}:${phone || ''}`;
  useEffect(() => { setPendingId(null); }, [context]);
  useEffect(() => {
    if (pendingId !== null && entry?.bookings && !entry.bookings.some(booking => booking.id === pendingId)) setPendingId(null);
  }, [pendingId, entry?.bookings]);
  if (!entry || (entry.loading && !entry.bookings)) return <div className="admin-call-active-loading" role="status"><Loader2 size={16} className="admin-spin" />აქტიური ჯავშნები იტვირთება…</div>;
  if (!entry.error && !entry.bookings?.length) return null;
  const cancelDisabled = busy || entry.loading || !!entry.error;
  return <section className="admin-call-active-orders" aria-label="აქტიური ჯავშნები" aria-busy={entry.loading}>
    <header>აქტიური ჯავშნები<span>{entry.bookings?.length || 0}</span></header>
    {entry.error && <div className="admin-call-active-error" role="alert"><span>{entry.error}</span><button type="button" disabled={busy || entry.loading} onClick={onRetry}>ხელახლა ცდა</button></div>}
    {entry.bookings?.map(booking => {
      const day = booking.assignedDate || booking.requestedDate;
      const time = booking.assignedTime || booking.requestedTime;
      const formattedDate = day.split('-').reverse().join('/');
      return <article key={booking.id} className="admin-call-active-order" data-active-booking-id={booking.id}>
        <div className="admin-call-active-order-main"><strong>{formattedDate} · {time}</strong><span>{booking.bookingType && booking.bookingType !== 'passenger' ? <BookingTypeSummary {...booking} /> : `${booking.seats} ადგილი`}</span><span className={`admin-status ${booking.status === 'confirmed' ? 'confirmed' : 'waiting'}`}>{booking.status === 'confirmed' ? 'დადასტურებული' : 'ელოდება დადასტურებას'}</span></div>
        <div className="admin-call-active-order-address"><b>{directions[booking.direction]}</b> · {booking.direction === 'gori-tbilisi' ? booking.goriAddress : `${booking.pickupStopName || 'გაჩერება'} → ${booking.goriAddress}`}</div>
        <div className="admin-call-active-order-phones">#{String(booking.id).padStart(4, '0')} · ჯავშნის ნომერი: {formatPhone(booking.phone)}{booking.callerPhone && normalizePhone(booking.callerPhone) !== normalizePhone(booking.phone) && <span> · ზარის ნომერი: {formatPhone(booking.callerPhone)}</span>}</div>
        <BookingOptionsSummary luggage={booking.luggage} dog={booking.dog} seatPreference={booking.seatPreference} />
        {pendingId === booking.id ? <div className="admin-call-active-order-confirm" role="group" aria-label="ჯავშნის გაუქმების დადასტურება"><p>გაუქმდეს #{String(booking.id).padStart(4, '0')} ჯავშანი? <strong>{formattedDate} · {time} · {booking.bookingType && booking.bookingType !== 'passenger' ? <BookingTypeSummary {...booking} /> : `${booking.seats} ადგილი`}</strong></p><div><button type="button" className="admin-call-order-delete" disabled={cancelDisabled} onClick={async () => { if (await onCancel(booking)) setPendingId(null); }}>{busy ? <Loader2 size={18} className="admin-spin" /> : <X size={18} />}დიახ, გააუქმე</button><button type="button" className="admin-call-order-keep" disabled={busy} onClick={() => setPendingId(null)}>დატოვება</button></div></div> : <button type="button" className="admin-call-active-order-cancel" disabled={cancelDisabled} onClick={() => setPendingId(booking.id)}><X size={20} />ჯავშნის გაუქმება</button>}
      </article>;
    })}
  </section>;
}

function HistoryCallRow({ call, busy, onRestore }: { call: QueueCall; busy: boolean; onRestore: () => void }) {
  const profile = profileFor(call);
  return <tr data-call-id={call.id} data-call-phase={call.phase}><td data-label="ქალაქი">—</td><td data-label="ტელეფონი" className="admin-call-phone-cell"><strong>{call.phone ? formatPhone(call.phone) : 'დამალული ნომერი'}</strong></td><td data-label="მისამართი" className="admin-call-history-address">{profile?.goriPickupAddress || '—'}{profile?.pickupStopName && <small>თბილისი: {profile.pickupStopName}</small>}</td><td data-label="ჯავშანი" className="admin-call-booking-cell"><div className="admin-call-booking-controls"><CallMetadata call={call} /><button className="admin-restore-button" disabled={busy} onClick={onRestore}><History size={14} />აღდგენა</button></div></td></tr>;
}
