import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Clock3, Dog, LoaderCircle, Luggage, MapPin, Phone, RefreshCw, X } from 'lucide-react';
import { ApiError, directions, request, type PublicBookingManagement as Snapshot } from '../api';
import { PUBLIC_BOOKING_OFFICE_PHONE } from '../../shared/public-booking';
import { formatPhone } from '../../shared/phone';
import PublicBookingAccessCard from './PublicBookingAccessCard';
import { parsePublicBookingLink, publicBookingUrl, readPublicBookingLinks, rememberPublicBookingLink, PUBLIC_BOOKING_LINKS_KEY, type SavedPublicBookingLink } from './public-booking-links';
import './public-booking-management.css';

const statusLabels = { waiting: 'ელოდება დადასტურებას', confirmed: 'დადასტურებულია', cancelled: 'გაუქმებულია' };
const statusLabel = (booking: Snapshot['booking']) => booking.staffDecision === 'rejected' ? 'უარყოფილია' : statusLabels[booking.status];
const typeLabel = (booking: Snapshot['booking']) => booking.bookingType === 'parcel' ? 'გზავნილი' : booking.bookingType === 'whole_car' ? 'მთლიანი მანქანა' : `${booking.seats} ადგილი`;
const officeHref = `tel:+995${PUBLIC_BOOKING_OFFICE_PHONE}`;
const officeLabel = formatPhone(PUBLIC_BOOKING_OFFICE_PHONE);
const dateLabel = (date: string) => date.split('-').reverse().join('/');
function deadlineLabel(value: string) { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tbilisi', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)); }
function endpoint(link: SavedPublicBookingLink) { return `/public/bookings/${link.id}`; }
const authorization = (link: SavedPublicBookingLink) => ({ Authorization: `Bearer ${link.token}` });
const message = (cause: unknown) => cause instanceof Error ? cause.message : 'მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.';
function validateSnapshot(data: Snapshot, id: number) {
  if (data?.booking?.id !== id || !Number.isFinite(Date.parse(data.serverNow)) || typeof data.cancellation?.allowed !== 'boolean' || !['waiting', 'confirmed', 'cancelled'].includes(data.booking.status)) throw new Error('ჯავშნის ინფორმაცია ვერ გადამოწმდა.');
}

function SavedBookingCard({ link, refresh }: { link: SavedPublicBookingLink; refresh: number }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController(); setSnapshot(null); setError('');
    request<Snapshot>(endpoint(link), { headers: authorization(link), signal: controller.signal, cache: 'no-store' }).then(data => { if (!controller.signal.aborted) { validateSnapshot(data, link.id); setSnapshot(data); } }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof ApiError && cause.status === 404 ? 'პირადი ბმული აღარ არის ხელმისაწვდომი.' : 'ინფორმაცია ვერ ჩაიტვირთა. გახსენით ჯავშანი ან სცადეთ განახლება.'); });
    return () => controller.abort();
  }, [link.id, link.token, refresh]);
  return <article className="public-saved-booking" data-saved-public-booking={link.id}><div><h2>ჯავშანი №{link.id}</h2>{snapshot ? <><p><CalendarDays size={18} />{dateLabel(snapshot.booking.date)} · {snapshot.booking.time}</p><p>{directions[snapshot.booking.direction]} · {typeLabel(snapshot.booking)}</p><span className={`public-booking-status is-${snapshot.booking.status}`}>{statusLabel(snapshot.booking)}</span></> : error ? <p className="public-management-inline-error">{error}</p> : <p role="status"><LoaderCircle size={18} className="booking-spinner" />იტვირთება…</p>}</div><a className="public-management-button secondary" href={publicBookingUrl(link)}>ნახვა / გაუქმება<ArrowRight size={18} /></a></article>;
}

function notificationBookingId() {
  if (window.location.search || !/^\/booking\/?$/.test(window.location.pathname)) return null;
  const match = /^#notification-([1-9]\d*)$/.exec(window.location.hash);
  const id = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(id) ? id : null;
}

function ImportBookingLink({ notificationId }: { notificationId: number | null }) {
  const [input, setInput] = useState(''), [invalid, setInvalid] = useState(false);
  function open(event: FormEvent) {
    event.preventDefault();
    const link = parsePublicBookingLink(input.trim(), notificationId ?? undefined);
    if (!link) { setInvalid(true); return; }
    window.location.assign(publicBookingUrl(link));
  }
  return <details className="passenger-booking-import" open={notificationId !== null || undefined}>
    <summary>პირადი ბმულით ჯავშნის გახსნა</summary>
    <form onSubmit={open}>
      <label htmlFor="passenger-private-link">ჩასვით ჯავშნის სრული პირადი ბმული</label>
      <input id="passenger-private-link" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} required value={input}
        aria-invalid={invalid || undefined} onChange={event => { setInput(event.target.value); setInvalid(false); }} />
      {invalid && <p role="alert">გადაამოწმეთ ჯავშნის პირადი ბმული და სცადეთ ხელახლა.</p>}
      <button type="submit">ჯავშნის გახსნა</button>
    </form>
  </details>;
}

export default function PublicBookingManagement() {
  const [link, setLink] = useState(() => parsePublicBookingLink(window.location.href));
  const isList = /^\/booking\/?$/.test(window.location.pathname);
  const [saved, setSaved] = useState(readPublicBookingLinks);
  const notificationId = notificationBookingId();
  useEffect(() => {
    const target = notificationId === null ? undefined : saved.find(item => item.id === notificationId);
    if (target) window.location.replace(publicBookingUrl(target));
  }, [notificationId, saved]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null), [loading, setLoading] = useState(!!link), [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState(false), [serverTime, setServerTime] = useState(0);
  const sequence = useRef(0), mounted = useRef(true), busyRef = useRef(false), confirmRef = useRef(false);
  const loadController = useRef<AbortController | null>(null), clock = useRef<{ timestamp: number; received: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  confirmRef.current = confirm;
  const booking = snapshot?.booking;
  const deadline = snapshot?.cancellation.deadline ? Date.parse(snapshot.cancellation.deadline) : null;
  const canCancel = !!snapshot?.cancellation.allowed && booking?.status !== 'cancelled' && (booking?.status === 'waiting' || deadline !== null && Number.isFinite(deadline) && serverTime <= deadline);
  const late = booking?.status === 'confirmed' && !canCancel;

  useEffect(() => {
    mounted.current = true;
    const changed = () => { setSaved(readPublicBookingLinks()); sequence.current++; loadController.current?.abort(); setSnapshot(null); setError(''); setConfirm(false); setBusy(false); busyRef.current = false; clock.current = null; setLink(parsePublicBookingLink(window.location.href)); setRefresh(value => value + 1); };
    const storage = (event: StorageEvent) => { if (event.key === PUBLIC_BOOKING_LINKS_KEY) setSaved(readPublicBookingLinks()); };
    window.addEventListener('hashchange', changed); window.addEventListener('popstate', changed); window.addEventListener('storage', storage);
    return () => { mounted.current = false; sequence.current++; loadController.current?.abort(); window.removeEventListener('hashchange', changed); window.removeEventListener('popstate', changed); window.removeEventListener('storage', storage); };
  }, []);
  function accept(data: Snapshot) {
    setSnapshot(data); const received = performance.now(), timestamp = Date.parse(data.serverNow);
    const projected = clock.current ? clock.current.timestamp + received - clock.current.received : timestamp;
    clock.current = { timestamp: Math.max(timestamp, projected), received }; setServerTime(clock.current.timestamp);
  }
  useEffect(() => {
    if (!link || isList) { setLoading(false); return; }
    const epoch = ++sequence.current, controller = new AbortController(); loadController.current = controller; setLoading(true); setError('');
    request<Snapshot>(endpoint(link), { headers: authorization(link), signal: controller.signal, cache: 'no-store' }).then(data => {
      if (!mounted.current || controller.signal.aborted || epoch !== sequence.current) return;
      validateSnapshot(data, link.id);
      accept(data); rememberPublicBookingLink(link);
    }).catch(cause => { if (mounted.current && !controller.signal.aborted && epoch === sequence.current) { setError(cause instanceof ApiError && cause.status === 404 ? 'პირადი ბმული არასწორია ან აღარ არის ხელმისაწვდომი.' : message(cause)); if (cause instanceof ApiError && cause.status === 404) setSnapshot(null); } }).finally(() => { if (mounted.current && !controller.signal.aborted && epoch === sequence.current) setLoading(false); });
    return () => controller.abort();
  }, [link?.id, link?.token, isList, refresh]);
  useEffect(() => {
    let timer: number;
    const tick = () => { const current = clock.current ? clock.current.timestamp + performance.now() - clock.current.received : 0; if (current) setServerTime(current); const remaining = deadline !== null && deadline >= current ? deadline - current + 1 : 30_000; timer = window.setTimeout(tick, Math.min(30_000, Math.max(1, remaining))); };
    tick(); return () => window.clearTimeout(timer);
  }, [deadline, snapshot]);
  useEffect(() => { if (confirm && !busy && !canCancel) setConfirm(false); }, [confirm, busy, canCancel]);
  useEffect(() => { if (booking?.status === 'cancelled') heading.current?.focus(); }, [booking?.status]);
  useEffect(() => {
    const reload = () => { if (document.visibilityState !== 'hidden' && !busyRef.current && !confirmRef.current) setRefresh(value => value + 1); };
    const timer = !isList && link ? window.setInterval(reload, 60_000) : undefined;
    window.addEventListener('focus', reload); document.addEventListener('visibilitychange', reload);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', reload); document.removeEventListener('visibilitychange', reload); };
  }, [isList, link?.id, link?.token]);

  async function cancel() {
    if (!link || !canCancel || busyRef.current) return;
    const current = link, epoch = ++sequence.current; loadController.current?.abort(); busyRef.current = true; setBusy(true); setLoading(false); setError('');
    try {
      const data = await request<Snapshot>(`${endpoint(current)}/cancel`, { method: 'POST', headers: authorization(current), body: '{}' });
      if (mounted.current && epoch === sequence.current) { validateSnapshot(data, current.id); accept(data); setConfirm(false); }
    } catch (cause) {
      if (mounted.current && epoch === sequence.current) { setConfirm(false); setError(cause instanceof ApiError && cause.code === 'DEPARTURE_TOO_CLOSE' ? 'რეისამდე 1 საათზე ნაკლებია. გაუქმებისთვის დაუკავშირდით ოფისს.' : 'გაუქმების პასუხი ვერ მივიღეთ. გადაამოწმეთ ჯავშანი ან სცადეთ ხელახლა.'); setRefresh(value => value + 1); }
    } finally { if (mounted.current && epoch === sequence.current) { busyRef.current = false; setBusy(false); } }
  }

  return <div className="public-booking-management"><header className="public-management-header"><a className="public-management-brand" href="/"><img src="/brand-mark.png" alt="" width={32} height={32} style={{ objectFit: 'contain' }} /><span>Green<strong>Taxi</strong></span></a><a href="/">ახალი განაცხადი<ArrowRight size={18} /></a></header><main className="public-management-main">
    <a className="public-management-back" href={isList ? '/' : '/booking'}><ArrowLeft size={18} />{isList ? 'დაჯავშნაზე დაბრუნება' : 'ჩემი ჯავშნები'}</a>
    <div className="public-management-title"><h1 ref={heading} tabIndex={-1}>{isList ? 'ჩემი ჯავშნები' : booking?.staffDecision === 'rejected' ? 'განაცხადი უარყოფილია' : booking?.status === 'cancelled' ? 'ჯავშანი გაუქმებულია' : 'ჯავშნის მართვა'}</h1><button type="button" className="public-management-refresh" disabled={loading || busy} onClick={() => { setSaved(readPublicBookingLinks()); setRefresh(value => value + 1); }}><RefreshCw size={18} />განახლება</button></div>
    {isList ? <><p className="public-management-intro">ამ ბრაუზერში შენახული ბოლო 20 განაცხადი. სხვა ტელეფონზე ჯავშნის გასახსნელად გამოიყენეთ თქვენი პირადი ბმული.</p><ImportBookingLink notificationId={notificationId} />{saved.length ? <div className="public-saved-bookings">{saved.map(item => <SavedBookingCard key={item.id} link={item} refresh={refresh} />)}</div> : <div className="public-management-empty"><CalendarDays size={34} /><h2>შენახული განაცხადები ჯერ არ არის</h2><p>განაცხადის გაგზავნის შემდეგ აქ შეინახება მისი პირადი ბმული.</p><a className="public-management-button" href="/">ახალი განაცხადი<ArrowRight size={19} /></a></div>}</> : !link ? <div className="public-management-error" role="alert"><h2>გახსენით ჯავშნის პირადი ბმული</h2><p>ჯავშნის სანახავად საჭიროა განაცხადის შემდეგ მიღებული სრული პირადი ბმული.</p><a href="/booking">ამ ბრაუზერში შენახული ჯავშნები</a></div> : <>
      {error && <div className="public-management-error" role="alert">{error}<button type="button" disabled={busy || loading} onClick={() => setRefresh(value => value + 1)}>ხელახლა ცდა</button></div>}
      {loading && !snapshot ? <div className="public-management-loading" role="status"><LoaderCircle className="booking-spinner" size={26} />ჯავშანი იტვირთება…</div> : snapshot && booking && <>
        {booking.status === 'cancelled' && <p className="public-management-cancelled"><CheckCircle2 size={25} />{booking.staffDecision === 'rejected' ? 'ოპერატორმა თქვენი განაცხადი უარყო.' : 'თქვენი ჯავშანი გაუქმებულია.'}</p>}
        <article className="public-management-details" aria-label="ჩემი ჯავშნის დეტალები"><div className="public-management-details-heading"><span>ჯავშანი №{booking.id}</span><span className={`public-booking-status is-${booking.status}`}>{statusLabel(booking)}</span></div><h2>{directions[booking.direction]}</h2><dl><div><dt><CalendarDays size={19} />დღე და დრო</dt><dd>{dateLabel(booking.date)} · <strong>{booking.time}</strong></dd></div><div><dt><Phone size={19} />ტელეფონი</dt><dd>{formatPhone(booking.phone)}</dd></div><div><dt><MapPin size={19} />{booking.direction === 'gori-tbilisi' ? 'აყვანის მისამართი' : 'ჩასხდომის ადგილი'}</dt><dd>{booking.direction === 'gori-tbilisi' ? booking.goriAddress : booking.pickupStopName || 'თბილისი'}</dd></div><div><dt>ჩამოსვლა</dt><dd>{booking.direction === 'gori-tbilisi' ? `${booking.didubeName}${booking.didubeAddress ? ` · ${booking.didubeAddress}` : ''}` : booking.goriAddress}</dd></div><div><dt>სერვისი</dt><dd>{typeLabel(booking)}</dd></div>{(booking.luggage || booking.dog) && <div><dt>დამატებით</dt><dd className="public-management-services">{booking.luggage && <span><Luggage size={18} />ბარგი</span>}{booking.dog && <span><Dog size={18} />ძაღლი</span>}</dd></div>}</dl></article>
        {booking.status !== 'cancelled' && <section className={`public-cancellation-card${late ? ' is-late' : ''}`} aria-label="გაუქმების პირობები"><h2><Clock3 size={22} />გაუქმების პირობები</h2>{booking.status === 'waiting' ? <p>განაცხადი ჯერ ელოდება დადასტურებას. მისი გაუქმება შეგიძლიათ უფასოდ ნებისმიერ დროს.</p> : canCancel ? <p>დადასტურებული ჯავშნის უფასოდ გაუქმება შეგიძლიათ რეისამდე სულ მცირე 1 საათით ადრე{snapshot.cancellation.deadline ? ` — ${deadlineLabel(snapshot.cancellation.deadline)}-მდე` : ''}.</p> : <><p>რეისამდე 1 საათზე ნაკლებია. ონლაინ გაუქმება აღარ არის ხელმისაწვდომი.</p><p><strong>გვიანი გაუქმებისას მგზავრობის საფასური გადასახდელია.</strong> დაუკავშირდით ოფისს.</p></>}{canCancel && <button type="button" className="public-management-button danger" disabled={busy || loading} onClick={() => setConfirm(true)}>ჯავშნის გაუქმება</button>}</section>}
        <PublicBookingAccessCard link={link} waiting={booking.status === 'waiting'} />
      </>}
    </>}
    <section className="public-office-card"><div><h2>დახმარება და ოფისი</h2><p>დაგვირეკეთ ჯავშნის ან გაუქმების საკითხებზე.</p></div><a href={officeHref}><Phone size={22} />{officeLabel}</a></section>
  </main>{confirm && snapshot && <CancelConfirmation snapshot={snapshot} busy={busy} onClose={() => setConfirm(false)} onConfirm={() => { void cancel(); }} />}</div>;
}

function CancelConfirmation({ snapshot, busy, onClose, onConfirm }: { snapshot: Snapshot; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLElement>(null), close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; close.current?.focus();
    return () => { document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []), first = buttons[0], last = buttons.at(-1);
      if (!first || !last) { event.preventDefault(); dialog.current?.focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, [busy, onClose]);
  return <div className="public-cancel-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}><section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="ჯავშნის გაუქმება" className="public-cancel-dialog"><header><h2>გააუქმოთ ჯავშანი?</h2><button ref={close} type="button" disabled={busy} aria-label="დახურვა" onClick={onClose}><X size={22} /></button></header><p>{directions[snapshot.booking.direction]} · {dateLabel(snapshot.booking.date)} · <strong>{snapshot.booking.time}</strong></p><p>გაუქმების შემდეგ ეს ჯავშანი აღარ იქნება მოქმედი.</p><footer><button type="button" disabled={busy} className="public-management-button secondary" onClick={onClose}>დაბრუნება</button><button type="button" disabled={busy} className="public-management-button danger" onClick={onConfirm}>{busy ? <LoaderCircle size={20} className="booking-spinner" /> : null}დიახ, გაუქმება</button></footer></section></div>;
}
