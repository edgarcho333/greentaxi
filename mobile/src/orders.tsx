import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import { ApiError, readOrder, type Snapshot, explain, type Receipt } from './api';
import { ids, receipt } from './vault';
import { observePush, enablePush, syncDevicePush } from './push';
import { syncReminders } from './reminders';
import { useToast } from './Toast';
import { useLanguage } from './language';
import { hapticSuccess, hapticWarning } from './haptics';

export type Item = { id: number; data?: Snapshot; at?: number; error?: string };
const lastKnown = 'ნაჩვენებია ბოლო ცნობილი მონაცემები. გადაამოწმეთ კავშირი და განაახლეთ ჯავშანი.';

export function hasDeparted(data: Snapshot, elapsed = 0) {
  const { date, time } = data.booking;
  return Date.parse(data.serverNow) + elapsed >= Date.parse(date + 'T' + time + ':00+04:00');
}

function useOrdersState() {
  const showToast = useToast();
  const { lang, t } = useLanguage();
  const langRef = useRef(lang);
  const toastRef = useRef(showToast);
  const tRef = useRef(t);
  useEffect(() => {
    langRef.current = lang;
    toastRef.current = showToast;
    tRef.current = t;
  }, [lang, showToast, t]);
  const [orders, setOrders] = useState<Item[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [limit, show] = useState(10);
  const generation = useRef(0);
  const focused = useRef<number | undefined>(undefined);
  const currentOrders = useRef<Item[]>([]);
  const notifyTransition = useCallback((prev: Snapshot | undefined, next: Snapshot) => {
    if (!prev || prev.booking.status !== 'waiting') return;
    const tr = tRef.current;
    if (next.booking.status === 'confirmed') {
      hapticSuccess();
      toastRef.current(
        tr(
          `ჯავშანი №${next.booking.id} დადასტურებულია · ${next.booking.time}`,
          `Booking #${next.booking.id} confirmed · ${next.booking.time}`,
          `Заказ №${next.booking.id} подтверждён · ${next.booking.time}`,
        ),
      );
    } else if (next.booking.staffDecision === 'rejected') {
      hapticWarning();
      toastRef.current(
        tr(
          `განაცხადი №${next.booking.id} უარყოფილია`,
          `Request #${next.booking.id} was declined`,
          `Заявка №${next.booking.id} отклонена`,
        ),
        'error',
      );
    }
  }, []);
  const track = useCallback((id?: number) => {
    focused.current = id;
  }, []);
  const apply = useCallback((data: Snapshot) => {
    ++generation.current;
    const item = { id: data.booking.id, data, at: performance.now() };
    const exists = currentOrders.current.some((o) => o.id === item.id);
    const updated = exists
      ? currentOrders.current.map((o) => (o.id === item.id ? item : o))
      : [item, ...currentOrders.current];
    currentOrders.current = updated;
    setOrders(updated);
    setBusy(false);
    void syncReminders(updated.flatMap((o) => (o.data ? [o.data] : [])));
  }, []);
  const refresh = useCallback(
    async function loadOrders(focusId = focused.current, automatic = false) {
      const current = ++generation.current;
      const fresh = () => current === generation.current;
      if (!automatic) setBusy(true);
      try {
        const saved = await ids();
        if (!fresh()) return;
        const selection = saved.slice(0, limit);
        if (focusId && saved.includes(focusId) && !selection.includes(focusId)) selection.unshift(focusId);
        const waiting: Receipt[] = [];
        const previous = new Map(currentOrders.current.map((o) => [o.id, o]));
        const load = async (id: number): Promise<Item> => {
          const existing = previous.get(id);
          if (
            automatic &&
            existing?.data &&
            !existing.error &&
            id !== focusId &&
            existing.data.booking.status !== 'waiting' &&
            (existing.data.booking.status === 'cancelled' ||
              hasDeparted(existing.data, Math.max(0, performance.now() - (existing.at ?? performance.now()))))
          )
            return existing;
          try {
            const link = await receipt(id);
            if (!link || link.id !== id) return { id, error: 'ჯავშნის პირადი ბმული ვერ მოიძებნა.' };
            const data = await readOrder(link);
            notifyTransition(existing?.data, data);
            if (data.booking.status === 'waiting') waiting.push(link);
            return { id, data, at: performance.now() };
          } catch (e) {
            // Never fall back to cached passenger details after access is denied.
            const temporary = !(e instanceof ApiError) || e.status >= 500 || [408, 429].includes(e.status);
            return temporary && existing?.data ? { ...existing, error: lastKnown } : { id, error: explain(e) };
          }
        };
        // A notification or tap should open its booking without waiting for the archive.
        if (focusId && selection.includes(focusId)) {
          const item = await load(focusId);
          if (!fresh()) return;
          previous.set(focusId, item);
          currentOrders.current = [...previous.values()];
          setOrders(currentOrders.current);
        }
        const rest = selection.filter((id) => id !== focusId);
        for (let start = 0; start < rest.length; start += 5) {
          if (!fresh()) return;
          const batch = await Promise.all(rest.slice(start, start + 5).map(load));
          for (const item of batch) previous.set(item.id, item);
        }
        if (!fresh()) return;
        const results = selection.map((id) => previous.get(id)!);
        currentOrders.current = results;
        setOrders(results);
        setMore(saved.length > limit);
        setError('');
        void syncReminders(results.flatMap((o) => (o.data ? [o.data] : [])));
        void syncDevicePush(langRef.current).catch(() => {});
        if (waiting.length)
          void enablePush(
            waiting,
            false,
            () => {
              if (fresh()) void loadOrders(focusId);
            },
            langRef.current,
          ).catch(() => {
            if (fresh()) setError('ყველა ჯავშანზე შეტყობინება ვერ ჩაირთო. გადაამოწმეთ სტატუსი აპში.');
          });
      } catch {
        if (fresh()) {
          currentOrders.current = currentOrders.current.map((o) => (o.data ? { ...o, error: lastKnown } : o));
          setOrders(currentOrders.current);
          setError('ჯავშნების წაკითხვა ვერ მოხერხდა. სცადეთ ხელახლა.');
        }
      } finally {
        if (fresh()) setBusy(false);
      }
    },
    [limit, notifyTransition],
  );

  const open = useCallback((id: number) => {
    // The focused ticket owns its initial refresh.
    router.navigate({ pathname: '/booking', params: { id: String(id) } });
  }, []);
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0);
    // iOS also reports 'inactive' -> 'active' for Control Center, Face ID and
    // permission dialogs. Refresh quietly, and only after a real background.
    let lastState = AppState.currentState;
    const active = AppState.addEventListener('change', (state) => {
      if (state === 'active' && lastState === 'background') void refresh(focused.current, true);
      if (state === 'active' || state === 'background') lastState = state;
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' || !AppState.currentState) {
        const hasWaiting = currentOrders.current.some((o) => o.data?.booking.status === 'waiting');
        if (hasWaiting) void refresh(focused.current, true);
      }
    }, 15000);
    const slowTimer = setInterval(() => {
      if (AppState.currentState === 'active' || !AppState.currentState) {
        if (currentOrders.current.length) void refresh(focused.current, true);
      }
    }, 60000);
    const stop = observePush(
      (id) => {
        void ids()
          .then((list) => {
            if (list.includes(id)) open(id);
          })
          .catch(() => {});
      },
      () => void refresh(focused.current, true),
    );
    return () => {
      clearTimeout(initial);
      active.remove();
      clearInterval(timer);
      clearInterval(slowTimer);
      stop?.();
    };
  }, [refresh, open]);
  return { orders, busy, error, open, refresh, more, apply, track, loadMore: () => show((x) => x + 10) };
}
const Context = createContext<ReturnType<typeof useOrdersState> | null>(null);
export function OrdersProvider({ children }: { children: ReactNode }) {
  const state = useOrdersState();
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function useOrders() {
  return useContext(Context)!;
}
