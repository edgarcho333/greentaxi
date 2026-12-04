import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CarFront, Check, CheckCircle2, Edit3, LoaderCircle, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { ApiError, request, type Direction, type DriverDay, type DriverSchedule } from '../../api';
import { formatPhone, normalizePhone } from '../../../shared/phone';
import './driver-roster.css';

type Feedback = { kind: 'success' | 'error'; message: string };
type DriverEditor = { kind: 'create' } | { kind: 'edit'; driver: DriverDay; date: string };
type EditorAction = DriverEditor['kind'] | 'delete';
type AttendanceFilter = 'all' | 'working' | 'off';
type Props = {
  direction: Direction;
  date: string;
  refreshKey: number;
  toolbarActions: ReactNode;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onChange: () => void;
};

const dateLabel = (date: string) => date.split('-').reverse().join('/');
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'ცვლილება ვერ შეინახა. სცადეთ ხელახლა.';
const attendanceFilters = [
  { key: 'all', label: 'ყველა' },
  { key: 'working', label: 'მუშაობს' },
  { key: 'off', label: 'არ მუშაობს' },
] as const;
const normalizeName = (name: string) => name.trim().normalize('NFC').toLocaleLowerCase('ka');

export default function DriverRoster({ direction, date, refreshKey, disabled, toolbarActions, onBusyChange, onChange }: Props) {
  const [schedule, setSchedule] = useState<DriverSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<DriverEditor | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);
  const [managementFeedback, setManagementFeedback] = useState('');
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AttendanceFilter>('all');
  const [retry, setRetry] = useState(0);
  const selectionKey = `${direction}/${date}`;
  const selection = useRef(selectionKey);
  selection.current = selectionKey;
  const sequence = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const currentSequence = ++sequence.current;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && sequence.current === currentSequence && selection.current === selectionKey;
    setSchedule(null);
    setLoadError('');
    if (direction !== 'gori-tbilisi') {
      setLoading(false);
      return;
    }
    setLoading(true);
    request<DriverSchedule>(`/admin/drivers/schedule?direction=${direction}&date=${date}`, { signal: controller.signal })
      .then(result => { if (current()) setSchedule(result); })
      .catch(error => { if (current()) setLoadError(errorMessage(error)); })
      .finally(() => { if (current()) setLoading(false); });
    return () => controller.abort();
  }, [direction, date, refreshKey, retry, selectionKey]);

  const visibleSchedule = schedule?.direction === direction && schedule.date === date ? schedule : null;
  const drivers = visibleSchedule?.drivers ?? [];
  const working = drivers.filter(driver => !driver.declined).length;
  const counts = { all: drivers.length, working, off: drivers.length - working };
  const searchName = normalizeName(query);
  const matches = drivers.filter(driver => {
    const status = driver.declined ? 'off' : 'working';
    return (filter === 'all' || filter === status) && normalizeName(driver.name).includes(searchName);
  });
  const freshDriver = editor?.kind === 'edit' ? drivers.find(driver => driver.id === editor.driver.id) : undefined;

  async function changeAttendance(declined: boolean) {
    if (disabled || editor?.kind !== 'edit' || editor.date !== date || !freshDriver || !visibleSchedule) {
      throw new Error('დღის მონაცემები შეიცვალა. ხელახლა გახსენით მძღოლის ბარათი.');
    }
    const result = await request<DriverSchedule>(`/admin/drivers/${freshDriver.id}/day`, {
      method: 'PATCH', body: JSON.stringify({ direction, date: editor.date, declined }),
    });
    if (mounted.current) {
      if (selection.current === selectionKey) {
        // Prevent an earlier schedule read from replacing the updated day.
        sequence.current++;
        setSchedule(result);
        setLoading(false);
        setLoadError('');
      }
      onChange();
    }
  }

  function openEditor(next: DriverEditor) {
    if (editorBusy || disabled) return;
    setManagementFeedback('');
    setEditor(next);
  }
  function editorComplete(kind: EditorAction) {
    sequence.current++;
    setEditor(null);
    setManagementFeedback(kind === 'create' ? 'მძღოლი დამატებულია.' : kind === 'delete' ? 'მძღოლი სიიდან წაშლილია.' : 'მძღოლის მონაცემები შენახულია.');
    setRetry(value => value + 1);
    onChange();
  }

  return <section className="admin-driver-roster" aria-label="მძღოლების რიგი" data-date={visibleSchedule?.date ?? ''}>
    <div className="admin-driver-heading">
      <div className="admin-driver-heading-icon"><CarFront size={23} /></div>
      <div><h3>მძღოლების რიგი</h3><p>გორი → თბილისი · {dateLabel(date)}</p></div>
      {toolbarActions}
      {direction === 'gori-tbilisi' && <button type="button" className="admin-driver-refresh" aria-label="მძღოლების რიგის განახლება" onClick={() => setRetry(value => value + 1)} disabled={loading || editorBusy || disabled}><RefreshCw size={17} /></button>}
    </div>
    {direction !== 'gori-tbilisi' ? <div className="admin-driver-direction-note"><CarFront size={19} /><p>მძღოლების რიგი ამ ეტაპზე მოქმედებს მხოლოდ გორი → თბილისი მიმართულებაზე.</p></div> : <>
      {loadError && <div className="admin-driver-feedback error" role="alert"><AlertCircle size={17} /><span>{loadError}</span><button type="button" onClick={() => setRetry(value => value + 1)} disabled={loading}>ხელახლა ცდა</button></div>}
      {managementFeedback && <div className="admin-driver-feedback success" role="status"><CheckCircle2 size={18} /><span>{managementFeedback}</span></div>}
      {loading ? <div className="admin-driver-loading" role="status"><LoaderCircle className="admin-config-spinner" size={18} />მძღოლების რიგი იტვირთება…</div> : visibleSchedule && <>
        <div className="admin-driver-tools">
          <label className="admin-driver-search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="მძღოლის ძიება სახელით" placeholder="მძღოლის ძიება სახელით" value={query} onChange={event => setQuery(event.target.value)} /></label>
          <div className="admin-driver-filters" role="group" aria-label="მძღოლების სამუშაო სტატუსი">
            {attendanceFilters.map(({ key, label }) => <button type="button" key={key} data-filter={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label} <span>{counts[key]}</span></button>)}
          </div>
          <button type="button" className="admin-driver-add" data-driver-add disabled={editorBusy || disabled} onClick={() => openEditor({ kind: 'create' })}><Plus size={19} />მძღოლის დამატება</button>
        </div>
        {matches.length ? <ul className="admin-driver-grid" aria-label="მძღოლები არჩეულ დღეს">
          {matches.map(driver => <li className="admin-driver-card" key={driver.id} data-driver-id={driver.id} data-working={!driver.declined}>
            <button type="button" className="admin-driver-card-edit" data-driver-edit aria-label={`${driver.name} — რედაქტირება`} aria-describedby={`admin-driver-status-${driver.id}`} disabled={editorBusy || disabled} onClick={() => openEditor({ kind: 'edit', driver, date })}>
              <span className="admin-driver-card-name">{driver.name}</span><Edit3 size={18} aria-hidden="true" />
            </button>
            <span id={`admin-driver-status-${driver.id}`} hidden>{driver.declined ? 'არ მუშაობს' : 'მუშაობს'}</span>
          </li>)}
        </ul> : <div className="admin-driver-empty" role="status">{drivers.length ? <>მძღოლი ვერ მოიძებნა. <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>ყველას ჩვენება</button></> : 'მძღოლები ჯერ არ არის დამატებული.'}</div>}
      </>}
    </>}
    {editor && <DriverEditorDialog key={editor.kind === 'create' ? 'create' : editor.driver.id} editor={editor} freshDriver={freshDriver} attendanceEnabled={!disabled && editor.kind === 'edit' && editor.date === date && !!freshDriver} onAttendance={changeAttendance} onClose={() => setEditor(null)} onBusy={value => { setEditorBusy(value); onBusyChange(value); }} onConflict={() => setRetry(value => value + 1)} onComplete={editorComplete} />}
  </section>;
}

type DriverAttempt = { path: string; method: 'POST' | 'PATCH' | 'DELETE'; body: string; key: string; ambiguous: boolean };

function DriverEditorDialog({ editor, freshDriver, attendanceEnabled, onAttendance, onClose, onBusy, onConflict, onComplete }: {
  editor: DriverEditor;
  freshDriver?: DriverDay;
  attendanceEnabled: boolean;
  onAttendance: (declined: boolean) => Promise<void>;
  onClose: () => void;
  onBusy: (value: boolean) => void;
  onConflict: () => void;
  onComplete: (kind: EditorAction) => void;
}) {
  const id = useId();
  const original = editor.kind === 'create' ? null : editor.driver;
  const [base, setBase] = useState(original);
  const [name, setName] = useState(original?.name ?? '');
  const [phone, setPhone] = useState(formatPhone(original?.phone ?? ''));
  const [capacity, setCapacity] = useState(original?.capacity ?? 7);
  const [busy, setBusy] = useState(false);
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [attendanceFeedback, setAttendanceFeedback] = useState<Feedback | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const action: EditorAction = confirmDelete ? 'delete' : editor.kind;
  const [attempt, setAttempt] = useState<DriverAttempt | null>(null);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  const firstInput = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const active = useRef(false);
  const busyRef = useRef(false);
  const attemptRef = useRef<DriverAttempt | null>(null);
  const closeRef = useRef(close); closeRef.current = close;
  const locked = busy || attendanceBusy || attempt !== null;
  const title = action === 'create' ? 'მძღოლის დამატება' : action === 'edit' ? 'მძღოლის რედაქტირება' : 'მძღოლის წაშლა';
  const submitLabel = action === 'create' ? 'მძღოლის დამატება' : action === 'edit' ? 'შენახვა' : 'მძღოლის წაშლა';

  useEffect(() => {
    active.current = true;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== 'Tab' || !dialog.current) return;
      const controls = [...dialog.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]')].filter(element => element.getClientRects().length > 0);
      if (!controls.length) { event.preventDefault(); dialog.current.focus(); return; }
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.current.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.current.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      active.current = false;
      document.removeEventListener('keydown', keydown);
      document.body.style.overflow = overflow;
      window.requestAnimationFrame(() => {
        if (previous?.isConnected) previous.focus();
        else document.querySelector<HTMLButtonElement>('[data-driver-add]')?.focus();
      });
    };
  }, []);

  useEffect(() => {
    const initialFocus = action === 'delete' ? cancel.current : action === 'create' ? firstInput.current : dialog.current;
    initialFocus?.focus({ preventScroll: true });
  }, [action]);

  function close() {
    if (busyRef.current || attemptRef.current) return;
    if (confirmDelete) {
      setConfirmDelete(false);
      setError('');
    } else onClose();
  }

  async function setAttendance(declined: boolean) {
    if (busyRef.current || attemptRef.current || !attendanceEnabled || !freshDriver || declined === freshDriver.declined) return;
    busyRef.current = true;
    setAttendanceBusy(true);
    setAttendanceFeedback(null);
    onBusy(true);
    try {
      await onAttendance(declined);
      if (active.current) setAttendanceFeedback({ kind: 'success', message: 'ამ დღის ცვლილება შენახულია.' });
    } catch (cause) {
      if (active.current) {
        setAttendanceFeedback({ kind: 'error', message: errorMessage(cause) });
        // The server may have committed before a lost response. Re-read this day's status.
        onConflict();
      }
    } finally {
      busyRef.current = false;
      onBusy(false);
      if (active.current) setAttendanceBusy(false);
    }
  }
  function reloadCurrent() {
    if (locked || !freshDriver) return;
    setBase(freshDriver); setName(freshDriver.name); setPhone(formatPhone(freshDriver.phone ?? '')); setCapacity(freshDriver.capacity);
    setConflict(false); setError(''); firstInput.current?.focus();
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); event.stopPropagation(); if (busyRef.current) return;
    let next = attemptRef.current;
    if (!next) {
      if (conflict) return;
      const normalized = phone.trim() ? normalizePhone(phone) : null;
      if (action !== 'delete') {
        if (!name.trim() || name.trim().length > 100) { setError('მიუთითეთ მძღოლის სახელი.'); firstInput.current?.focus(); return; }
        if (phone.trim() && (!normalized || !/^5\d{8}$/.test(normalized))) { setError('შეიყვანეთ მობილურის სწორი ნომერი, მაგალითად: 599 12 34 56.'); return; }
      }
      const body = action === 'delete' ? { expectedRevision: base!.revision ?? 1 }
        : { name: name.trim(), capacity, phone: normalized, ...(base ? { expectedRevision: base.revision ?? 1 } : {}) };
      next = { path: action === 'create' ? '/admin/drivers' : `/admin/drivers/${base!.id}`, method: action === 'create' ? 'POST' : action === 'edit' ? 'PATCH' : 'DELETE', body: JSON.stringify(body), key: crypto.randomUUID(), ambiguous: false };
      attemptRef.current = next; setAttempt(next);
    }
    busyRef.current = true; setBusy(true); setError(''); onBusy(true);
    try {
      const result = await request<{ driver?: { id: number } }>(next.path, { method: next.method, body: next.body, headers: { 'Idempotency-Key': next.key } });
      if (action !== 'delete' && !result.driver) throw new Error('ცვლილების პასუხი ვერ შემოწმდა. გაიმეორეთ გაგზავნა.');
      if (!active.current) return;
      attemptRef.current = null; setAttempt(null);
      onComplete(action);
    } catch (cause) {
      if (!active.current) return;
      const rejected = cause instanceof ApiError && cause.status >= 400 && cause.status < 500;
      const needsLogin = cause instanceof ApiError && (cause.status === 401 || cause.status === 403);
      if (rejected && !(next.ambiguous && needsLogin)) {
        attemptRef.current = null; setAttempt(null); setError(errorMessage(cause));
        if (cause.code === 'DRIVER_CHANGED' || cause.code === 'NOT_FOUND') { setConflict(true); onConflict(); }
      } else {
        const pending = { ...next, ambiguous: true };
        attemptRef.current = pending; setAttempt(pending);
        setError(needsLogin ? 'სხვა ჩანართში იმავე ანგარიშით შედით ხელახლა და აქ გაიმეორეთ გაგზავნა.' : errorMessage(cause));
      }
    } finally {
      busyRef.current = false; onBusy(false); if (active.current) setBusy(false);
    }
  }

  return createPortal(<div className="admin-modal-overlay admin-driver-editor-overlay" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}><section ref={dialog} className="admin-dialog admin-driver-editor-dialog" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} aria-busy={busy || attendanceBusy} tabIndex={-1} data-driver-editor={action}>
    <header><div><h2 id={`${id}-title`}>{title}</h2><p id={`${id}-description`}>{action === 'delete' ? 'მძღოლი რიგიდან გაქრება და მის ანგარიშში შესვლა შეწყდება. არსებული ჯავშნები და ისტორია დარჩება.' : action === 'create' ? 'ახალი მძღოლი რიგის ბოლოში დაემატება.' : base?.name}</p></div><button type="button" className="admin-icon-button" aria-label="დახურვა" disabled={locked} onClick={close}><X size={25} /></button></header>
    <form className="admin-driver-editor-form" onSubmit={submit} noValidate={attempt !== null}>
      {action === 'delete' ? <div className="admin-driver-delete-summary"><Trash2 size={32} /><strong>{base?.name}</strong>{base?.phone && <span>{formatPhone(base.phone)}</span>}<p>ნამდვილად გსურთ ამ მძღოლის წაშლა?</p></div> : <>
        {editor.kind === 'edit' && <fieldset className="admin-driver-editor-attendance" disabled={locked || conflict || !attendanceEnabled}>
          <legend>მუშაობა · {dateLabel(editor.date)}</legend>
          <div>{[true, false].map(working => <button type="button" key={String(working)} data-working={working} aria-pressed={attendanceEnabled && freshDriver?.declined === !working} onClick={() => void setAttendance(!working)}>
            {working ? <Check size={18} /> : <X size={18} />}{working ? 'მუშაობს' : 'არ მუშაობს'}
          </button>)}</div>
          {attendanceFeedback ? <p className={`admin-driver-editor-feedback ${attendanceFeedback.kind}`} role={attendanceFeedback.kind === 'error' ? 'alert' : 'status'}>{attendanceFeedback.message}</p> : <small>სტატუსი არჩევისთანავე ინახება.</small>}
        </fieldset>}
        <label>მძღოლის სახელი<input ref={firstInput} aria-label="მძღოლის სახელი" autoComplete="off" value={name} required maxLength={100} disabled={locked} onChange={event => { setName(event.target.value); setError(''); }} /></label>
        <label>ტელეფონის ნომერი<input aria-label="ტელეფონის ნომერი" aria-describedby={`${id}-phone-help`} type="tel" inputMode="tel" autoComplete="off" placeholder="599 12 34 56" maxLength={32} value={phone} disabled={locked} onChange={event => { setPhone(event.target.value); setError(''); }} onBlur={() => setPhone(value => formatPhone(value))} /><small id={`${id}-phone-help`}>არასავალდებულო. ამ ნომრით მძღოლი საკუთარ გვერდზე შევა. ცარიელი ველი ტელეფონით შესვლას გამორთავს.</small></label>
        <fieldset className="admin-driver-editor-capacity" role="group" aria-label="მანქანის ტევადობა"><legend>მანქანის ტევადობა</legend><div>{Array.from({ length: 8 }, (_, index) => index + 1).map(seats => <button type="button" key={seats} aria-label={`${seats} ადგილი`} aria-pressed={capacity === seats} disabled={locked} onClick={() => { setCapacity(seats); setError(''); }}>{seats}</button>)}</div><p>{capacity} სამგზავრო ადგილი</p></fieldset>
      </>}
      {error && <div className="admin-driver-editor-feedback error" role="alert" data-driver-editor-error>{error}</div>}
      {conflict && !attempt && <div className="admin-driver-editor-conflict" role="status"><p>მონაცემები შეიცვალა. განახლება მიმდინარე მონაცემებს ჩატვირთავს. შეამოწმეთ და ხელახლა შეინახეთ.</p><button type="button" disabled={busy || !freshDriver || (freshDriver.revision ?? 1) === (base?.revision ?? 1)} onClick={reloadCurrent}><RefreshCw size={22} />მონაცემების განახლება</button></div>}
      {attempt && !busy && <p className="admin-driver-editor-feedback pending" role="status" data-driver-editor-pending>პასუხი ვერ მივიღეთ. განმეორებითი გაგზავნა იმავე ცვლილებას შეამოწმებს.</p>}
      <footer className="admin-dialog-footer">
        {action === 'edit' && <button type="button" className="admin-driver-delete" data-driver-delete aria-label="მძღოლის წაშლა" disabled={locked || conflict} onClick={() => { setError(''); setConfirmDelete(true); }}><Trash2 size={20} />წაშლა</button>}
        <button ref={cancel} type="button" className="admin-secondary" disabled={locked} onClick={close}>გაუქმება</button><button type="submit" className={action === 'delete' ? 'admin-danger-button' : 'admin-primary'} disabled={busy || attendanceBusy || (conflict && !attempt)}>{busy ? <LoaderCircle size={23} className="admin-config-spinner" /> : action === 'delete' ? <Trash2 size={23} /> : <Save size={23} />}{attempt && !busy ? 'განმეორებით გაგზავნა' : submitLabel}</button></footer>
    </form>
  </section></div>, document.body);
}
