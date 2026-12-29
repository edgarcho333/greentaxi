import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import type { PassengerCancellationAlert } from '../../api';
import { formatPhone } from '../../../shared/phone';

type Counts = {
  website?: number;
  lastWebsiteId?: number | null;
  lastCreatedWebsiteId?: number | null;
  lastPassengerCancelId?: number | null;
  recentPassengerCancellations?: PassengerCancellationAlert[];
};
type Permission = NotificationPermission | 'unsupported';
const preferenceKey = 'greentaxi_website_booking_notifications';
const shownKey = 'greentaxi_website_booking_notifications_last_id';
const cancelShownKey = 'greentaxi_passenger_cancel_notifications_last_id';
const notificationTag = 'greentaxi-website-bookings';
const cancelNotificationTag = 'greentaxi-passenger-cancel';
const workerPath = '/admin-notifications-sw.js';
const positiveId = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
const permissionHelp = 'შეტყობინებები დაბლოკილია. ჩართეთ ნებართვა ბრაუზერის საიტის პარამეტრებში.';
const unavailableHelp = 'ამ ბრაუზერში შეტყობინებები მიუწვდომელია. გახსენით საიტი განახლებულ Chrome-ში HTTPS მისამართით.';

function permission(): Permission {
  try { return window.isSecureContext && 'Notification' in window ? Notification.permission : 'unsupported'; }
  catch { return 'unsupported'; }
}
function preference() {
  try { return localStorage.getItem(preferenceKey) === 'on' && permission() === 'granted'; }
  catch { return false; }
}
function savePreference(enabled: boolean) {
  try { localStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); } catch { /* Storage is optional. */ }
}
function lastShown() {
  try { return positiveId(Number(localStorage.getItem(shownKey))); } catch { return 0; }
}
function lastCancelShown() {
  try { return positiveId(Number(localStorage.getItem(cancelShownKey))); } catch { return 0; }
}
function cancelBody(item: PassengerCancellationAlert | undefined) {
  if (!item) return 'მგზავრმა გააუქმა ჯავშანი. გახსენით ისტორია.';
  const who = item.name?.trim() ? `${item.name.trim()} (${formatPhone(item.phone)})` : formatPhone(item.phone);
  const when = `${item.date.slice(8, 10)}/${item.date.slice(5, 7)} ${item.time}`;
  const kind = item.bookingType === 'parcel' ? 'გზავნილი' : item.bookingType === 'whole_car' ? 'მთლიანი მანქანა' : `${item.seats} ადგილი`;
  const prev = item.previousStatus === 'confirmed' ? 'დადასტურებული იყო' : 'ელოდებოდა დადასტურებას';
  return `${who} · ${when} · ${kind} (${prev})`;
}
function ownedRegistration(registration: ServiceWorkerRegistration | undefined): registration is ServiceWorkerRegistration {
  if (!registration) return false;
  try {
    const scope = new URL(registration.scope);
    const worker = registration.active ?? registration.waiting ?? registration.installing;
    return scope.origin === location.origin && scope.pathname.replace(/\/$/, '') === '/admin'
      && (!worker || new URL(worker.scriptURL).pathname === workerPath);
  } catch { return false; }
}

// Registration does not imply activation. In particular, the first Android
// notification must wait for this worker, rather than a different scope's ready.
function activated(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (registration.active?.state === 'activated') return Promise.resolve(registration);
  return new Promise((resolve, reject) => {
    const workers = new Set<ServiceWorker>();
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      registration.removeEventListener('updatefound', check);
      for (const worker of workers) worker.removeEventListener('statechange', check);
      if (error) reject(error); else resolve(registration);
    };
    const check = () => {
      if (registration.active?.state === 'activated') { finish(); return; }
      const worker = registration.installing ?? registration.waiting ?? registration.active;
      if (worker && !workers.has(worker)) {
        workers.add(worker); worker.addEventListener('statechange', check);
      }
      if (worker?.state === 'redundant') finish(new Error('notification_worker_unavailable'));
    };
    const timeout = window.setTimeout(() => finish(new Error('notification_worker_timeout')), 8000);
    registration.addEventListener('updatefound', check);
    check();
  });
}

export function useWebsiteBookingNotifications(onOpen: () => void, onOpenHistory?: () => void) {
  const [enabled, setEnabled] = useState(preference);
  const [currentPermission, setPermission] = useState<Permission>(permission);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enabledRef = useRef(enabled);
  const mounted = useRef(false);
  const activating = useRef(false);
  const generation = useRef(0);
  const baseline = useRef<number | undefined>(undefined);
  const cancelBaseline = useRef<number | undefined>(undefined);
  const latest = useRef({ pending: 0, count: 0 });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const registering = useRef<Promise<ServiceWorkerRegistration | null> | null>(null);
  const desktopNotification = useRef<Notification | null>(null);
  const cancelDesktopNotification = useRef<Notification | null>(null);
  const open = useRef(onOpen); open.current = onOpen;
  const openHistory = useRef(onOpenHistory); openHistory.current = onOpenHistory;

  const getRegistration = useCallback((): Promise<ServiceWorkerRegistration | null> => {
    if (registration.current?.active?.state === 'activated') return Promise.resolve(registration.current);
    if (registering.current) return registering.current;
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    const pending = (async () => {
      try {
        const existing = await navigator.serviceWorker.getRegistration('/admin');
        const value = ownedRegistration(existing) ? existing
          : await navigator.serviceWorker.register(workerPath, { scope: '/admin', updateViaCache: 'none' });
        registration.current = await activated(value);
        return registration.current;
      } catch { return null; }
    })();
    registering.current = pending;
    void pending.finally(() => { if (registering.current === pending) registering.current = null; });
    return pending;
  }, []);

  const closeNotifications = useCallback((before = Date.now()) => {
    const desktop = desktopNotification.current; desktopNotification.current = null;
    if (desktop) {
      desktop.onclick = null;
      try { desktop.close(); } catch { /* Notification APIs vary between browsers. */ }
    }
    // Do not register a worker merely to clean up, and never close another
    // application's notifications. A later enable/display survives this cleanup.
    void (async () => {
      try {
        const value = registration.current ?? ('serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration('/admin') : undefined);
        if (!ownedRegistration(value)) return;
        const notifications = await value.getNotifications({ tag: notificationTag });
        for (const notification of notifications) {
          if (notification.data?.type === notificationTag
              && (!notification.data.createdAt || notification.data.createdAt <= before)) notification.close();
        }
      } catch { /* Cleanup must not prevent logout or disabling notifications. */ }
    })();
  }, []);

  useEffect(() => {
    mounted.current = true;
    const refreshPermission = () => {
      const value = permission(); setPermission(value);
      if (enabledRef.current && value !== 'granted') {
        enabledRef.current = false; setEnabled(false); savePreference(false);
        generation.current++; closeNotifications();
      }
    };
    const changed = (event: StorageEvent) => {
      if (event.key !== preferenceKey) return;
      const value = event.newValue === 'on' && permission() === 'granted';
      enabledRef.current = value; setEnabled(value); setPermission(permission());
      if (!value) { generation.current++; closeNotifications(); }
    };
    const visible = () => { if (document.visibilityState === 'visible') refreshPermission(); };
    refreshPermission();
    window.addEventListener('focus', refreshPermission);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('storage', changed);
    return () => {
      mounted.current = false; generation.current++;
      window.removeEventListener('focus', refreshPermission);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('storage', changed);
      closeNotifications();
    };
  }, [closeNotifications]);

  const toggle = useCallback(async () => {
    if (activating.current) return;
    if (enabledRef.current) {
      enabledRef.current = false; setEnabled(false); savePreference(false);
      generation.current++; setError(''); closeNotifications(); return;
    }
    const value = permission(); setPermission(value); setError('');
    if (value === 'unsupported') { setError(unavailableHelp); return; }
    if (value === 'denied') { setError(permissionHelp); return; }
    activating.current = true; setBusy(true);
    const version = generation.current;
    try {
      // The permission prompt is invoked directly by this button's user gesture.
      // Mount, polling, focus and cross-tab updates never request permission.
      const granted = value === 'granted' ? value : await Notification.requestPermission();
      if (!mounted.current || generation.current !== version) return;
      setPermission(granted);
      if (granted !== 'granted') { setError(granted === 'denied' ? permissionHelp : 'ნებართვა არ გაცემულა. ჩასართავად დააჭირეთ ღილაკს.'); return; }
      enabledRef.current = true; setEnabled(true); savePreference(true);
      // Prepare Android's service worker without producing a test/backlog alert.
      void getRegistration();
    } catch {
      if (mounted.current) setError('შეტყობინებები ვერ ჩაირთო. სცადეთ ხელახლა ბრაუზერის პარამეტრების შემოწმების შემდეგ.');
    } finally { activating.current = false; if (mounted.current) setBusy(false); }
  }, [closeNotifications, getRegistration]);

  const observe = useCallback((counts: Counts) => {
    const cancelId = positiveId(counts.lastPassengerCancelId);
    const previousCancel = cancelBaseline.current;
    cancelBaseline.current = Math.max(previousCancel ?? 0, cancelId);
    if (previousCancel !== undefined && cancelId > previousCancel && enabledRef.current) {
      const cancelVersion = generation.current;
      const latestItem = counts.recentPassengerCancellations?.find(item => item.cancelId === cancelId)
        ?? counts.recentPassengerCancellations?.[0];
      queue.current = queue.current.catch(() => {}).then(async () => {
        if (!mounted.current || !enabledRef.current || generation.current !== cancelVersion || permission() !== 'granted' || lastCancelShown() >= cancelId) return;
        const worker = await getRegistration();
        if (!mounted.current || !enabledRef.current || generation.current !== cancelVersion || permission() !== 'granted' || lastCancelShown() >= cancelId) return;
        const options: NotificationOptions = {
          body: cancelBody(latestItem),
          icon: '/driver-icons/icon-192.png',
          tag: cancelNotificationTag,
          data: { type: cancelNotificationTag, createdAt: Date.now() },
          requireInteraction: true,
        };
        try {
          let shownByWorker = false;
          if (worker) {
            try {
              await worker.showNotification('GreenTaxi — მგზავრმა გააუქმა ჯავშანი', { ...options, renotify: true } as NotificationOptions);
              shownByWorker = true;
            } catch { /* Fallback to desktop Notification constructor. */ }
          }
          if (!shownByWorker && mounted.current && enabledRef.current) {
            cancelDesktopNotification.current?.close();
            const notification = new Notification('GreenTaxi — მგზავრმა გააუქმა ჯავშანი', options);
            cancelDesktopNotification.current = notification;
            notification.onclick = () => {
              notification.close(); window.focus();
              if (mounted.current) openHistory.current?.();
            };
          }
          try { localStorage.setItem(cancelShownKey, String(Math.max(lastCancelShown(), cancelId))); } catch { /* Optional storage. */ }
        } catch { /* Inline banner remains visible inside Admin. */ }
      });
    }

    const pending = positiveId(counts.lastWebsiteId);
    const previous = baseline.current;
    baseline.current = Math.max(previous ?? 0, pending, positiveId(counts.lastCreatedWebsiteId));
    latest.current = { pending, count: typeof counts.website === 'number' ? counts.website : 0 };
    // The all-public high-water ID makes restored/handled bookings silent, even
    // after an empty queue. Disabled periods also advance this independent baseline.
    if (previous === undefined || latest.current.count <= 0 || pending <= previous || !enabledRef.current) return;
    const version = generation.current;
    const stillCurrent = () => mounted.current && enabledRef.current && generation.current === version
      && latest.current.count > 0 && latest.current.pending === pending && permission() === 'granted';
    // Serialize asynchronous registration/display so overlapping polls cannot
    // deliver the same event twice. A newer snapshot can cancel a queued alert.
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!stillCurrent() || lastShown() >= pending) return;
      const worker = await getRegistration();
      if (!stillCurrent() || lastShown() >= pending) return;
      const createdAt = Date.now();
      const options: NotificationOptions = {
        body: 'საიტიდან ახალი განაცხადია. გახსენით საიტის ჯავშნები.',
        icon: '/driver-icons/icon-192.png', tag: notificationTag,
        data: { type: notificationTag, createdAt }, requireInteraction: true, silent: true,
      };
      try {
        let shownByWorker = false;
        if (worker) {
          try {
            await worker.showNotification('GreenTaxi — ახალი ჯავშანი', { ...options, renotify: true } as NotificationOptions);
            shownByWorker = true;
          } catch { /* Desktop browsers may still support the constructor fallback. */ }
        }
        if (!shownByWorker && stillCurrent()) {
          desktopNotification.current?.close();
          const notification = new Notification('GreenTaxi — ახალი ჯავშანი', options);
          desktopNotification.current = notification;
          notification.onclick = () => {
            notification.close(); window.focus();
            if (mounted.current && enabledRef.current) open.current();
          };
        }
        if (!stillCurrent()) { closeNotifications(createdAt); return; }
        try { localStorage.setItem(shownKey, String(Math.max(lastShown(), pending))); } catch { /* In-tab high-water still deduplicates. */ }
        if (mounted.current) setError('');
      } catch {
        if (stillCurrent()) setError('შეტყობინება ვერ გამოჩნდა. შეამოწმეთ ბრაუზერისა და ტელეფონის შეტყობინებების პარამეტრები.');
      }
    });
  }, [closeNotifications, getRegistration]);

  return { observe, enabled, permission: currentPermission, supported: currentPermission !== 'unsupported', busy, error, toggle };
}

export default function WebsiteBookingNotifications({ notifications }: { notifications: ReturnType<typeof useWebsiteBookingNotifications> }) {
  const active = notifications.enabled && notifications.permission === 'granted';
  const label = notifications.busy ? 'ნებართვის მოლოდინში…' : active ? 'შეტყობინებები ჩართულია' : 'შეტყობინებების ჩართვა';
  const status = notifications.error || (notifications.permission === 'denied' ? permissionHelp
    : !notifications.supported ? unavailableHelp
      : active ? 'შეტყობინებებისთვის ადმინისტრაციის ჩანართი ღია დატოვეთ.' : 'ახალი ჯავშანი გამოჩნდება ბრაუზერის შეტყობინებად.');
  return <div className="admin-website-notifications">
    <button type="button" className={`admin-website-notifications-toggle${active ? ' is-on' : ''}`}
      data-website-booking-notifications aria-pressed={active}
      aria-label={`საიტის ახალი ჯავშნების შეტყობინებები — ${active ? 'გამორთვა' : 'ჩართვა'}`}
      disabled={notifications.busy || !notifications.supported} onClick={() => void notifications.toggle()}>
      {active ? <Bell size={22} /> : <BellOff size={22} />}<span>{label}</span>
    </button>
    <span className={notifications.error || notifications.permission === 'denied' || !notifications.supported
      ? 'admin-website-notifications-error' : 'admin-website-notifications-note'} role="status">{status}</span>
  </div>;
}
