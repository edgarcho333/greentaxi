import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { ApiError, request } from '../api';
import { publicBookingUrl, type SavedPublicBookingLink } from './public-booking-links';
import './passenger-booking-push.css';

const preference = 'greentaxi_passenger_push_opt_in';
function optedIn() {
  try { return localStorage.getItem(preference) === 'yes'; } catch { return false; }
}
function remember(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(preference, 'yes');
    else localStorage.removeItem(preference);
  } catch { /* The current booking can still receive its notification. */ }
}
function iosBrowser() {
  return (/iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    && !(navigator as Navigator & { standalone?: boolean }).standalone && !matchMedia('(display-mode: standalone)').matches;
}
function supported() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
async function passengerWorker() {
  const registration = await navigator.serviceWorker.register('/passenger-sw.js', { scope: '/' });
  if (!registration.active) {
    const worker = registration.installing ?? registration.waiting;
    if (!worker) throw new Error('Passenger worker unavailable');
    await new Promise<void>((resolve, reject) => {
      const finish = (active: boolean) => {
        window.clearTimeout(timeout);
        worker.removeEventListener('statechange', changed);
        if (active) resolve();
        else reject(new Error('Passenger worker unavailable'));
      };
      const changed = () => {
        if (worker.state === 'activated') finish(true);
        else if (worker.state === 'redundant') finish(false);
      };
      const timeout = window.setTimeout(() => finish(false), 15_000);
      worker.addEventListener('statechange', changed);
      changed();
    });
  }
  return registration;
}
function applicationKey(text: string) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}

async function bind(link: SavedPublicBookingLink, subscription: PushSubscription, signal?: AbortSignal) {
  await request('/public/bookings/' + link.id + '/push', {
    method: 'PUT', headers: { Authorization: 'Bearer ' + link.token },
    body: JSON.stringify(subscription.toJSON()), signal,
  });
}
type Mode = 'preparing' | 'ready' | 'enabled' | 'busy' | 'denied' | 'error' | 'decided';
type Ready = { registration: ServiceWorkerRegistration; key: Uint8Array<ArrayBuffer>; subscription: PushSubscription | null };

export default function PassengerBookingPush({ link }: { link: SavedPublicBookingLink }) {
  const [mode, setMode] = useState<Mode>('preparing');
  const [retry, setRetry] = useState(0);
  const ready = useRef<Ready | null>(null);
  const lifecycle = useRef<AbortController | null>(null);
  const ios = iosBrowser();
  const hasPush = supported();
  useEffect(() => {
    if (ios || !hasPush) return;
    const controller = new AbortController();
    lifecycle.current = controller;
    ready.current = null;
    setMode('preparing');
    async function prepare() {
      if (Notification.permission === 'denied') { setMode('denied'); return; }
      try {
        const config = await request<{ publicKey: string | null }>('/public/push/config', { signal: controller.signal });
        if (!config.publicKey) throw new Error('Push unavailable');
        const registration = await passengerWorker();
        const subscription = await registration.pushManager.getSubscription();
        if (controller.signal.aborted) return;
        ready.current = { registration, subscription, key: applicationKey(config.publicKey) };
        if (subscription && Notification.permission === 'granted' && optedIn()) {
          await bind(link, subscription, controller.signal);
          if (!controller.signal.aborted) setMode('enabled');
        } else {
          if (!subscription || Notification.permission !== 'granted') remember(false);
          setMode('ready');
        }
      } catch (error) {
        if (!controller.signal.aborted) setMode(error instanceof ApiError && error.code === 'BOOKING_DECIDED' ? 'decided' : 'error');
      }
    }
    void prepare();
    return () => controller.abort();
  }, [ios, hasPush, retry, link.id, link.token]);

  async function enable() {
    const prepared = ready.current, signal = lifecycle.current?.signal;
    if (!prepared || !signal || signal.aborted || mode !== 'ready') return;
    setMode('busy');
    try {
      // subscribe() requests permission itself. Invoke it in the tap handler so iOS
      // still has transient user activation when it opens the permission prompt.
      const subscription = prepared.subscription ?? await prepared.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: prepared.key });
      if (signal.aborted) return;
      prepared.subscription = subscription;
      await bind(link, subscription, signal);
      if (!signal.aborted) { remember(true); setMode('enabled'); }
    } catch (error) {
      if (!signal.aborted) {
        if (Notification.permission === 'denied') setMode('denied');
        else if (error instanceof DOMException && error.name === 'NotAllowedError') setMode('ready');
        else setMode(error instanceof ApiError && error.code === 'BOOKING_DECIDED' ? 'decided' : 'error');
      }
    }
  }

  async function disable() {
    const prepared = ready.current, signal = lifecycle.current?.signal;
    if (!prepared?.subscription || !signal || signal.aborted || mode !== 'enabled') return;
    setMode('busy');
    const endpoint = prepared.subscription.endpoint;
    try {
      if (!await prepared.subscription.unsubscribe() && await prepared.registration.pushManager.getSubscription()) throw new Error('Unsubscribe failed');
      remember(false);
      prepared.subscription = null;
      // Android/iOS have already revoked delivery. Release this booking's device slot
      // when connected; an expired endpoint can also be removed by the sender.
      const cleanup = new AbortController();
      const timeout = window.setTimeout(() => cleanup.abort(), 4_000);
      try {
        await request('/public/bookings/' + link.id + '/push', {
          method: 'DELETE', headers: { Authorization: 'Bearer ' + link.token },
          body: JSON.stringify({ endpoint }), signal: cleanup.signal,
        });
      } catch { /* The browser-side opt-out still applies. */ }
      finally { window.clearTimeout(timeout); }
      if (!signal.aborted) setMode('ready');
    } catch { if (!signal.aborted) setMode('error'); }
  }

  return <section className="passenger-booking-push" aria-label="ჯავშნის შეტყობინებები">
    <h3><Bell size={19} aria-hidden="true" />ჯავშნის შეტყობინებები</h3>
    {ios ? <p>iPhone-ზე (iOS 16.4 ან უფრო ახალი) დააკოპირეთ ქვემოთ მოცემული პირადი ბმული. გახსენით Green Taxi მთავარი ეკრანიდან, ჩასვით ბმული „ჩემი ჯავშნების“ გვერდზე და ჩართეთ შეტყობინებები.</p>
      : !hasPush ? <p>ამ ბრაუზერში შეტყობინებები მიუწვდომელია. ჯავშნის პასუხი პირადი ბმულით გადაამოწმეთ.</p>
      : <>{mode === 'decided' ? <p role="status">ოპერატორმა უკვე განიხილა განაცხადი. <a href={publicBookingUrl(link)}>ნახეთ ჯავშნის სტატუსი</a></p>
        : mode === 'enabled' ? <><p role="status">შეტყობინებები ჩართულია ამ მოწყობილობაზე.</p><button type="button" onClick={() => void disable()}>შეტყობინებების გამორთვა</button></>
        : mode === 'denied' ? <p role="status">შეტყობინებები დაბლოკილია. ჩართეთ ბრაუზერის ან ტელეფონის პარამეტრებში და განაახლეთ გვერდი.</p>
        : mode === 'error' ? <><p role="status">შეტყობინებები ვერ ჩაირთო. სცადეთ ხელახლა ან გადაამოწმეთ პასუხი პირადი ბმულით.</p><button type="button" onClick={() => setRetry(value => value + 1)}>ხელახლა ცდა</button></>
        : <><p>მიიღეთ პასუხი, როცა ოპერატორი დაადასტურებს ან უარყოფს თქვენს განაცხადს. არჩევანი ამ მოწყობილობაზე შემდეგ ჯავშნებზეც გავრცელდება.</p>
          <button type="button" disabled={mode !== 'ready'} onClick={() => void enable()}>{mode === 'busy' ? 'გთხოვთ, მოიცადოთ…' : 'შეტყობინებების ჩართვა'}</button></>}</>}
  </section>;
}
