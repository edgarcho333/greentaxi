import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, ArrowUpRight, Banknote, CalendarDays, CarFront, Check, CheckCircle2, Clock3, Dog, LoaderCircle, Luggage, MapPin, Menu, Minus, Package, Phone, Plus, Users, X } from 'lucide-react';
import { ApiError, addDays, request, type BookingType, type PublicBookingWindow, type PublicConfig, type PublicSlots, type Slot } from '../api';
import { formatPhone, normalizePhone } from '../../shared/phone';
import { PUBLIC_BOOKING_OFFICE_PHONE } from '../../shared/public-booking';
import PublicBookingAccessCard from './PublicBookingAccessCard';
import PassengerInstallOffer from './PassengerInstallOffer';
import AppStoreBadges from './AppStoreBadges';
import { parsePublicBookingLink, rememberPublicBookingLink, type SavedPublicBookingLink } from './public-booking-links';
import './public.css';

type Field = 'date' | 'time' | 'phone' | 'goriAddress';
type Errors = Partial<Record<Field, string>>;
type Receipt = { date: string; time: string; seats: number; bookingType: BookingType; luggage: boolean; dog: boolean; managementLink?: SavedPublicBookingLink };
type Submission = { key: string; payload: string; receipt: Receipt };
type SlotState = { key: string; loading: boolean; slots: Slot[]; error: string };
const months = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
const dayFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tbilisi', year: 'numeric', month: '2-digit', day: '2-digit' });
function tbilisiDay(timestamp: number) {
  const parts = dayFormatter.formatToParts(new Date(timestamp));
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
function dateLabel(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'იტვირთება…';
  const [, month, day] = value.split('-');
  return `${Number(day)} ${months[Number(month) - 1]}`;
}
const typeLabel = (type: BookingType) => type === 'parcel' ? 'გზავნილი' : type === 'whole_car' ? 'მთლიანი მანქანა' : 'მგზავრობა';
const future = (date: string, time: string, timestamp: number) => new Date(`${date}T${time}:00+04:00`).getTime() > timestamp;

export default function BookingPage() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [bookingWindow, setBookingWindow] = useState<PublicBookingWindow | null>(null);
  const [serverTime, setServerTime] = useState(0);
  const clock = useRef<{ timestamp: number; received: number; serverStamp: number } | null>(null);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [seats, setSeats] = useState(1);
  const [phone, setPhone] = useState('');
  const [goriAddress, setGoriAddress] = useState('');
  const [bookingType, setBookingType] = useState<BookingType>('passenger');
  const [luggage, setLuggage] = useState(false);
  const [dog, setDog] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState('');
  const [configRetry, setConfigRetry] = useState(0);
  const [slotsRetry, setSlotsRetry] = useState(0);
  const [slotsState, setSlotsState] = useState<SlotState>({ key: '', loading: true, slots: [], error: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState('');
  const [calendarNotice, setCalendarNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retryPending, setRetryPending] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const submission = useRef<Submission | null>(null);
  const submittingLock = useRef(false);
  const errorSummary = useRef<HTMLDivElement>(null);
  const successHeading = useRef<HTMLHeadingElement>(null);
  const bookingHeading = useRef<HTMLHeadingElement>(null);
  const currentDay = bookingWindow ? serverTime ? tbilisiDay(serverTime) : bookingWindow.today : '';
  const tomorrow = currentDay ? addDays(currentDay, 1) : '';
  const slotKey = `${date}:${currentDay}`;
  const maxTomorrowTime = bookingWindow?.tomorrowMaxTime ?? '13:00';
  const currentSlots = slotsState.key === slotKey ? slotsState.slots.filter(slot => slot.active && future(date, slot.time, serverTime)
    && (date === currentDay || date === tomorrow && slot.time <= maxTomorrowTime)
    && !(slot.totalSeats && slot.totalSeats > 0 && (
      (slot.freeSeats !== undefined && slot.freeSeats <= 0)
      || (bookingType === 'passenger' && slot.freeSeats !== undefined && slot.freeSeats < seats)
      || (bookingType === 'whole_car' && slot.freeWholeCars !== undefined && slot.freeWholeCars <= 0)
    ))) : [];
  const loadingSlots = slotsState.key !== slotKey || slotsState.loading && !slotsState.slots.length;
  const locked = submitting || retryPending;

  const acceptWindow = useCallback((value: PublicBookingWindow | undefined) => {
    const timestamp = value && Date.parse(value.serverNow);
    if (!value || !timestamp || !/^\d{4}-\d{2}-\d{2}$/.test(value.today) || !/^\d{4}-\d{2}-\d{2}$/.test(value.tomorrow)) throw new Error('დაჯავშნის ინფორმაცია ვერ ჩაიტვირთა. სცადეთ ხელახლა.');
    if (!clock.current || timestamp >= clock.current.serverStamp) {
      const received = performance.now();
      const projected = clock.current ? clock.current.timestamp + received - clock.current.received : timestamp;
      const accepted = Math.max(timestamp, projected);
      clock.current = { timestamp: accepted, received, serverStamp: timestamp };
      setServerTime(accepted); setBookingWindow(value);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController(); setConfigLoading(true); setConfigError('');
    const timeout = window.setTimeout(() => { setConfigError('ინფორმაციის ჩატვირთვას მეტი დრო სჭირდება. სცადეთ ხელახლა.'); setConfigLoading(false); controller.abort(); }, 15_000);
    request<PublicConfig>('/public/config', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      acceptWindow(data.bookingWindow); setConfig(data); setConfigLoading(false);
    }).catch(cause => { if (!controller.signal.aborted) { setConfigError(cause instanceof Error ? cause.message : 'ინფორმაცია ვერ ჩაიტვირთა.'); setConfigLoading(false); } }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [configRetry, acceptWindow]);

  useEffect(() => {
    let timer: number;
    const tick = () => {
      const value = clock.current ? clock.current.timestamp + performance.now() - clock.current.received : 0;
      if (value) setServerTime(value);
      timer = window.setTimeout(tick, value ? Math.min(30_000, 60_025 - value % 60_000) : 1_000);
    };
    tick();
    const visible = () => {
      if (document.visibilityState === 'hidden') return;
      if (clock.current) setServerTime(clock.current.timestamp + performance.now() - clock.current.received);
      setConfigRetry(value => value + 1); setSlotsRetry(value => value + 1);
    };
    window.addEventListener('focus', visible); document.addEventListener('visibilitychange', visible);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', visible); document.removeEventListener('visibilitychange', visible); };
  }, []);

  useEffect(() => {
    if (!currentDay || locked || receipt) return;
    if (date !== currentDay && date !== tomorrow) {
      if (date) setCalendarNotice('დღე შეიცვალა. აირჩიეთ გამგზავრების დრო — თქვენი სხვა მონაცემები შენახულია.');
      setDate(currentDay); setTime('');
    }
  }, [currentDay, tomorrow, date, locked, receipt]);

  useEffect(() => {
    if (!date || !currentDay || date !== currentDay && date !== tomorrow || receipt) return;
    const controller = new AbortController();
    setSlotsState(previous => ({ key: slotKey, loading: true, slots: previous.key === slotKey ? previous.slots : [], error: '' }));
    const timeout = window.setTimeout(() => { setSlotsState({ key: slotKey, loading: false, slots: [], error: 'დროების ჩატვირთვას მეტი დრო სჭირდება. სცადეთ ხელახლა.' }); controller.abort(); }, 15_000);
    request<PublicSlots>(`/public/slots?direction=gori-tbilisi&date=${encodeURIComponent(date)}`, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      acceptWindow(data.bookingWindow); setSlotsState({ key: slotKey, loading: false, slots: data.slots, error: '' });
    }).catch(cause => {
      if (controller.signal.aborted) return;
      setSlotsState({ key: slotKey, loading: false, slots: [], error: cause instanceof Error ? cause.message : 'დროები ვერ ჩაიტვირთა.' });
      if (cause instanceof ApiError && cause.code === 'PUBLIC_DATE_UNAVAILABLE') setConfigRetry(value => value + 1);
    }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [date, currentDay, tomorrow, slotKey, slotsRetry, receipt, acceptWindow]);

  useEffect(() => {
    if (receipt || retryPending) return;
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden') setSlotsRetry(value => value + 1); }, 60_000);
    return () => window.clearInterval(timer);
  }, [receipt, retryPending]);
  useEffect(() => {
    if (time && !loadingSlots && !slotsState.error && !locked && !currentSlots.some(slot => slot.time === time)) {
      setTime(''); setCalendarNotice('არჩეული დრო აღარ არის ხელმისაწვდომი. აირჩიეთ სხვა დრო — თქვენი სხვა მონაცემები შენახულია.');
    }
  }, [time, currentSlots, loadingSlots, slotsState.error, locked]);
  useEffect(() => { if (receipt) successHeading.current?.focus(); }, [receipt]);

  function clearError(field: Field) { setErrors(previous => ({ ...previous, [field]: undefined })); setSubmitError(''); }
  function chooseDay(value: string) { if (date !== value) { setDate(value); setTime(''); setCalendarNotice(''); clearError('date'); clearError('time'); } }
  function chooseType(value: BookingType) { setBookingType(current => current === value ? 'passenger' : value); setSubmitError(''); }
  function showErrors(value: Errors) { setErrors(value); setSubmitError(''); requestAnimationFrame(() => errorSummary.current?.focus()); }

  async function send(attempt: Submission) {
    submittingLock.current = true; setSubmitting(true); setSubmitError('');
    try {
      const result = await request<{ id: number; managementUrl?: string }>('/bookings', { method: 'POST', headers: { 'Idempotency-Key': attempt.key }, body: attempt.payload });
      if (!Number.isInteger(result.id) || result.id < 1) throw new Error('განაცხადის მიღება ვერ გადამოწმდა. სცადეთ ხელახლა.');
      const personalLink = typeof result.managementUrl === 'string' ? parsePublicBookingLink(result.managementUrl, result.id) : null;
      if (personalLink) rememberPublicBookingLink(personalLink);
      setReceipt({ ...attempt.receipt, ...(personalLink ? { managementLink: personalLink } : {}) }); submission.current = null; setRetryPending(false);
    } catch (cause) {
      const uncertain = !(cause instanceof ApiError) || cause.status >= 500 || cause.status === 408;
      setRetryPending(uncertain);
      setSubmitError(uncertain ? 'კავშირი შეფერხდა. განაცხადი შეიძლება უკვე მიღებულია. იგივე განაცხადის გადასამოწმებლად დააჭირეთ „გაგზავნის შემოწმება“.' : cause.message);
      if (!uncertain && cause instanceof ApiError && /^(PUBLIC_(DATE|TIME)_UNAVAILABLE|SLOT_PAST|SLOT_INACTIVE)$/.test(cause.code ?? '')) { setConfigRetry(value => value + 1); setSlotsRetry(value => value + 1); }
      requestAnimationFrame(() => errorSummary.current?.focus());
    } finally { submittingLock.current = false; setSubmitting(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submittingLock.current) return;
    if (retryPending && submission.current) { await send(submission.current); return; }
    const next: Errors = {};
    if (!date || date !== currentDay && date !== tomorrow) next.date = 'აირჩიეთ დღეს ან ხვალ.';
    if (!time || loadingSlots || !currentSlots.some(slot => slot.time === time)) next.time = 'აირჩიეთ გამგზავრების დრო.';
    if (!normalizePhone(phone)) next.phone = 'მიუთითეთ სწორი ტელეფონის ნომერი.';
    if (goriAddress.trim().length < 3) next.goriAddress = 'მიუთითეთ აყვანის მისამართი გორში.';
    if (Object.keys(next).length) { showErrors(next); return; }
    if (!config || !bookingWindow || configError || slotsState.error) { setSubmitError('მგზავრობის ინფორმაცია ჯერ არ ჩატვირთულა. სცადეთ ხელახლა.'); requestAnimationFrame(() => errorSummary.current?.focus()); return; }
    const count = bookingType === 'passenger' ? seats : 0;
    const snapshot: Receipt = { date, time, seats: count, bookingType, luggage, dog };
    const payload = JSON.stringify({ phone: normalizePhone(phone), seats: count, direction: 'gori-tbilisi', requestedDate: date, requestedTime: time, goriAddress: goriAddress.trim(), bookingType, luggage, dog });
    if (!submission.current || submission.current.payload !== payload) submission.current = { key: crypto.randomUUID(), payload, receipt: snapshot };
    await send(submission.current);
  }
  function startNewBooking() {
    setReceipt(null); setDate(currentDay); setTime(''); setSeats(1); setPhone(''); setGoriAddress(''); setBookingType('passenger'); setLuggage(false); setDog(false);
    setErrors({}); setSubmitError(''); setCalendarNotice(''); setRetryPending(false); submission.current = null; setConfigRetry(value => value + 1); setSlotsRetry(value => value + 1);
    requestAnimationFrame(() => bookingHeading.current?.focus());
  }
  const fieldError = (field: Field) => errors[field] ? <span className="booking-field-error" id={`booking-${field}-error`}>{errors[field]}</span> : null;

  return <div className="public-page">
    <header className="public-header"><a className="public-brand" href="/" aria-label="GreenTaxi — მთავარი გვერდი"><img className="public-brand-mark" src="/brand-mark.png" alt="" width={36} height={36} /><span>Green<strong>Taxi</strong></span></a><button className="public-menu-toggle" type="button" aria-label={menuOpen ? 'მენიუს დახურვა' : 'მენიუს გახსნა'} aria-expanded={menuOpen} aria-controls="public-navigation" onClick={() => setMenuOpen(value => !value)}>{menuOpen ? <X size={23} /> : <Menu size={23} />}</button><nav className={`public-header-nav${menuOpen ? ' is-open' : ''}`} id="public-navigation" aria-label="მთავარი ნავიგაცია"><a href="#routes" onClick={() => setMenuOpen(false)}>მარშრუტი</a><a href="#help" onClick={() => setMenuOpen(false)}>დახმარება</a><a href="/booking">ჩემი ჯავშნები</a><a href="/driver" className="public-driver-link"><CarFront size={18} />მძღოლებისთვის</a><a href="/admin" className="public-admin-link">თანამშრომლებისთვის <ArrowUpRight size={16} /></a></nav></header>
    <main className="public-main"><div className="public-booking-column"><section className="public-hero" aria-labelledby="public-title"><span className="public-eyebrow">ყოველდღე, თქვენი მისამართიდან</span><h1 id="public-title">გორი <ArrowRight aria-hidden="true" /> თბილისი</h1><p>აირჩიეთ დრო და გამოგვიგზავნეთ განაცხადი.</p><AppStoreBadges className="public-hero-badges" /><PassengerInstallOffer /></section>
      <section className="booking-card" id="booking" aria-labelledby="booking-title">{receipt ? <div className="booking-success"><CheckCircle2 className="booking-success-icon" size={56} /><span className="booking-eyebrow">განაცხადი მიღებულია</span><h2 id="booking-title" ref={successHeading} tabIndex={-1}>თქვენი განაცხადი მიღებულია</h2><p>ოპერატორი გადაამოწმებს განაცხადს და დაგიდასტურებთ მგზავრობას.</p><div className="booking-success-summary"><div><MapPin size={20} /><span>გორი → თბილისი</span></div><div><CalendarDays size={20} /><span>{dateLabel(receipt.date)}</span><strong>{receipt.time}</strong></div><div><Users size={20} /><span>{receipt.bookingType === 'passenger' ? `${receipt.seats} ადგილი` : typeLabel(receipt.bookingType)}</span></div>{(receipt.luggage || receipt.dog) && <div>{receipt.luggage && <span>ბარგი</span>}{receipt.dog && <span>ძაღლი</span>}</div>}</div><p className="booking-pending-note"><Clock3 size={20} /><span>{receipt.bookingType === 'whole_car' ? 'მანქანასა და მძღოლს ოპერატორი შეგირჩევთ. მგზავრობა ჯერ ელოდება დადასტურებას.' : 'მგზავრობა ძალაშია ოპერატორის დადასტურების შემდეგ.'}</span></p>{receipt.managementLink ? <PublicBookingAccessCard link={receipt.managementLink} /> : <p className="booking-receipt-help">ჯავშნის საკითხებზე დაუკავშირდით ოფისს: <a href={`tel:+995${PUBLIC_BOOKING_OFFICE_PHONE}`}>{formatPhone(PUBLIC_BOOKING_OFFICE_PHONE)}</a></p>}<div className="booking-success-app-cta"><div className="booking-success-app-head"><img src="/driver-icons/icon-192.png" alt="" width={44} height={44} /><div><strong>გადმოწერეთ Green Taxi აპლიკაცია</strong><span>მიიღეთ მყისიერი Push შეტყობინება დადასტურებაზე და შემდეგ ჯერზე დაჯავშნეთ 1 შეხებით.</span></div></div><AppStoreBadges className="booking-success-badges" /></div><button className="booking-submit" type="button" onClick={startNewBooking}>ახალი განაცხადი <ArrowRight size={21} /></button></div> : <>
        <div className="booking-card-top"><h2 id="booking-title" ref={bookingHeading} tabIndex={-1}>დაჯავშნე მგზავრობა</h2><span>მარტივი განაცხადი</span></div>
        {configError && <div className="booking-load-error" role="alert"><span>{configError}</span><button type="button" disabled={configLoading} onClick={() => setConfigRetry(value => value + 1)}>ხელახლა ცდა</button></div>}
        <form className="booking-form" onSubmit={submit} noValidate aria-busy={submitting}><fieldset className="booking-fields" disabled={locked}><legend className="booking-sr-only">მგზავრობის მონაცემები</legend>
          <div className="booking-route" aria-label="გორი → თბილისი"><div><span>საიდან</span><strong><MapPin size={20} />გორი</strong></div><ArrowRight className="booking-route-arrow" size={24} aria-hidden="true" /><div><span>სად</span><strong><MapPin size={20} />თბილისი</strong></div></div>
          <div className={`booking-day-and-seats${bookingType !== 'passenger' ? ' without-seats' : ''}`}><div className="booking-field"><span className="booking-label">დღე</span><div className="booking-days" role="group" aria-label="მგზავრობის დღე"><button type="button" aria-pressed={!!date && date === currentDay} disabled={!currentDay} onClick={() => chooseDay(currentDay)}>დღეს<small>{dateLabel(currentDay)}</small></button><button type="button" aria-pressed={!!date && date === tomorrow} disabled={!tomorrow} onClick={() => chooseDay(tomorrow)}>ხვალ<small>{dateLabel(tomorrow)}</small></button></div>{fieldError('date')}</div>{bookingType === 'passenger' && <div className="booking-field"><label htmlFor="booking-seats">ადგილები</label><div className="booking-seat-control"><button type="button" aria-label="ადგილების რაოდენობის შემცირება" disabled={seats === 1} onClick={() => setSeats(value => Math.max(1, value - 1))}><Minus size={20} /></button><input id="booking-seats" aria-label="ადგილების რაოდენობა" type="number" inputMode="numeric" value={seats} min={1} max={8} readOnly onKeyDown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); setSeats(value => Math.max(1, Math.min(8, value + (event.key === 'ArrowUp' ? 1 : -1)))); } }} /><button type="button" aria-label="ადგილების რაოდენობის გაზრდა" disabled={seats === 8} onClick={() => setSeats(value => Math.min(8, value + 1))}><Plus size={20} /></button></div></div>}</div>
          {date === tomorrow && !!tomorrow && <p className="booking-window-note"><Clock3 size={19} /><span>ხვალისთვის ჯავშანი მიიღება 13:00-ის ჩათვლით. მოგვიანო საათები გაიხსნება ხვალ, 00:00-ზე.</span></p>}
          {calendarNotice && <p className="booking-calendar-notice" role="status">{calendarNotice}</p>}
          <div className="booking-time-field"><div className="booking-time-heading"><span id="booking-time-label">გასვლის დრო</span>{!loadingSlots && currentSlots.length > 0 && <small>{currentSlots.length} რეისი</small>}</div>{loadingSlots ? <div className="booking-slots-message" role="status"><LoaderCircle className="booking-spinner" size={20} />დროები იტვირთება…</div> : slotsState.error ? <div className="booking-load-error" role="alert"><span>{slotsState.error}</span><button type="button" onClick={() => setSlotsRetry(value => value + 1)}>ხელახლა ცდა</button></div> : !currentSlots.length ? <div className="booking-slots-message" role="status">ამ დღისთვის ხელმისაწვდომი რეისები არ არის. აირჩიეთ სხვა დღე.</div> : <div className="booking-times" role="group" aria-label="მგზავრობის დრო" aria-describedby={errors.time ? 'booking-time-error' : undefined}>{currentSlots.map(slot => <button type="button" key={slot.time} aria-pressed={time === slot.time} className={time === slot.time ? 'is-selected' : ''} onClick={() => { setTime(slot.time); clearError('time'); setCalendarNotice(''); }}><span>{slot.time}</span>{time === slot.time && <Check size={16} aria-hidden="true" />}</button>)}</div>}{fieldError('time')}</div>
          <div className="booking-contact-row"><div className="booking-field"><label htmlFor="booking-phone">ტელეფონის ნომერი</label><div className="booking-input-icon"><Phone size={20} /><input id="booking-phone" type="tel" autoComplete="tel" inputMode="tel" value={phone} required maxLength={32} placeholder="599 12 34 56" aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'booking-phone-error' : undefined} onChange={event => { setPhone(event.target.value); clearError('phone'); }} onBlur={() => setPhone(value => formatPhone(value))} /></div>{fieldError('phone')}</div></div>
          <div className="booking-field"><label htmlFor="booking-address">აყვანის მისამართი გორში</label><textarea id="booking-address" aria-label="აყვანის მისამართი გორში" autoComplete="street-address" value={goriAddress} required maxLength={500} rows={2} placeholder="ქუჩა, სახლის ნომერი, ორიენტირი…" aria-invalid={!!errors.goriAddress} aria-describedby={errors.goriAddress ? 'booking-goriAddress-error' : undefined} onChange={event => { setGoriAddress(event.target.value); clearError('goriAddress'); }} />{fieldError('goriAddress')}</div>
          <div className="booking-extra-services" role="group" aria-label="დამატებითი სერვისები"><h3>დამატებითი სერვისები</h3><div className="booking-service-options"><button type="button" aria-pressed={luggage} onClick={() => setLuggage(value => !value)}><Luggage size={22} />ბარგი{luggage && <Check size={17} />}</button><button type="button" aria-pressed={dog} onClick={() => setDog(value => !value)}><Dog size={22} />ძაღლი{dog && <Check size={17} />}</button><button type="button" aria-pressed={bookingType === 'parcel'} onClick={() => chooseType('parcel')}><Package size={22} />გზავნილი{bookingType === 'parcel' && <Check size={17} />}</button><button type="button" aria-pressed={bookingType === 'whole_car'} onClick={() => chooseType('whole_car')}><CarFront size={22} />მთლიანი მანქანა{bookingType === 'whole_car' && <Check size={17} />}</button></div>{bookingType !== 'passenger' && <p className="booking-service-note">{bookingType === 'parcel' ? 'გზავნილი სამგზავრო ადგილს არ იკავებს.' : 'მთლიან მანქანას ითხოვთ. მანქანასა და მძღოლს ოპერატორი შეგირჩევთ.'}</p>}</div>
        </fieldset>
        {(submitError || Object.values(errors).some(Boolean)) && <div className="booking-submit-error" ref={errorSummary} role="alert" tabIndex={-1}>{submitError || 'გთხოვთ, შეამოწმოთ მონიშნული ველები.'}</div>}
        <section className="booking-cancellation-policy" aria-label="გაუქმების პირობები"><h3>გაუქმების პირობები</h3><p>დადასტურებამდე განაცხადის გაუქმება უფასოა ნებისმიერ დროს. დადასტურებული ჯავშნის უფასოდ გაუქმება შეგიძლიათ რეისამდე სულ მცირე 1 საათით ადრე.</p><p>გვიანი გაუქმებისას მგზავრობის საფასური გადასახდელია. დაუკავშირდით ოფისს: <a href={`tel:+995${PUBLIC_BOOKING_OFFICE_PHONE}`}>{formatPhone(PUBLIC_BOOKING_OFFICE_PHONE)}</a>.</p></section>
        <div className="booking-ticket-footer"><p className="booking-confirmation-note"><Clock3 size={19} /><span>განაცხადს გადაამოწმებს და დაადასტურებს ოპერატორი.</span></p><button type="submit" className="booking-submit" disabled={submitting || !retryPending && (configLoading || !bookingWindow || loadingSlots || !!configError || !!slotsState.error)}>{submitting ? <><LoaderCircle className="booking-spinner" size={20} />იგზავნება…</> : <>{retryPending ? 'გაგზავნის შემოწმება' : 'ჯავშნის გაგზავნა'}<ArrowRight size={22} /></>}</button></div></form>
      </>}</section></div>
      <aside className="public-information"><section className="public-routes" id="routes" aria-labelledby="public-routes-title"><CarFront size={38} /><h2 id="public-routes-title">თქვენი მისამართიდან<br />თბილისამდე</h2><div className="public-route-explanation"><h3>გორი <ArrowRight size={23} /> თბილისი</h3><p>გორში აგიყვანთ მითითებული მისამართიდან. თბილისში — {config?.didubeName || 'დიდუბე'}.</p>{config?.didubeAddress && <small>{config.didubeAddress}</small>}</div><div className="public-route-benefits"><span><Users size={19} />1–8 ადგილი</span><span><CalendarDays size={19} />დღეს ან ხვალ</span></div></section><section className="public-help" id="help" aria-labelledby="public-help-title"><h2 id="public-help-title">როგორ მუშაობს?</h2><ol className="public-help-steps"><li><span>1</span><div><h3>აირჩიეთ დღე და დრო</h3><p>ხვალის რეისები წინასწარ ხელმისაწვდომია 13:00-ის ჩათვლით.</p></div></li><li><span>2</span><div><h3>შეავსეთ ერთი ფორმა</h3><p>მიუთითეთ ტელეფონი, აყვანის მისამართი და სასურველი სერვისები.</p></div></li><li><span>3</span><div><h3>დაელოდეთ დადასტურებას</h3><p>ოპერატორი გადაამოწმებს მგზავრობის დეტალებს.</p></div></li></ol><div className="public-office-note"><span>ოფისი</span><a href={`tel:+995${PUBLIC_BOOKING_OFFICE_PHONE}`}><Phone size={21} />{formatPhone(PUBLIC_BOOKING_OFFICE_PHONE)}</a></div><div className="public-payment-note"><Banknote size={29} /><div><h3>გადახდა ადგილზე</h3><p>მგზავრობის საფასურს ადგილზე გადაიხდით.</p></div></div><div className="public-app-card"><h3>მობილური აპლიკაცია</h3><p>დაჯავშნეთ სწრაფად და მიიღეთ Push შეტყობინებები iPhone-სა და Android-ზე.</p><AppStoreBadges className="public-sidebar-badges" /></div></section></aside>
    </main><footer className="public-footer public-footer-with-driver"><span>© 2026 GreenTaxi. ყველა უფლება დაცულია.</span><nav className="public-footer-driver-links" aria-label="დამატებითი გვერდები"><a href="/driver" className="public-driver-link"><CarFront size={21} />მძღოლებისთვის</a><a href="/booking">ჩემი ჯავშნები</a><a href="/support">მხარდაჭერა</a><a href="/privacy">კონფიდენციალურობა</a><a href="/terms">წესები</a><a href="/admin">თანამშრომლებისთვის <ArrowUpRight size={15} /></a></nav></footer>
  </div>;
}
