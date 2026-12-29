import { BookingTypeFields, BookingTypeSummary, type BookingTypeValue } from './admin/BookingTypeFields';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, ArrowRightLeft, BarChart3, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Clock3, Edit3, Globe, History, Inbox, Loader2, LogOut, MapPin, Menu, MoreHorizontal, Phone, Plus, Printer, RefreshCw, Search, Settings, Trash2, Users, X } from 'lucide-react';
import { ApiError, addDays, directions, request, today, type Analytics, type Booking, type CallInquiry, type Direction, type PassengerCancellationAlert, type PublicConfig, type Schedule, type User } from '../api';
import AdminSettings from './admin/AdminSettings';
import CallQueue from './admin/CallQueue';
import BookingPrint from './admin/BookingPrint';
import Passengers from './admin/Passengers';
import TripCapacity from './admin/TripCapacity';
import WebsiteBookings from './admin/WebsiteBookings';
import WebsiteBookingSound, { useWebsiteBookingSound } from './admin/WebsiteBookingSound';
import WebsiteBookingNotifications, { useWebsiteBookingNotifications } from './admin/WebsiteBookingNotifications';
import CallPhoneStatus from './admin/CallPhoneStatus';
import usePassengerProfile, { canonicalPassengerPhone } from './admin/usePassengerProfile';
import SavedAddressPicker, { savedGoriAddresses } from './admin/SavedAddressPicker';
import { BookingOptions, BookingOptionsSummary, type BookingOptionsValue } from './admin/BookingOptions';
import sidebarNight from '../assets/sidebar-night.webp';
import { formatPhone, normalizePhone, phoneDialNumber } from '../../shared/phone';
import { groupTravelBookings } from '../../shared/travel-groups';
import './admin.css';
import './admin-reference.css';
import './admin-booking-form.css';
import './operator-accessibility.css';
import './admin/website-queue-trigger.css';

type View = 'scheduled' | 'incoming' | 'passengers' | 'analytics' | 'settings' | 'history';
type Modal = { kind: 'create'; inquiry?: CallInquiry } | { kind: 'edit' | 'confirm' | 'move' | 'delete' | 'restore'; booking: Booking };
type BookingFields = BookingTypeValue & BookingOptionsValue & { phone: string; callerPhone: string; seats: number; direction: Direction; requestedDate: string; requestedTime: string; goriAddress: string; pickupStopId: number | null };
const titles: Record<View, string> = { scheduled: 'ჯავშნები', incoming: 'შემოსული განაცხადები', passengers: 'მგზავრები', analytics: 'ანალიტიკა', settings: 'პარამეტრები', history: 'წაშლილი ჯავშნების ისტორია' };
const nav: { view: View; label: string; icon: typeof CalendarDays }[] = [
  { view: 'scheduled', label: 'ჯავშნები', icon: CalendarDays },
  { view: 'incoming', label: 'შემოსული', icon: Inbox },
  { view: 'passengers', label: 'მგზავრები', icon: Users },
  { view: 'analytics', label: 'ანალიტიკა', icon: BarChart3 },
  { view: 'settings', label: 'პარამეტრები', icon: Settings },
  { view: 'history', label: 'ისტორია', icon: History },
];
const georgianMonths = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit' }) { const [year, month, day] = date.split('-'); if (options.month === 'long') return `${Number(day)} ${georgianMonths[Number(month) - 1]}${options.year ? ` ${year}` : ''}`; return `${day}/${month}${options.year ? `/${year}` : ''}`; }
function query(values: Record<string, string | undefined>) { const params = new URLSearchParams(); Object.entries(values).forEach(([key, value]) => { if (value) params.set(key, value); }); return params.toString(); }
function errorMessage(error: unknown) { return error instanceof Error ? error.message : 'მოთხოვნა ვერ შესრულდა. სცადეთ ხელახლა.'; }
function statusLabel(booking: Booking) {
  if (booking.deletedAt && booking.cancelledByPassenger) return 'მგზავრმა გააუქმა';
  if (booking.deletedAt) return 'წაშლილი';
  return booking.status === 'confirmed' ? 'დადასტურებული' : 'ელოდება დადასტურებას';
}
const seenCancelStorageKey = 'greentaxi_admin_seen_passenger_cancel_id';
function loadSeenCancelId() {
  try {
    const value = Number(localStorage.getItem(seenCancelStorageKey));
    return Number.isSafeInteger(value) && value > 0 ? value : 0;
  } catch { return 0; }
}
function bookingIdentity(booking: Booking) { return booking.name?.trim() || `#${String(booking.id).padStart(4, '0')}`; }
function bookingActionIdentity(booking: Booking) { return booking.name?.trim() || formatPhone(booking.phone) || bookingIdentity(booking); }
function dashboardLocation(): { view: View; passengerPhone: string | null } {
  const path = window.location.pathname.startsWith('/admin') ? window.location.pathname : `/${window.location.hash.replace(/^#/, '')}`;
  const match = /^\/admin\/passengers(?:\/([^/]+))?\/?$/.exec(path);
  if (match) {
    let phone: string | null = match[1] || null;
    try { if (phone) phone = decodeURIComponent(phone); } catch { /* Invalid URL is handled by the protected detail endpoint. */ }
    return { view: 'passengers', passengerPhone: phone };
  }
  const savedView = window.history.state?.greenTaxiView;
  return { view: nav.some(item => item.view === savedView) ? savedView : 'scheduled', passengerPhone: null };
}
function dashboardUrl(view: View, phone: string | null = null) {
  const path = view === 'passengers' ? `/admin/passengers${phone === null ? '' : `/${encodeURIComponent(phone)}`}` : '/admin';
  return window.location.pathname.startsWith('/admin') ? path : `#${path.slice(1)}`;
}

export default function AdminDashboard({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [location, setLocation] = useState(dashboardLocation);
  const { view, passengerPhone } = location;
  const [direction, setDirection] = useState<Direction>('gori-tbilisi');
  const [date, setDate] = useState(today);
  const [dateStart, setDateStart] = useState(today);
  const [time, setTime] = useState('');
  const [search, setSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [incomingCount, setIncomingCount] = useState(0);
  const [websiteCount, setWebsiteCount] = useState(0);
  const [websiteOpen, setWebsiteOpen] = useState(false);
  const [websiteNotice, setWebsiteNotice] = useState('');
  const latestWebsiteId = useRef<number | null | undefined>(undefined);
  const latestPassengerCancelId = useRef<number | undefined>(undefined);
  const [recentCancellations, setRecentCancellations] = useState<PassengerCancellationAlert[]>([]);
  const [seenCancelId, setSeenCancelId] = useState(loadSeenCancelId);
  const websiteSound = useWebsiteBookingSound();
  const observeWebsiteSound = websiteSound.observe;
  const openWebsiteBookings = useCallback(() => { setWebsiteNotice(''); setWebsiteOpen(true); }, []);
  const openHistoryFromAlert = useCallback(() => {
    setLocation({ view: 'history', passengerPhone: null });
    setMobileNav(false);
    setMenuId(null);
    window.history.pushState({ greenTaxiView: 'history' }, '', dashboardUrl('history'));
  }, []);
  const websiteNotifications = useWebsiteBookingNotifications(openWebsiteBookings, openHistoryFromAlert);
  const observeWebsiteNotifications = websiteNotifications.observe;
  const unseenCancellations = recentCancellations.filter(item => item.cancelId > seenCancelId);
  const acknowledgeCancellations = useCallback(() => {
    const maxId = recentCancellations.reduce((max, item) => Math.max(max, item.cancelId), seenCancelId);
    setSeenCancelId(maxId);
    try { localStorage.setItem(seenCancelStorageKey, String(maxId)); } catch { /* Optional storage. */ }
  }, [recentCancellations, seenCancelId]);
  const backgroundWebsiteAlerts = websiteNotifications.enabled || (websiteSound.enabled && websiteSound.ready);
  const [config, setConfig] = useState<PublicConfig>({ stops: [], didubeName: 'დიდუბე', didubeAddress: '' });
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [modal, setModal] = useState<Modal | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [menuId, setMenuId] = useState<number | null>(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const listSequence = useRef(0);
  const timeStrip = useRef<HTMLDivElement>(null);
  const referenceView = view === 'scheduled' || view === 'incoming' || view === 'history';
  const dates = Array.from({ length: 8 }, (_, index) => addDays(dateStart, index));
  const selectedSchedule = schedules.find(item => item.date === date);
  const reload = useCallback(() => setRefresh(value => value + 1), []);

  useEffect(() => {
    const update = () => { setLocation(dashboardLocation()); setMobileNav(false); setMenuId(null); };
    window.addEventListener('popstate', update); window.addEventListener('hashchange', update);
    return () => { window.removeEventListener('popstate', update); window.removeEventListener('hashchange', update); };
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('websiteBookings') === '1') {
      openWebsiteBookings(); url.searchParams.delete('websiteBookings');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    } else if (url.searchParams.get('history') === '1') {
      openHistoryFromAlert(); url.searchParams.delete('history');
      window.history.replaceState({ greenTaxiView: 'history' }, '', `${url.pathname}${url.search}${url.hash}`);
    }
    const serviceWorkers = navigator.serviceWorker;
    if (!serviceWorkers) return;
    const open = (event: MessageEvent) => {
      if (event.data?.type === 'GREENTAXI_OPEN_WEBSITE_BOOKINGS') openWebsiteBookings();
      else if (event.data?.type === 'GREENTAXI_OPEN_HISTORY') openHistoryFromAlert();
    };
    serviceWorkers.addEventListener('message', open);
    return () => serviceWorkers.removeEventListener('message', open);
  }, [openWebsiteBookings, openHistoryFromAlert]);

  useEffect(() => { const timer = window.setTimeout(() => setSearchQuery(search.trim()), 250); return () => window.clearTimeout(timer); }, [search]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 4500); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => { setPage(1); setMenuId(null); }, [view, date, time, direction, searchQuery, pageSize]);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let controller: AbortController | null = null;
    const load = () => {
      if ((document.visibilityState === 'hidden' && !backgroundWebsiteAlerts) || inFlight) return;
      inFlight = true; controller = new AbortController();
      const signal = controller.signal;
      return request<{ calls: number; bookings: number; total: number; website?: number; lastWebsiteId?: number | null; lastCreatedWebsiteId?: number | null; lastPassengerCancelId?: number | null; recentPassengerCancellations?: PassengerCancellationAlert[] }>('/admin/incoming-counts', { signal }).then(result => {
        if (!active || signal.aborted) return;
        observeWebsiteSound(result);
        observeWebsiteNotifications(result);
        const website = result.website ?? 0;
        setIncomingCount(Math.max(0, result.total - website)); setWebsiteCount(website);
        if (website === 0) setWebsiteNotice('');
        if (result.lastWebsiteId != null && latestWebsiteId.current !== undefined && result.lastWebsiteId > (latestWebsiteId.current ?? 0)) {
          setWebsiteNotice('საიტიდან ახალი განაცხადია');
        }
        latestWebsiteId.current = Math.max(latestWebsiteId.current ?? 0, result.lastWebsiteId ?? 0);
        const cancelList = Array.isArray(result.recentPassengerCancellations) ? result.recentPassengerCancellations : [];
        setRecentCancellations(cancelList);
        const newestCancel = typeof result.lastPassengerCancelId === 'number' && result.lastPassengerCancelId > 0 ? result.lastPassengerCancelId : 0;
        if (latestPassengerCancelId.current !== undefined && newestCancel > latestPassengerCancelId.current) {
          reload();
        }
        latestPassengerCancelId.current = Math.max(latestPassengerCancelId.current ?? 0, newestCancel);
      }).catch(() => { /* Keep the last count while a refresh is unavailable. */ }).finally(() => { inFlight = false; });
    };
    void load();
    const refreshVisible = () => { void load(); };
    const timer = window.setInterval(refreshVisible, 5_000);
    window.addEventListener('focus', refreshVisible); document.addEventListener('visibilitychange', refreshVisible);
    return () => { active = false; controller?.abort(); window.clearInterval(timer); window.removeEventListener('focus', refreshVisible); document.removeEventListener('visibilitychange', refreshVisible); };
  }, [refresh, reload, observeWebsiteSound, observeWebsiteNotifications, backgroundWebsiteAlerts]);
  useEffect(() => {
    const controller = new AbortController();
    void request<PublicConfig>('/public/config', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setConfig(result);
    }).catch(() => { /* Retain the last configuration until a later refresh. */ });
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    if (view !== 'scheduled') return;
    let active = true;
    setScheduleError(''); setSchedules([]);
    Promise.all(Array.from({ length: 8 }, (_, index) => request<Schedule>(`/admin/schedule?${query({ direction, date: addDays(dateStart, index) })}`))).then(result => { if (active) setSchedules(result); }).catch(cause => { if (active) setScheduleError(errorMessage(cause)); });
    return () => { active = false; };
  }, [direction, dateStart, view, refresh]);
  useEffect(() => {
    const sequence = ++listSequence.current;
    if (view === 'settings' || view === 'analytics' || view === 'passengers') { setLoading(false); setError(''); return; }
    setLoading(true); setError(''); setMenuId(null);
    const load = request<{ bookings: Booking[] }>(`/admin/bookings?${query({ scope: view === 'history' ? 'deleted' : view, excludeSource: view === 'incoming' ? 'public' : undefined, direction, date: view === 'scheduled' ? date : undefined, time: view === 'scheduled' ? time : undefined, search: searchQuery })}`).then(result => { if (sequence === listSequence.current) setBookings(result.bookings); });
    load.catch(cause => { if (sequence === listSequence.current) setError(errorMessage(cause)); }).finally(() => { if (sequence === listSequence.current) setLoading(false); });
  }, [view, direction, date, time, searchQuery, refresh]);

  function navigateDashboard(next: View, phone: string | null = null) {
    window.history.replaceState({ ...window.history.state, greenTaxiView: view }, '');
    const url = dashboardUrl(next, phone);
    const currentUrl = window.location.pathname.startsWith('/admin') ? window.location.pathname : window.location.hash;
    if (currentUrl !== url) window.history.pushState({ greenTaxiView: next }, '', url);
    setLocation({ view: next, passengerPhone: phone }); setMobileNav(false); setMenuId(null);
  }
  function changeView(next: View) { navigateDashboard(next); setSearch(''); setSearchQuery(''); }
  function chooseDate(next: string) { setDate(next); setTime(''); if (next < dateStart || next > addDays(dateStart, 7)) setDateStart(next); }
  function shiftDates(offset: number) { const next = addDays(dateStart, offset); setDateStart(next); setDate(next); setTime(''); }
  function completed(message: string) { setModal(null); setToast(message); reload(); }
  const pageCount = Math.max(1, Math.ceil(bookings.length / pageSize));
  useEffect(() => { setPage(current => Math.min(current, pageCount)); }, [pageCount]);
  const displayedTravelGroups = groupTravelBookings(bookings);
  const orderedBookings = displayedTravelGroups.flatMap(group => group.bookings);
  const visibleBookings = orderedBookings.slice((page - 1) * pageSize, page * pageSize);
  const visibleTravelGroups = new Map(displayedTravelGroups.flatMap(group => group.grouped
    ? group.bookings.map(booking => [booking.id, { key: group.key, label: `#${String(Math.min(...group.bookings.map(member => member.id))).padStart(4, '0')}` }] as const)
    : []));

  return <div className={`admin-shell ${referenceView ? 'admin-reference-view' : ''}${view === 'passengers' ? ' admin-passengers-view' : ''}`}>
    {mobileNav && <button className="admin-mobile-backdrop" onClick={() => setMobileNav(false)} aria-label="მენიუს დახურვა" />}
    <aside className={`admin-sidebar ${mobileNav ? 'is-open' : ''}`}>
      <a href="/" className="admin-brand" aria-label="Green Taxi მთავარი გვერდი"><span className="admin-brand-row"><img className="admin-brand-mark" src="/brand-mark-white.png" alt="" width={34} height={34} /><span><b>Green</b> Taxi</span></span><small>GOOD RIDES, A CLEANER TOMORROW.</small></a>
      <nav className="admin-navigation" aria-label="ადმინისტრატორის ნავიგაცია">{nav.map(({ view: item, label, icon: Icon }) => <button key={item} className={`admin-nav-button ${view === item ? 'active' : ''}`} aria-label={label} onClick={() => changeView(item)}><Icon size={21} /><span>{label}</span>{item === 'incoming' && incomingCount > 0 && <span className="admin-nav-count" aria-hidden="true">{incomingCount}</span>}</button>)}</nav>
      <div className="admin-sidebar-bottom"><button onClick={onLogout} className="admin-logout"><LogOut size={30} /> გასვლა</button></div>
      <div className="admin-sidebar-visual"><img src={sidebarNight} alt="" /><div className="admin-sidebar-caption"><p>კომფორტული მგზავრობა<br />ყოველი მიმართულებით.</p><div className="admin-sidebar-progress"><span /><span /></div><div className="admin-sidebar-signature"><strong>Green Taxi</strong><small>მე შენი საიმედო მეგზური.</small></div><div className="admin-user admin-sidebar-user"><span className="admin-avatar">{user.name.slice(0, 1)}</span><div><strong>{user.name}</strong><small>ადმინისტრატორი</small></div></div></div></div>
    </aside>
    <main className="admin-main">
      <div className="admin-website-toolbar"><button type="button" className={`admin-website-trigger${websiteCount > 0 ? ' has-requests' : ''}`} data-website-bookings-trigger aria-label={`საიტის ჯავშნები: ${websiteCount}`} aria-haspopup="dialog" aria-expanded={websiteOpen} onClick={openWebsiteBookings}><Globe size={23} /><span>საიტის ჯავშნები</span><b data-website-bookings-count>{websiteCount}</b></button><WebsiteBookingSound sound={websiteSound} /><WebsiteBookingNotifications notifications={websiteNotifications} /><span className="admin-website-announcement" role="status" aria-live="polite">{websiteNotice}</span></div>
      {unseenCancellations.length > 0 && (
        <section className="admin-cancel-banner" role="alert" aria-live="assertive" data-passenger-cancel-banner>
          <div className="admin-cancel-banner-head">
            <span className="admin-cancel-banner-icon" aria-hidden="true"><AlertTriangle size={20} /></span>
            <div className="admin-cancel-banner-title">
              <strong>
                {unseenCancellations.length === 1
                  ? 'მგზავრმა გააუქმა ჯავშანი'
                  : `მგზავრებმა გააუქმეს ${unseenCancellations.length} ჯავშანი`}
              </strong>
              <span>ადგილი ავტომატურად გათავისუფლდა და გადავიდა წაშლილებში.</span>
            </div>
            <div className="admin-cancel-banner-actions">
              <button type="button" className="admin-cancel-banner-view" onClick={() => { openHistoryFromAlert(); acknowledgeCancellations(); }}>
                ისტორიაში ნახვა
              </button>
              <button type="button" className="admin-cancel-banner-dismiss" onClick={acknowledgeCancellations} aria-label="გაუქმების შეტყობინების დახურვა">
                გავიგე
              </button>
            </div>
          </div>
          <ul className="admin-cancel-banner-list">
            {unseenCancellations.map(item => {
              const kind = item.bookingType === 'parcel' ? 'გზავნილი' : item.bookingType === 'whole_car' ? 'მთლიანი მანქანა' : `${item.seats} ადგილი`;
              return (
                <li key={item.cancelId}>
                  <span className={`admin-cancel-prev ${item.previousStatus === 'confirmed' ? 'is-confirmed' : 'is-waiting'}`}>
                    {item.previousStatus === 'confirmed' ? 'დადასტურებული იყო' : 'ელოდებოდა'}
                  </span>
                  <strong>{item.name.trim() || `#${String(item.bookingId).padStart(4, '0')}`}</strong>
                  <a href={`tel:${phoneDialNumber(item.phone) || item.phone}`}>{formatPhone(item.phone)}</a>
                  <span>{dateLabel(item.date)} · <b>{item.time}</b> · {kind}</span>
                  {item.goriAddress && <small>{item.goriAddress}</small>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {referenceView ? <h1 className="admin-sr-only">{titles[view]}</h1> : <header className="admin-page-header"><div className="admin-heading"><button className="admin-mobile-menu admin-icon-button" onClick={() => setMobileNav(true)} aria-label="მენიუს გახსნა"><Menu size={23} /></button><div><p className="admin-eyebrow">GREEN TAXI / მართვის პანელი</p><h1>{titles[view]}</h1></div></div><div className="admin-header-actions"><span className="admin-current-date"><CalendarDays size={16} /> {dateLabel(today(), { day: 'numeric', month: 'long' })}</span><button className="admin-primary" onClick={() => setModal({ kind: 'create' })}><Plus size={18} /><span>ახალი ჯავშანი</span></button></div></header>}
      {(view === 'scheduled' || view === 'incoming' || view === 'history') && <>
        <section className="admin-filters" aria-label="ჯავშნების ფილტრები">
          <button className="admin-mobile-menu admin-icon-button admin-toolbar-menu" onClick={() => setMobileNav(true)} aria-label="მენიუს გახსნა"><Menu size={23} /></button>
          <button className={`admin-incoming-button ${view === 'incoming' ? 'active' : ''}`} aria-label="შემოსული განაცხადები" onClick={() => changeView('incoming')}><span>შემოსული განაცხადები</span><b>{incomingCount}</b></button>
          <label className="admin-filter"><MapPin size={23} /><span><small>მიმართულება</small><select value={direction} onChange={event => { setDirection(event.target.value as Direction); setTime(''); }}>{Object.entries(directions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></span></label>
          <label className="admin-filter"><ClipboardList size={26} /><span><small>სტატუსი</small><select value={view} onChange={event => changeView(event.target.value as View)}><option value="scheduled">დადასტურებული</option><option value="incoming">ელოდება დადასტურებას</option><option value="history">წაშლილი</option></select></span></label>
          <div className="admin-filter admin-toolbar-actions"><div className="admin-toolbar-primary-actions"><button className="admin-toolbar-primary admin-toolbar-create" aria-label="ახალი ჯავშანი" onClick={() => setModal({ kind: 'create' })}><Plus size={22} /><span>ახალი ჯავშანი</span></button>{view === 'scheduled' && <button className="admin-toolbar-primary admin-toolbar-print" onClick={() => setPrintOpen(true)} aria-label="ჯავშნების ბეჭდვა" title="ჯავშნების ბეჭდვა"><Printer size={21} /><span>ბეჭდვა</span></button>}</div><button className="admin-icon-button admin-toolbar-refresh" onClick={reload} disabled={loading} aria-label="განახლება" title="განახლება"><RefreshCw size={16} /></button></div>
          <label className="admin-filter admin-search"><span><small className="admin-search-label"><Search size={19} />ძებნა</small><span className="admin-search-field"><Search size={18} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="სახელი ან ნომერი" aria-label="მგზავრის სახელი ან ტელეფონი" /></span></span></label>
        </section>
        {view === 'scheduled' && <>
          <section className="admin-date-panel" aria-label="თარიღის არჩევა"><div className="admin-strip-heading"><CalendarDays size={25} /><span>აირჩიეთ<br />თარიღი</span></div><button className="admin-icon-button admin-date-arrow" onClick={() => shiftDates(-8)} aria-label="წინა კვირა"><ChevronLeft size={20} /></button><div className="admin-date-strip">{dates.map(item => { const count = schedules.find(schedule => schedule.date === item)?.slots.reduce((sum, slot) => sum + slot.bookingCount, 0); return <button key={item} onClick={() => chooseDate(item)} className={`admin-date-chip ${date === item ? 'selected' : ''}`}><strong>{dateLabel(item)}</strong><span>{count === undefined ? '—' : count} ჯავშანი</span></button>; })}</div><button className="admin-icon-button admin-date-arrow" onClick={() => shiftDates(8)} aria-label="შემდეგი კვირა"><ChevronRight size={20} /></button><label className="admin-date-picker"><CalendarDays size={19} /><input type="date" value={date} onChange={event => event.target.value && chooseDate(event.target.value)} aria-label="აირჩიეთ სხვა თარიღი" /></label></section>
          <section className="admin-time-panel" aria-label="დროის არჩევა"><div className="admin-strip-heading"><Clock3 size={26} /><span>აირჩიეთ<br />დრო</span></div><div className="admin-time-strip" ref={timeStrip}><button className={`admin-time-chip admin-time-all ${!time ? 'selected' : ''}`} onClick={() => setTime('')}><strong>ყველა</strong><span>{selectedSchedule?.slots.reduce((sum, slot) => sum + slot.bookingCount, 0) ?? '—'}</span></button>{selectedSchedule?.slots.map(slot => <button key={slot.time} className={`admin-time-chip ${time === slot.time ? 'selected' : ''} ${!slot.active ? 'is-disabled-slot' : ''}`} onClick={() => setTime(slot.time)} title={slot.active ? `${slot.bookingCount} ჯავშანი · ${slot.seatCount} ადგილი` : 'დრო გამორთულია. არსებული ჯავშნები შენარჩუნებულია.'}><strong>{slot.time}</strong><span>{slot.bookingCount}</span>{!slot.active && <span className="admin-slot-dot" />}</button>)}</div><button className="admin-icon-button admin-time-arrow" onClick={() => timeStrip.current?.scrollBy({ left: Math.max(200, timeStrip.current.clientWidth * .7), behavior: 'smooth' })} aria-label="შემდეგი საათები"><ChevronRight size={22} /></button></section>
          {scheduleError && <div className="admin-error">{scheduleError} <button onClick={reload}>ხელახლა ცდა</button></div>}
          {selectedSchedule?.slots.some(slot => !slot.active && slot.bookingCount > 0) && <div className="admin-notice">გამორთულ დროზე ჯავშნები შენარჩუნებულია. გადაიტანეთ ისინი მოქმედ დროზე.</div>}
          <TripCapacity direction={direction} date={date} time={time} refresh={refresh} onChange={reload} />
        </>}
        {(view === 'incoming' || view === 'scheduled') && <CallPhoneStatus />}
        {view === 'incoming' && <div className="admin-section-note"><Inbox size={18} />აირჩიეთ თარიღი და დრო — სლოტში დამატება ჯავშანს ავტომატურად დაადასტურებს.</div>}
        {view === 'history' && <div className="admin-section-note"><History size={18} />წაშლილი ჯავშნები ინახება ისტორიაში. აღდგენისას შეგიძლიათ აირჩიოთ მოქმედი დრო.</div>}
        {(view === 'incoming' || view === 'history') && <CallQueue scope={view === 'incoming' ? 'incoming' : 'deleted'} search={searchQuery} refresh={refresh} config={config} onChange={reload} />}
        <section className="admin-table-card"><div className="admin-sr-only"><h2>{view === 'scheduled' ? `${dateLabel(date, { day: 'numeric', month: 'long', year: 'numeric' })}${time ? ` · ${time}` : ''}` : view === 'incoming' ? 'ახალი განაცხადები' : 'წაშლილი ჯავშნები'}</h2><span>{loading ? 'იტვირთება…' : `${bookings.length} ჯავშანი · ${bookings.reduce((sum, item) => sum + item.seats, 0)} ადგილი`}</span></div>
          {error ? <div className="admin-error">{error}<button onClick={reload}>ხელახლა ცდა</button></div> : loading ? <Loading /> : bookings.length === 0 ? <Empty icon={view === 'incoming' ? Inbox : view === 'history' ? History : CalendarDays} title={searchQuery ? 'ჯავშანი ვერ მოიძებნა' : view === 'incoming' ? 'სხვა შემოსული განაცხადები არ არის' : view === 'history' ? 'წაშლილი ჯავშნები არ არის' : 'ამ დროისთვის ჯავშნები არ არის'} text={searchQuery ? 'სცადეთ სხვა სახელი ან ტელეფონის ნომერი.' : view === 'scheduled' ? 'შექმენით ჯავშანი ან დაამატეთ განაცხადი შემოსულებიდან.' : view === 'incoming' ? 'საიტის განაცხადები იხილეთ ღილაკით „საიტის ჯავშნები“.' : 'წაშლილი ჯავშნები აქ გამოჩნდება.'} /> : <><div className="admin-table-scroll"><table className="admin-booking-table"><thead><tr><th><span className="admin-time-column-heading">{view === 'scheduled' ? 'დრო' : 'თარიღი / დრო'}{view === 'scheduled' && <ChevronDown size={14} />}</span></th><th>მგზავრი</th><th>ტელეფონი</th><th>მიმართულება</th><th>აყვანის ადგილი</th><th>ჩამოსვლის ადგილი</th><th className="admin-center">ადგილები</th><th>სტატუსი</th><th className="admin-actions-heading">მოქმედება</th></tr></thead><tbody>{visibleBookings.map(booking => <tr key={booking.id} data-booking-id={booking.id} data-travel-group={visibleTravelGroups.get(booking.id)?.key} className={visibleTravelGroups.has(booking.id) ? 'admin-together-row' : undefined}>
            <td>{view === 'scheduled' ? <button className="admin-row-time" aria-label={`${bookingActionIdentity(booking)}: დროის შეცვლა`} onClick={() => setModal({ kind: 'move', booking })}><strong className="admin-time-value">{booking.assignedTime || booking.requestedTime}</strong><ChevronDown size={14} /></button> : <><strong className="admin-time-value">{booking.assignedTime || booking.requestedTime}</strong><small className="admin-cell-subtitle">{dateLabel(booking.assignedDate || booking.requestedDate)}</small></>}</td><td><strong className="admin-passenger-name">{bookingIdentity(booking)}</strong>{visibleTravelGroups.has(booking.id) && <span className="admin-together-badge" data-admin-travel-group><Users size={16} aria-hidden="true" />ერთ მანქანაში <b>{visibleTravelGroups.get(booking.id)!.label}</b></span>}{view !== 'scheduled' && <small className="admin-cell-subtitle">#{String(booking.id).padStart(4, '0')}</small>}</td><td className="admin-phone-cell"><a href={`tel:${phoneDialNumber(booking.phone) || booking.phone}`}>{formatPhone(booking.phone)}</a>{booking.callerPhone && canonicalPassengerPhone(booking.callerPhone) !== canonicalPassengerPhone(booking.phone) && <small className="operator-booking-caller">ზარის ნომერი: <a href={`tel:${phoneDialNumber(booking.callerPhone) || booking.callerPhone}`}>{formatPhone(booking.callerPhone)}</a></small>}</td><td className="admin-direction-cell">{directions[booking.direction]}</td><td className="admin-pickup-cell">{booking.direction === 'gori-tbilisi' ? booking.goriAddress : booking.pickupStopName || 'გაჩერება არ არის მითითებული'}<BookingOptionsSummary luggage={booking.luggage} dog={booking.dog} seatPreference={booking.seatPreference} /></td><td>{booking.direction === 'gori-tbilisi' ? booking.didubeName : booking.goriAddress}</td><td className="admin-center"><span className="admin-seat-badge">{booking.bookingType && booking.bookingType !== 'passenger' ? <BookingTypeSummary {...booking} /> : booking.seats}</span></td><td><span className={`admin-status ${booking.deletedAt && booking.cancelledByPassenger ? 'cancelled-passenger' : booking.deletedAt ? 'deleted' : booking.status === 'confirmed' ? 'confirmed' : 'waiting'}`}>{statusLabel(booking)}</span></td><td><div className="admin-row-actions">{view === 'incoming' ? <button className="admin-confirm-button" onClick={() => setModal({ kind: 'confirm', booking })}><Check size={15} /> დამატება</button> : view === 'history' ? <button className="admin-restore-button" onClick={() => setModal({ kind: 'restore', booking })}><History size={15} /> აღდგენა</button> : <a className="admin-icon-button" href={`tel:${phoneDialNumber(booking.phone) || booking.phone}`} aria-label={`${bookingActionIdentity(booking)}: დარეკვა`}><Phone size={15} /></a>}{view !== 'history' && <><button className="admin-icon-button" onClick={() => setModal({ kind: 'edit', booking })} aria-label={`${bookingActionIdentity(booking)}: რედაქტირება`}><Edit3 size={15} /></button><div className="admin-more-wrap"><button className="admin-icon-button" onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); setMenuPosition({ top: Math.min(rect.bottom + 5, window.innerHeight - 140), left: Math.max(8, rect.right - 139) }); setMenuId(menuId === booking.id ? null : booking.id); }} aria-label={`${bookingActionIdentity(booking)}: სხვა მოქმედებები`} aria-expanded={menuId === booking.id}><MoreHorizontal size={19} /></button>{menuId === booking.id && <><button className="admin-menu-dismiss" onClick={() => setMenuId(null)} aria-label="მოქმედებების დახურვა" /><div className="admin-row-menu" style={{ position: 'fixed', top: menuPosition.top, left: menuPosition.left, right: 'auto' }}>{view === 'scheduled' && <button onClick={() => { setModal({ kind: 'move', booking }); setMenuId(null); }}><ArrowRightLeft size={15} /> გადატანა</button>}<a href={`tel:${phoneDialNumber(booking.phone) || booking.phone}`}><Phone size={15} /> დარეკვა</a><button className="admin-danger-text" onClick={() => { setModal({ kind: 'delete', booking }); setMenuId(null); }}><Trash2 size={15} /> წაშლა</button></div></>}</div></>}</div></td>
          </tr>)}</tbody></table></div><div className="admin-pagination"><div className="admin-page-buttons"><button className="admin-icon-button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="წინა გვერდი"><ChevronLeft size={18} /></button>{Array.from({ length: Math.min(pageCount, 5) }, (_, index) => { const value = Math.max(1, Math.min(page - 2, pageCount - 4)) + index; return <button className={page === value ? 'selected' : ''} key={value} onClick={() => setPage(value)}>{value}</button>; })}<button className="admin-icon-button" disabled={page >= pageCount} onClick={() => setPage(page + 1)} aria-label="შემდეგი გვერდი"><ChevronRight size={18} /></button><span>{Math.min((page - 1) * pageSize + 1, bookings.length)}–{Math.min(page * pageSize, bookings.length)} / {bookings.length}</span></div><label>ჩანაწერები გვერდზე<select value={pageSize} onChange={event => setPageSize(Number(event.target.value))}><option>15</option><option>30</option><option>50</option></select></label></div></>}
        </section>
      </>}
      {view === 'passengers' && <Passengers phone={passengerPhone} refresh={refresh} config={config} onOpen={phone => navigateDashboard('passengers', phone)} onBack={() => navigateDashboard('passengers')} />}
      {view === 'analytics' && <AnalyticsPanel refresh={refresh} />}
      {view === 'settings' && <AdminSettings onChange={reload} />}
      <footer className="admin-footer"><span><span className="admin-live-dot" /> Green Taxi</span><span>გორი ↔ თბილისი</span></footer>
    </main>
    {printOpen && <BookingPrint date={date} direction={direction} time={time} onClose={() => setPrintOpen(false)} />}
    {websiteOpen && <WebsiteBookings config={config} onClose={() => setWebsiteOpen(false)} onChange={reload} />}
    {modal?.kind === 'create' && <CreateBookingGroupDialog modal={modal} config={config} defaultDirection={direction} defaultDate={date} defaultTime={time} onClose={() => setModal(null)} onComplete={completed} />}
    {modal && modal.kind !== 'create' && <BookingModal modal={modal} config={config} defaultDirection={direction} defaultDate={date} defaultTime={time} onClose={() => setModal(null)} onComplete={completed} />}
    {toast && <div className="admin-toast" role="status"><CheckCircle2 size={19} />{toast}<button onClick={() => setToast('')} aria-label="შეტყობინების დახურვა"><X size={16} /></button></div>}
  </div>;
}

function Loading() { return <div className="admin-loading" role="status"><Loader2 size={25} className="admin-spin" /><span>მონაცემები იტვირთება…</span></div>; }
function Empty({ icon: Icon, title, text }: { icon: typeof Inbox; title: string; text: string }) { return <div className="admin-empty"><span><Icon size={30} /></span><h3>{title}</h3><p>{text}</p></div>; }

function Dialog({ title, subtitle, children, onClose, className, busy = false }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void; className?: string; busy?: boolean }) {
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented) onClose(); }; const previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; document.addEventListener('keydown', onKey); return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', onKey); }; }, [onClose]);
  return <div className="admin-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section className={`admin-dialog${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-labelledby="admin-dialog-title"><header><div><h2 id="admin-dialog-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="admin-icon-button" disabled={busy} onClick={onClose} aria-label="დახურვა"><X size={21} /></button></header>{children}</section></div>;
}

function staffDateAllowed(date: string, anchor = today()) { return date >= anchor && date <= addDays(anchor, 1); }
function staffFutureTime(date: string, time: string, now = Date.now()) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && new Date(`${date}T${time}:00+04:00`).getTime() > now; }
function staffDefaultDate(date: string) { return staffDateAllowed(date) ? date : today(); }

type CreateDraftReport = { fields: BookingFields; input: ReturnType<typeof createBookingInput>; valid: boolean; profileLoading: boolean };
type EmbeddedCreateEditor = { id: string; locked: boolean; revision: number; defaultCallerPhone: string; callerLocked: boolean; autoPick: boolean; autoFocus: boolean; onReport: (id: string, report: CreateDraftReport) => void };
type CreateCard = { id: string; direction: Direction; date: string; time: string; callerPhone: string; autoPick: boolean };
type CreateAttempt = { path: string; body: string; key: string; count: number; ambiguous: boolean };

function createBookingInput(fields: BookingFields) {
  return { phone: normalizePhone(fields.phone), callerPhone: fields.callerPhone.trim() ? normalizePhone(fields.callerPhone) : null, luggage: fields.luggage, dog: fields.dog, seatPreference: fields.seatPreference, bookingType: fields.bookingType, assignedVehicleKey: fields.assignedVehicleKey || null, expectedVehicleRevision: fields.expectedVehicleRevision, seats: fields.bookingType === 'parcel' ? 0 : fields.seats, direction: fields.direction, requestedDate: fields.requestedDate, requestedTime: fields.requestedTime, goriAddress: fields.goriAddress, pickupStopId: fields.direction === 'tbilisi-gori' ? fields.pickupStopId : null };
}

function CreateBookingGroupDialog({ modal, config, defaultDirection, defaultDate, defaultTime, onClose, onComplete }: { modal: Extract<Modal, { kind: 'create' }>; config: PublicConfig; defaultDirection: Direction; defaultDate: string; defaultTime: string; onClose: () => void; onComplete: (message: string) => void }) {
  const [cards, setCards] = useState<CreateCard[]>(() => [{ id: crypto.randomUUID(), direction: defaultDirection, date: defaultDate, time: defaultTime, callerPhone: modal.inquiry?.phone || '', autoPick: true }]);
  const [reports, setReports] = useState<Record<string, CreateDraftReport>>({});
  const reportsRef = useRef(reports); reportsRef.current = reports;
  const [attempt, setAttempt] = useState<CreateAttempt | null>(null);
  const attemptRef = useRef<CreateAttempt | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const active = useRef(false);
  const pendingFocus = useRef<string | null>(null);
  const locked = busy || attempt !== null;
  const valid = cards.every(card => reports[card.id]?.valid && !reports[card.id]?.profileLoading);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const reportDraft = useCallback((id: string, report: CreateDraftReport) => {
    if (attemptRef.current || busyRef.current) return;
    const previous = reportsRef.current;
    const saved = previous[id];
    if (saved?.fields === report.fields && saved.valid === report.valid && saved.profileLoading === report.profileLoading) return;
    const next = { ...previous, [id]: report };
    reportsRef.current = next; setReports(next);
  }, []);
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const card = document.querySelector<HTMLElement>(`[data-manual-passenger-id="${id}"]`);
    const input = card?.querySelector<HTMLInputElement>('input[aria-label="ტელეფონის ნომერი"]');
    if (!input) return;
    pendingFocus.current = null; card?.scrollIntoView({ block: 'start', behavior: 'auto' }); input.focus({ preventScroll: true });
  }, [cards]);
  function close() { if (!busyRef.current && !attemptRef.current) onClose(); }
  function addPassenger() {
    if (busyRef.current || attemptRef.current) return;
    const first = reportsRef.current[cards[0].id]?.fields;
    if (!first) return;
    const id = crypto.randomUUID(); pendingFocus.current = id;
    setCards(previous => [...previous, { id, direction: first.direction, date: first.requestedDate, time: first.requestedTime, callerPhone: first.callerPhone, autoPick: false }]);
    setError('');
  }
  function removePassenger(id: string) {
    if (busyRef.current || attemptRef.current || cards[0].id === id) return;
    setCards(previous => previous.filter(card => card.id !== id));
    const next = { ...reportsRef.current }; delete next[id];
    reportsRef.current = next; setReports(next);
    setError('');
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busyRef.current) return;
    let next = attemptRef.current;
    if (!next) {
      const current = cards.map(card => reportsRef.current[card.id]);
      if (current.some(report => !report?.valid || report.profileLoading)) { setError('შეავსეთ თითოეული მგზავრის მონაცემები.'); return; }
      const group = cards.length > 1;
      const path = modal.inquiry ? `/admin/calls/${modal.inquiry.id}/${group ? 'convert-group' : 'convert'}` : group ? '/admin/bookings/group' : '/admin/bookings';
      next = { path, body: JSON.stringify(group ? { bookings: current.map(report => report.input) } : current[0].input), key: crypto.randomUUID(), count: cards.length, ambiguous: false };
      attemptRef.current = next; setAttempt(next);
    }
    busyRef.current = true; setBusy(true); setError('');
    try {
      await request<Booking | { bookings: Booking[] }>(next.path, { method: 'POST', body: next.body, headers: { 'Idempotency-Key': next.key } });
      if (!active.current) return;
      attemptRef.current = null; setAttempt(null);
      onComplete(next.count === 1 ? 'ჯავშანი შეიქმნა და დადასტურდა' : `${next.count} ჯავშანი შეიქმნა და დადასტურდა`);
    } catch (cause) {
      if (!active.current) return;
      const definiteRejection = cause instanceof ApiError && cause.status >= 400 && cause.status < 500;
      const needsLogin = cause instanceof ApiError && (cause.status === 401 || cause.status === 403);
      if (definiteRejection && !(next.ambiguous && needsLogin)) {
        setError(errorMessage(cause));
        attemptRef.current = null; setAttempt(null); setRevision(value => value + 1);
      } else {
        const pending = { ...next, ambiguous: true };
        attemptRef.current = pending; setAttempt(pending);
        setError(needsLogin ? 'სხვა ჩანართში იმავე ანგარიშით შედით ხელახლა და აქ გაიმეორეთ გაგზავნა.' : errorMessage(cause));
      }
    } finally { busyRef.current = false; if (active.current) setBusy(false); }
  }
  return <Dialog title={modal.inquiry ? 'ზარის მიხედვით ჯავშნის შექმნა' : 'ახალი ჯავშანი'} subtitle="ერთ რეისზე დამატებული მგზავრები ერთ მანქანაში მგზავრობენ. თითოეულს თავისი ნომერი და მისამართი ექნება." className="admin-operator-booking-dialog admin-manual-group-dialog" busy={locked} onClose={close}><form className="admin-booking-form admin-operator-booking-form admin-manual-group-form" onSubmit={submit} noValidate={attempt !== null}>
    <div className="admin-manual-passenger-list">{cards.map((card, index) => <section key={card.id} role="group" aria-label={`მგზავრი ${index + 1}`} data-manual-passenger-id={card.id} className="admin-manual-passenger-card"><header><h3>მგზავრი {index + 1}</h3>{index > 0 && <button type="button" className="admin-manual-remove-passenger" aria-label="მგზავრის წაშლა" disabled={locked} onClick={() => removePassenger(card.id)}><X size={24} /><span>წაშლა</span></button>}</header><BookingModal modal={index === 0 ? modal : { kind: 'create' }} config={config} defaultDirection={card.direction} defaultDate={card.date} defaultTime={card.time} onClose={close} onComplete={onComplete} embedded={{ id: card.id, locked, revision, defaultCallerPhone: card.callerPhone, callerLocked: !!modal.inquiry, autoPick: card.autoPick, autoFocus: index === 0, onReport: reportDraft }} /></section>)}</div>
    <button type="button" className="admin-manual-add-passenger" disabled={locked || !reports[cards[0].id]} onClick={addPassenger}><Plus size={25} />მგზავრის დამატება</button>
    {attempt && !busy && <p className="admin-manual-group-pending" data-manual-group-pending role="status">გაგზავნის პასუხი ვერ მივიღეთ. ხელახლა გაგზავნა იგივე ჯავშნებს შეამოწმებს.</p>}
    {error && <div className="admin-error" role="alert" data-manual-group-error>{error}</div>}
    <footer className="admin-dialog-footer"><button type="button" className="admin-secondary" disabled={locked} onClick={close}>გაუქმება</button><button type="submit" className="admin-primary" disabled={busy || (!attempt && !valid)}>{busy && <Loader2 size={22} className="admin-spin" />}{attempt && !busy ? 'განმეორებით გაგზავნა' : cards.length > 1 ? `ყველა ჯავშნის დადასტურება (${cards.length})` : 'შექმნა და დადასტურება'}</button></footer>
  </form></Dialog>;
}

function BookingModal({ modal, config, defaultDirection, defaultDate, defaultTime, onClose, onComplete, embedded }: { modal: Modal; config: PublicConfig; defaultDirection: Direction; defaultDate: string; defaultTime: string; onClose: () => void; onComplete: (message: string) => void; embedded?: EmbeddedCreateEditor }) {
  const booking = 'booking' in modal ? modal.booking : undefined;
  const inquiry = modal.kind === 'create' ? modal.inquiry : undefined;
  const inquiryPhone = inquiry?.bookingPhone || inquiry?.phone ? canonicalPassengerPhone(inquiry.bookingPhone || inquiry.phone || '') : null;
  const savedProfile = inquiryPhone && inquiry?.passengerProfile && inquiryPhone === canonicalPassengerPhone(inquiry.passengerProfile.phone) ? inquiry.passengerProfile : null;
  const savedStop = savedProfile?.pickupStopId && config.stops.some(stop => stop.active && stop.id === savedProfile.pickupStopId) ? savedProfile.pickupStopId : null;
  const [fields, setFields] = useState<BookingFields>(() => {
    const originalDate = booking?.assignedDate || booking?.requestedDate || defaultDate;
    const date = modal.kind === 'edit' || modal.kind === 'delete' ? originalDate : staffDefaultDate(originalDate);
    const originalTime = booking?.assignedTime || booking?.requestedTime || defaultTime;
    return { phone: formatPhone(booking?.phone || inquiry?.bookingPhone || inquiry?.phone || ''), callerPhone: formatPhone(booking?.callerPhone || inquiry?.phone || embedded?.defaultCallerPhone || ''), luggage: booking?.luggage ?? false, dog: booking?.dog ?? false, seatPreference: booking?.seatPreference ?? null, bookingType: booking?.bookingType ?? 'passenger', assignedVehicleKey: booking?.assignedVehicleKey || '', seats: booking?.seats ?? 1, direction: booking?.direction || defaultDirection, requestedDate: date, requestedTime: date === originalDate && staffFutureTime(date, originalTime) ? originalTime : '', goriAddress: booking?.goriAddress || (defaultDirection === 'gori-tbilisi' ? savedProfile?.goriPickupAddress : savedProfile?.goriAddress) || '', pickupStopId: booking?.pickupStopId || savedStop };
  });
  type AddressProvenance = 'empty' | 'profile' | 'manual';
  const provenance = useRef<Record<'goriAddress' | 'pickupStopId', AddressProvenance>>({ goriAddress: booking ? 'manual' : savedProfile ? 'profile' : 'empty', pickupStopId: booking?.pickupStopId ? 'manual' : savedStop ? 'profile' : 'empty' });
  const addressDrafts = useRef<Partial<Record<Direction, { value: string; provenance: AddressProvenance }>>>({ [fields.direction]: { value: fields.goriAddress, provenance: provenance.current.goriAddress } });
  const profilePhone = useRef(canonicalPassengerPhone(fields.phone));
  const createAttempts = useRef(new Map<string, string>());
  const busyRef = useRef(false);
  const activeRef = useRef(true);
  const autoPick = useRef(modal.kind === 'create' && (embedded?.autoPick ?? true));
  const [clockNow, setClockNow] = useState(Date.now);
  const [scheduleRecord, setScheduleRecord] = useState<{ key: string; data: Schedule } | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = busy || !!embedded?.locked;
  const [error, setError] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleRevision, setScheduleRevision] = useState(0);
  const [restoreMode, setRestoreMode] = useState<'checking' | 'original' | 'select'>(modal.kind === 'restore' && booking?.status === 'confirmed' ? 'checking' : 'original');
  const [originalAvailable, setOriginalAvailable] = useState(false);
  const [originalChecking, setOriginalChecking] = useState(modal.kind === 'restore' && booking?.status === 'confirmed');
  const [originalError, setOriginalError] = useState('');
  const [originalRevision, setOriginalRevision] = useState(0);
  const anchor = today();
  const days = [anchor, addDays(anchor, 1)];
  const needsSchedule = modal.kind === 'create' || modal.kind === 'confirm' || modal.kind === 'move' || (modal.kind === 'restore' && restoreMode === 'select');
  const isDetails = modal.kind === 'create' || modal.kind === 'edit';
  const scheduleKey = `${fields.direction}:${fields.requestedDate}`;
  const schedule = scheduleRecord?.key === scheduleKey && scheduleRecord.data.direction === fields.direction && scheduleRecord.data.date === fields.requestedDate ? scheduleRecord.data : null;
  const activeTimes = schedule?.slots.filter(slot => slot.active && staffFutureTime(fields.requestedDate, slot.time, clockNow)).map(slot => slot.time) || [];
  const passengerProfile = usePassengerProfile(fields.phone, isDetails);
  const exactProfile = passengerProfile.profile || (savedProfile && canonicalPassengerPhone(savedProfile.phone) === canonicalPassengerPhone(fields.phone) ? savedProfile : null);
  const savedAddresses = savedGoriAddresses(exactProfile);
  const savedStopIds = new Set((exactProfile?.addresses || []).filter(address => address.city === 'tbilisi').map(address => address.pickupStopId));
  if (exactProfile?.pickupStopId) savedStopIds.add(exactProfile.pickupStopId);
  const activeStops = config.stops.filter(stop => stop.active);

  useEffect(() => {
    activeRef.current = true;
    const updateClock = () => { if (document.visibilityState !== 'hidden') setClockNow(Date.now()); };
    const timer = window.setInterval(updateClock, 15_000);
    window.addEventListener('focus', updateClock); document.addEventListener('visibilitychange', updateClock);
    return () => { activeRef.current = false; window.clearInterval(timer); window.removeEventListener('focus', updateClock); document.removeEventListener('visibilitychange', updateClock); };
  }, []);
  useEffect(() => {
    if (!needsSchedule || busyRef.current || embedded?.locked) return;
    setFields(current => {
      if (!staffDateAllowed(current.requestedDate, anchor)) { autoPick.current = false; return { ...current, requestedDate: anchor, requestedTime: '', assignedVehicleKey: '', expectedVehicleRevision: undefined }; }
      if (current.requestedTime && !staffFutureTime(current.requestedDate, current.requestedTime, clockNow)) { autoPick.current = false; return { ...current, requestedTime: '', assignedVehicleKey: '', expectedVehicleRevision: undefined }; }
      return current;
    });
  }, [anchor, clockNow, needsSchedule, embedded?.locked]);
  useEffect(() => {
    const profile = passengerProfile.profile;
    const phone = canonicalPassengerPhone(fields.phone);
    if (!profile || !phone || modal.kind !== 'create' || locked || canonicalPassengerPhone(profile.phone) !== phone) return;
    const changes: Partial<BookingFields> = {};
    if (provenance.current.goriAddress !== 'manual') {
      changes.goriAddress = fields.direction === 'gori-tbilisi' ? profile.goriPickupAddress : profile.goriAddress;
      provenance.current.goriAddress = 'profile';
      addressDrafts.current[fields.direction] = { value: changes.goriAddress, provenance: 'profile' };
    }
    if (provenance.current.pickupStopId !== 'manual') {
      const activeStop = profile.pickupStopId !== null && activeStops.some(stop => stop.id === profile.pickupStopId);
      if (fields.direction === 'tbilisi-gori' && activeStop) { changes.pickupStopId = profile.pickupStopId; provenance.current.pickupStopId = 'profile'; }
      else if (!activeStop && (fields.direction === 'tbilisi-gori' || provenance.current.pickupStopId === 'profile')) { changes.pickupStopId = null; provenance.current.pickupStopId = 'empty'; }
    }
    setFields(current => {
      if (canonicalPassengerPhone(current.phone) !== phone) return current;
      const applicable = { ...changes };
      for (const key of ['goriAddress', 'pickupStopId'] as const) if (provenance.current[key] === 'manual') delete applicable[key];
      if (Object.entries(applicable).every(([key, value]) => current[key as keyof BookingFields] === value)) return current;
      return { ...current, ...applicable };
    });
  }, [passengerProfile.profile, fields.phone, fields.direction, config.stops, modal.kind, locked]);
  function update<K extends keyof BookingFields>(key: K, value: BookingFields[K]) {
    if (busyRef.current || embedded?.locked) return;
    const reset: Partial<BookingFields> = {};
    if (['direction', 'requestedDate', 'requestedTime'].includes(key) && fields[key] !== value) { reset.assignedVehicleKey = ''; reset.expectedVehicleRevision = undefined; }
    if (modal.kind === 'create') {
      if (key === 'goriAddress' || key === 'pickupStopId') provenance.current[key as keyof typeof provenance.current] = 'manual';
      if (key === 'goriAddress') addressDrafts.current[fields.direction] = { value: String(value), provenance: 'manual' };
      if (key === 'phone') {
        const nextPhone = canonicalPassengerPhone(String(value));
        if (profilePhone.current !== nextPhone) {
          if (provenance.current.goriAddress === 'profile') { reset.goriAddress = ''; provenance.current.goriAddress = 'empty'; }
          if (provenance.current.pickupStopId === 'profile') { reset.pickupStopId = null; provenance.current.pickupStopId = 'empty'; }
          for (const direction of ['gori-tbilisi', 'tbilisi-gori'] as const) if (addressDrafts.current[direction]?.provenance === 'profile') delete addressDrafts.current[direction];
        }
        profilePhone.current = nextPhone;
      }
      if (key === 'direction' && value !== fields.direction) {
        addressDrafts.current[fields.direction] = { value: fields.goriAddress, provenance: provenance.current.goriAddress };
        const direction = value as Direction;
        const existing = addressDrafts.current[direction];
        const valueFromProfile = direction === 'gori-tbilisi' ? exactProfile?.goriPickupAddress : exactProfile?.goriAddress;
        const next = existing || { value: valueFromProfile || '', provenance: exactProfile ? 'profile' as const : 'empty' as const };
        reset.goriAddress = next.value;
        provenance.current.goriAddress = next.provenance;
      }
    }
    if (key === 'direction' || key === 'requestedDate') { reset.requestedTime = ''; autoPick.current = modal.kind === 'create'; }
    if (key === 'requestedTime') autoPick.current = false;
    setFields(current => ({ ...current, ...reset, [key]: value }));
  }
  useEffect(() => {
    if (!needsSchedule || embedded?.locked || !staffDateAllowed(fields.requestedDate, anchor)) return;
    const controller = new AbortController();
    const key = scheduleKey;
    const shouldAutoPick = autoPick.current; autoPick.current = false;
    setScheduleLoading(true); setScheduleError(''); setScheduleRecord(null);
    request<Schedule>(`/admin/schedule?${query({ direction: fields.direction, date: fields.requestedDate })}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted || result.direction !== fields.direction || result.date !== fields.requestedDate) return;
      setScheduleRecord({ key, data: result });
      setFields(current => {
        if (`${current.direction}:${current.requestedDate}` !== key) return current;
        const available = result.slots.filter(slot => slot.active && staffFutureTime(current.requestedDate, slot.time));
        const selected = available.some(slot => slot.time === current.requestedTime);
        const requestedTime = selected ? current.requestedTime : shouldAutoPick ? available[0]?.time || '' : '';
        return requestedTime === current.requestedTime ? current : { ...current, requestedTime, assignedVehicleKey: '', expectedVehicleRevision: undefined };
      });
    }).catch(cause => { if (!controller.signal.aborted) setScheduleError(errorMessage(cause)); }).finally(() => { if (!controller.signal.aborted) setScheduleLoading(false); });
    return () => controller.abort();
  }, [fields.direction, fields.requestedDate, needsSchedule, scheduleRevision, anchor, embedded?.revision, embedded?.locked]);
  useEffect(() => {
    if (modal.kind !== 'restore' || booking?.status !== 'confirmed') return;
    const controller = new AbortController(); setOriginalChecking(true); setOriginalError('');
    request<Schedule>(`/admin/schedule?${query({ direction: booking.direction, date: booking.assignedDate || booking.requestedDate })}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      const available = result.slots.some(slot => slot.active && slot.time === (booking.assignedTime || booking.requestedTime));
      setOriginalAvailable(available); setRestoreMode(available ? 'original' : 'select');
      if (!available) { autoPick.current = false; setFields(current => ({ ...current, requestedDate: staffDefaultDate(current.requestedDate), requestedTime: '', assignedVehicleKey: '', expectedVehicleRevision: undefined })); }
    }).catch(cause => { if (!controller.signal.aborted) setOriginalError(errorMessage(cause)); }).finally(() => { if (!controller.signal.aborted) setOriginalChecking(false); });
    return () => controller.abort();
  }, [modal.kind, booking?.id, originalRevision]);

  function chooseRestoreTime() {
    if (busyRef.current || originalChecking) return;
    autoPick.current = false; setRestoreMode('select'); setError('');
    setFields(current => ({ ...current, requestedDate: staffDefaultDate(current.requestedDate), requestedTime: '', assignedVehicleKey: '', expectedVehicleRevision: undefined }));
  }
  const title = { create: 'ახალი ჯავშანი', edit: 'ჯავშნის რედაქტირება', confirm: 'განაცხადის დამატება', move: 'ჯავშნის გადატანა', delete: 'ჯავშნის წაშლა', restore: 'ჯავშნის აღდგენა' }[modal.kind];
  const actionLabel = { create: 'შექმნა და დადასტურება', edit: 'ცვლილებების შენახვა', confirm: 'დამატება და დადასტურება', move: 'გადატანა', delete: 'წაშლა', restore: 'აღდგენა' }[modal.kind];
  const scheduleValid = !!schedule && !scheduleLoading && !scheduleError && days.includes(fields.requestedDate) && activeTimes.includes(fields.requestedTime);
  const restoringWaiting = modal.kind === 'restore' && booking?.status === 'waiting';
  const needsVehicleRevision = needsSchedule || modal.kind === 'restore' && !restoringWaiting;
  const vehicleValid = modal.kind === 'delete' || restoringWaiting || fields.bookingType !== 'whole_car' || !!fields.assignedVehicleKey && (!needsVehicleRevision || !!fields.expectedVehicleRevision);
  const detailsValid = !isDetails || (!!normalizePhone(fields.phone) && (!fields.callerPhone.trim() || !!normalizePhone(fields.callerPhone)) && (fields.bookingType === 'parcel' || (fields.bookingType === 'whole_car' ? !!fields.assignedVehicleKey : Number.isInteger(fields.seats) && fields.seats >= 1 && fields.seats <= 8)) && fields.goriAddress.trim().length >= 3 && fields.goriAddress.trim().length <= 500 && (fields.direction === 'gori-tbilisi' || activeStops.some(stop => stop.id === fields.pickupStopId) || (modal.kind === 'edit' && !!booking?.pickupStopId && fields.pickupStopId === booking.pickupStopId)));
  const restoreReady = modal.kind !== 'restore' || booking?.status === 'waiting' || (!originalChecking && (restoreMode === 'select' || (restoreMode === 'original' && originalAvailable)));
  useLayoutEffect(() => {
    if (!embedded || embedded.locked) return;
    embedded.onReport(embedded.id, { fields, input: createBookingInput(fields), valid: detailsValid && vehicleValid && scheduleValid, profileLoading: passengerProfile.status === 'loading' });
  }, [fields, detailsValid, vehicleValid, scheduleValid, passengerProfile.status, embedded?.id, embedded?.locked, embedded?.onReport]);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busyRef.current || embedded?.locked) return;
    const submittedPhone = normalizePhone(fields.phone);
    if (isDetails && !submittedPhone) { setError('მიუთითეთ სწორი ტელეფონის ნომერი.'); return; }
    const submittedCallerPhone = fields.callerPhone.trim() ? normalizePhone(fields.callerPhone) : null;
    if (isDetails && fields.callerPhone.trim() && !submittedCallerPhone) { setError('მიუთითეთ სწორი ზარის ნომერი ან დატოვეთ ცარიელი.'); return; }
    if (isDetails && fields.bookingType === 'passenger' && (!Number.isInteger(fields.seats) || fields.seats < 1 || fields.seats > 8)) { setError('აირჩიეთ 1-დან 8-მდე ადგილი.'); return; }
    if (!detailsValid || !vehicleValid || !restoreReady) { setError('შეავსეთ მგზავრობის მონაცემები.'); return; }
    if (needsSchedule && (!scheduleValid || !staffDateAllowed(fields.requestedDate) || !staffFutureTime(fields.requestedDate, fields.requestedTime))) {
      autoPick.current = false; setClockNow(Date.now()); setFields(current => ({ ...current, requestedDate: staffDefaultDate(current.requestedDate), requestedTime: '', assignedVehicleKey: '', expectedVehicleRevision: undefined }));
      setError('აირჩიეთ მომავალი მოქმედი დრო დღეს ან ხვალ.'); return;
    }
    busyRef.current = true; setBusy(true); setError('');
    try {
      if (modal.kind === 'create') {
        const path = inquiry ? `/admin/calls/${inquiry.id}/convert` : '/admin/bookings';
        const body = JSON.stringify({ phone: submittedPhone, callerPhone: submittedCallerPhone, luggage: fields.luggage, dog: fields.dog, seatPreference: fields.seatPreference, bookingType: fields.bookingType, assignedVehicleKey: fields.assignedVehicleKey || null, expectedVehicleRevision: fields.expectedVehicleRevision, seats: fields.bookingType === 'parcel' ? 0 : fields.seats, direction: fields.direction, requestedDate: fields.requestedDate, requestedTime: fields.requestedTime, goriAddress: fields.goriAddress, pickupStopId: fields.direction === 'tbilisi-gori' ? fields.pickupStopId : null });
        const identity = `${path}:${body}`;
        let key = createAttempts.current.get(identity);
        if (!key) { key = crypto.randomUUID(); createAttempts.current.set(identity, key); }
        await request<Booking>(path, { method: 'POST', headers: { 'Idempotency-Key': key }, body });
      } else if (modal.kind === 'edit') await request<Booking>(`/admin/bookings/${modal.booking.id}`, { method: 'PATCH', body: JSON.stringify({ phone: submittedPhone, luggage: fields.luggage, dog: fields.dog, seatPreference: fields.seatPreference, bookingType: fields.bookingType, assignedVehicleKey: fields.assignedVehicleKey || null, expectedVehicleRevision: fields.expectedVehicleRevision, seats: fields.bookingType === 'parcel' ? 0 : fields.seats, goriAddress: fields.goriAddress, pickupStopId: fields.direction === 'tbilisi-gori' ? fields.pickupStopId : null }) });
      else {
        const vehicle = fields.bookingType === 'whole_car' && !restoringWaiting ? { assignedVehicleKey: fields.assignedVehicleKey, expectedVehicleRevision: fields.expectedVehicleRevision } : {};
        const body = modal.kind === 'delete' ? {} : modal.kind === 'restore' && !needsSchedule ? vehicle : { date: fields.requestedDate, time: fields.requestedTime, ...vehicle };
        await request<Booking>(`/admin/bookings/${modal.booking.id}/${modal.kind}`, { method: 'POST', body: JSON.stringify(body) });
      }
      if (activeRef.current) onComplete({ create: 'ჯავშანი შეიქმნა და დადასტურდა', edit: 'ცვლილებები შენახულია', confirm: 'ჯავშანი დაემატა და დადასტურდა', move: 'ჯავშანი გადატანილია', delete: 'ჯავშანი გადატანილია ისტორიაში', restore: 'ჯავშანი აღდგენილია' }[modal.kind]);
    } catch (cause) {
      if (!activeRef.current) return;
      setError(errorMessage(cause));
      if (cause instanceof ApiError && ['SLOT_INACTIVE', 'SLOT_PAST', 'DATE_OUT_OF_RANGE'].includes(cause.code || '')) {
        autoPick.current = false; setClockNow(Date.now());
        setFields(current => ({ ...current, requestedDate: staffDefaultDate(current.requestedDate), requestedTime: '', assignedVehicleKey: '', expectedVehicleRevision: undefined }));
        if (modal.kind === 'restore' && !needsSchedule) { setOriginalAvailable(false); setRestoreMode('select'); }
        setScheduleRevision(value => value + 1);
      }
    } finally { busyRef.current = false; if (activeRef.current) setBusy(false); }
  }
  const body = <>
    {modal.kind === 'delete' ? <div className="admin-delete-body"><span><Trash2 size={27} /></span><p>ნამდვილად გსურთ ამ ჯავშნის წაშლა?</p><small>მონაცემები ისტორიაში შენარჩუნდება. ჯავშნის აღდგენა ნებისმიერ დროს შეგიძლიათ.</small></div> : <>
      {isDetails && <>
        <div className="admin-operator-location">
          {fields.direction === 'tbilisi-gori' && <label>აყვანის ადგილი თბილისში<select aria-label="აყვანის ადგილი თბილისში" required disabled={locked} value={fields.pickupStopId || ''} onChange={event => update('pickupStopId', Number(event.target.value))}><option value="" disabled>აირჩიეთ გაჩერება</option>{modal.kind === 'edit' && booking?.pickupStopId && !activeStops.some(stop => stop.id === booking.pickupStopId) && <option value={booking.pickupStopId}>{booking.pickupStopName} (გამორთული)</option>}{activeStops.map(stop => <option key={stop.id} value={stop.id}>{stop.name} — {stop.address}{savedStopIds.has(stop.id) ? ' · შენახული' : ''}</option>)}</select>{!activeStops.length && !booking?.pickupStopId && <small className="admin-danger-text">ჯერ დაამატეთ მოქმედი გაჩერება პარამეტრებში.</small>}</label>}
          <SavedAddressPicker addresses={savedAddresses} value={fields.goriAddress} disabled={locked} onChoose={address => update('goriAddress', address)} />
          <label>{fields.direction === 'gori-tbilisi' ? 'აყვანის მისამართი გორში' : 'ჩამოსვლის მისამართი გორში'}<textarea autoFocus={!embedded || embedded.autoFocus} aria-label={fields.direction === 'gori-tbilisi' ? 'აყვანის მისამართი გორში' : 'ჩამოსვლის მისამართი გორში'} required disabled={locked} minLength={3} maxLength={500} rows={1} value={fields.goriAddress} onChange={event => update('goriAddress', event.target.value)} placeholder="ქუჩა, სახლის ნომერი, ორიენტირი" /></label>
          <BookingOptions typeControls={<BookingTypeFields inline value={fields} direction={fields.direction} date={modal.kind === 'edit' ? booking!.assignedDate || booking!.requestedDate : fields.requestedDate} time={modal.kind === 'edit' ? booking!.assignedTime || booking!.requestedTime : fields.requestedTime} bookingId={booking?.id} disabled={locked} onChange={value => { if (busyRef.current || embedded?.locked) return; setFields(current => ({ ...current, ...value, seats: 1, seatPreference: null })); setError(''); }} />} passenger={fields.bookingType === 'passenger'} value={{ luggage: fields.luggage, dog: fields.dog, seatPreference: fields.seatPreference }} disabled={locked} onChange={options => { if (!busyRef.current && !embedded?.locked) { setFields(current => ({ ...current, ...options })); setError(''); } }} />
        </div>
        <div className="operator-booking-phone-fields">
          <label>ტელეფონის ნომერი<input aria-label="ტელეფონის ნომერი" required disabled={locked} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={30} value={fields.phone} onChange={event => update('phone', event.target.value)} onBlur={event => update('phone', formatPhone(event.target.value))} placeholder="მაგ. 555 12 34 56" /></label>
          {(modal.kind !== 'edit' || fields.callerPhone) && <label>ზარის ნომერი<input aria-label="ზარის ნომერი" disabled={locked} readOnly={modal.kind === 'edit' || !!inquiry || !!embedded?.callerLocked} type="tel" inputMode="tel" autoComplete="off" maxLength={30} value={fields.callerPhone} onChange={event => update('callerPhone', event.target.value)} onBlur={event => update('callerPhone', formatPhone(event.target.value))} placeholder="თუ სხვა ნომრიდან დაგირეკეს" /><small>{modal.kind === 'edit' || inquiry || embedded?.callerLocked ? 'საწყისი ზარის ნომერი შენარჩუნებულია.' : 'არასავალდებულო — შეავსეთ, თუ ზარის ნომერი განსხვავდება.'}</small></label>}
        </div>
        {isDetails && passengerProfile.status === 'loading' && <p className="admin-form-hint admin-profile-feedback" role="status"><Loader2 size={15} className="admin-spin" />შენახული მისამართების ძიება…</p>}
        {isDetails && passengerProfile.status === 'found' && <p className="admin-form-hint admin-profile-feedback" role="status"><CheckCircle2 size={16} /><span>მისამართები ნაპოვნია. აირჩიეთ შენახული ან შეიყვანეთ ახალი. თქვენ მიერ შეცვლილი ან გასუფთავებული ველები შენარჩუნდება.</span></p>}
        {isDetails && passengerProfile.status === 'error' && <p className="admin-form-hint admin-profile-feedback admin-profile-error" role="status"><span>მისამართები ვერ ჩაიტვირთა. შეავსეთ ხელით.</span><button type="button" className="admin-text-button" disabled={locked} onClick={passengerProfile.retry}>ხელახლა ცდა</button></p>}
        <fieldset className="admin-operator-group" role="group" aria-label="მიმართულება"><legend>მიმართულება</legend><div className="admin-operator-directions">{Object.entries(directions).map(([value, label]) => <button type="button" key={value} disabled={locked || modal.kind === 'edit'} aria-pressed={fields.direction === value} onClick={() => update('direction', value as Direction)}>{label}</button>)}</div></fieldset>
        {fields.bookingType === 'passenger' && <fieldset className="admin-operator-group" role="group" aria-label="ადგილების რაოდენობა"><legend>ადგილების რაოდენობა</legend><div className="admin-operator-seats">{Array.from({ length: 8 }, (_, index) => index + 1).map(count => <button type="button" key={count} aria-label={`${count} ადგილი`} aria-pressed={fields.seats === count} disabled={locked} onClick={() => update('seats', count)}>{count}</button>)}</div></fieldset>}
        {fields.direction === 'gori-tbilisi' && <div className="admin-operator-fixed-stop"><MapPin size={16} /><span>თბილისში: <strong>{booking?.didubeName || config.didubeName}</strong>{(booking?.didubeAddress || config.didubeAddress) && ` · ${booking?.didubeAddress || config.didubeAddress}`}</span></div>}
      </>}
      {!isDetails && !restoringWaiting && fields.bookingType === 'whole_car' && <BookingTypeFields lockType value={fields} direction={fields.direction} date={modal.kind === 'restore' && !needsSchedule ? booking!.assignedDate || booking!.requestedDate : fields.requestedDate} time={modal.kind === 'restore' && !needsSchedule ? booking!.assignedTime || booking!.requestedTime : fields.requestedTime} bookingId={booking?.id} disabled={locked} onChange={value => setFields(current => ({ ...current, ...value }))} />}
      {!isDetails && <div className="admin-order-summary"><ArrowRightLeft size={18} /><strong>{directions[fields.direction]}</strong><span>{fields.bookingType !== 'passenger' ? <BookingTypeSummary bookingType={fields.bookingType} assignedVehicleName={booking?.assignedVehicleName} /> : `${fields.seats} ადგილი`}</span></div>}
      {modal.kind === 'restore' && booking?.status === 'confirmed' && <div className="admin-operator-restore">
        {originalChecking ? <p role="status"><Loader2 size={16} className="admin-spin" />თავდაპირველი დრო მოწმდება…</p> : <>
          <div className="admin-operator-restore-options" role="group" aria-label="აღდგენის დრო"><button type="button" aria-label="თავდაპირველი დროის შენარჩუნება" aria-pressed={restoreMode === 'original'} disabled={locked || !originalAvailable} onClick={() => { setRestoreMode('original'); setError(''); setFields(current => ({ ...current, assignedVehicleKey: booking?.assignedVehicleKey || '', expectedVehicleRevision: undefined })); }}>თავდაპირველი დრო</button><button type="button" aria-label="ახალი დროის არჩევა" aria-pressed={restoreMode === 'select'} disabled={locked} onClick={chooseRestoreTime}>ახალი დროის არჩევა</button></div>
          {restoreMode === 'original' && <p>ჯავშანი აღდგება უცვლელად: {dateLabel(booking.assignedDate || booking.requestedDate, { year: 'numeric' })} · {booking.assignedTime || booking.requestedTime}</p>}
          {!originalAvailable && !originalError && <p>თავდაპირველი დრო გამორთულია. აირჩიეთ ახალი მომავალი დრო.</p>}
          {originalError && <div className="admin-error">{originalError}<button type="button" disabled={locked} onClick={() => setOriginalRevision(value => value + 1)}>თავდაპირველი დროის ხელახლა შემოწმება</button></div>}
        </>}
      </div>}
      {needsSchedule && <>
        <fieldset className="admin-operator-group" role="group" aria-label="თარიღი"><legend>თარიღი</legend><div className="admin-operator-days">{days.map((day, index) => { const label = ['დღეს', 'ხვალ'][index]; return <button type="button" key={day} aria-label={`${label}, ${dateLabel(day)}`} aria-pressed={fields.requestedDate === day} disabled={locked} onClick={() => update('requestedDate', day)}><span>{label}</span><small>{dateLabel(day)}</small></button>; })}</div></fieldset>
        <fieldset className="admin-operator-group" role="group" aria-label="დრო"><legend>დრო</legend>{scheduleLoading || !schedule ? <p className="admin-operator-time-status" role="status">{scheduleError ? 'განრიგი ვერ ჩაიტვირთა.' : 'დროები იტვირთება…'}</p> : activeTimes.length ? <div className="admin-operator-times">{activeTimes.map(slot => <button type="button" key={slot} aria-pressed={fields.requestedTime === slot} disabled={locked} onClick={() => update('requestedTime', slot)}>{slot}</button>)}</div> : <div className="admin-notice">არჩეულ დღეზე მომავალი მოქმედი დრო არ არის. აირჩიეთ სხვა დღე.</div>}</fieldset>
        {scheduleError && <div className="admin-error" role="alert">{scheduleError}<button type="button" disabled={locked} onClick={() => setScheduleRevision(value => value + 1)}>განრიგის ხელახლა ჩატვირთვა</button></div>}
        {!scheduleLoading && schedule && activeTimes.length > 0 && !fields.requestedTime && <p className="admin-form-hint">აირჩიეთ მომავალი მოქმედი დრო. ჯავშანი ავტომატურად არ გადაიტანება.</p>}
        {modal.kind === 'confirm' && <p className="admin-form-hint"><CheckCircle2 size={16} />დამატება განაცხადს ავტომატურად დაადასტურებს.</p>}
      </>}
    </>}
    {modal.kind === 'restore' && booking?.status === 'waiting' && <p className="admin-form-hint"><Inbox size={16} />{booking.source === 'public' ? 'განაცხადი საიტის ჯავშნების რიგში დაბრუნდება და დადასტურებას დაელოდება.' : 'განაცხადი შემოსულების რიგში დაბრუნდება და დადასტურებას დაელოდება.'}</p>}
    {error && <div className="admin-error" role="alert">{error}</div>}
  </>;
  if (embedded) return <div className="admin-manual-passenger-fields">{body}</div>;
  return <Dialog title={inquiry ? 'ზარის მიხედვით ჯავშნის შექმნა' : title} subtitle={booking ? `${booking.name?.trim() ? `${booking.name} · ` : ''}${formatPhone(booking.phone)} · #${String(booking.id).padStart(4, '0')}` : inquiry ? 'შეავსეთ მგზავრობის მონაცემები. ზარი დადასტურებულ ჯავშნად გადაიქცევა.' : 'ოპერატორის მიერ შექმნილი ჯავშანი მაშინვე დადასტურდება.'} className={modal.kind === 'delete' ? undefined : 'admin-operator-booking-dialog'} busy={locked} onClose={() => { if (!busyRef.current) onClose(); }}><form onSubmit={submit} className={`admin-booking-form${modal.kind === 'delete' ? '' : ' admin-operator-booking-form'}`}>
    {body}
    <footer className="admin-dialog-footer"><button type="button" className="admin-secondary" disabled={busy} onClick={onClose}>გაუქმება</button><button className={modal.kind === 'delete' ? 'admin-danger-button' : 'admin-primary'} disabled={busy || !detailsValid || !vehicleValid || !restoreReady || (needsSchedule && !scheduleValid)}>{busy && <Loader2 size={17} className="admin-spin" />}{actionLabel}</button></footer>
  </form></Dialog>;
}


function AnalyticsPanel({ refresh }: { refresh: number }) {
  const [from, setFrom] = useState(() => addDays(today(), -6));
  const [to, setTo] = useState(today);
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => { let active = true; if (from > to) { setError('საწყისი თარიღი უნდა იყოს საბოლოო თარიღამდე.'); setLoading(false); return; } setLoading(true); setError(''); request<Analytics>(`/admin/analytics?${query({ from, to })}`).then(result => { if (active) setData(result); }).catch(cause => { if (active) setError(errorMessage(cause)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [from, to, refresh]);
  const max = Math.max(1, ...(data?.days.map(day => day.orders) || []));
  return <div className="admin-analytics"><section className="admin-analytics-period"><div><h2>მგზავრობების მიმოხილვა</h2><p>ჯავშნები და ადგილების რაოდენობა არჩეულ პერიოდში</p></div><div><label>დან<input type="date" value={from} max={to} onChange={event => setFrom(event.target.value)} /></label><label>მდე<input type="date" value={to} min={from} onChange={event => setTo(event.target.value)} /></label></div></section>{error && <div className="admin-error">{error}</div>}{loading ? <Loading /> : data && <><div className="admin-stat-grid">{[{ label: 'შემოსული განაცხადები', value: data.totals.incoming, icon: Inbox, className: 'amber' }, { label: 'დადასტურებული ჯავშნები', value: data.totals.confirmed, icon: CheckCircle2, className: 'green' }, { label: 'ადგილები', value: data.totals.seats, icon: Users, className: 'blue' }, { label: 'წაშლილი ჯავშნები', value: data.totals.deleted, icon: History, className: 'gray' }].map(({ label, value, icon: Icon, className }) => <div className="admin-stat-card" key={label}><span className={className}><Icon size={21} /></span><small>{label}</small><strong>{value}</strong></div>)}</div><div className="admin-analytics-grid"><section className="admin-chart-card"><h2>ჯავშნები დღეების მიხედვით</h2>{data.days.length ? <div className="admin-chart-scroll"><div className="admin-bar-chart">{data.days.map(day => <div className="admin-bar-column" key={day.date}><span>{day.orders}</span><div className="admin-bar-track"><div className="admin-chart-bar" style={{ height: `${Math.max(day.orders ? 5 : 0, day.orders / max * 100)}%` }} title={`${day.orders} ჯავშანი · ${day.seats} ადგილი`} /></div><small>{dateLabel(day.date)}</small></div>)}</div></div> : <p className="admin-muted">ამ პერიოდში ჯავშნები არ არის.</p>}</section><section className="admin-chart-card"><h2>მიმართულებები</h2>{data.directions.map(item => <div className="admin-direction-stat" key={item.direction}><div><MapPin size={19} /><strong>{directions[item.direction]}</strong></div><p><b>{item.orders}</b> ჯავშანი <span>· {item.seats} ადგილი</span></p><div className="admin-direction-track"><span style={{ width: `${data.totals.confirmed ? Math.min(100, item.orders / data.totals.confirmed * 100) : 0}%` }} /></div></div>)}</section></div></>}</div>;
}
