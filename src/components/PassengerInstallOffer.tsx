import { useEffect, useRef, useState } from 'react';
import { BellRing, CalendarDays, Smartphone, Ticket, X, Zap } from 'lucide-react';
import { APP_STORE_URL, AppleIcon, GOOGLE_PLAY_URL, GooglePlayIcon } from './AppStoreBadges';
import './passenger-install.css';

type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
declare global {
  interface Window {
    greenTaxiPassengerInstall?: { prompt: InstallEvent | null; installed: boolean };
  }
}

const dismissalKey = 'greentaxi-passenger-install-dismissed';
const barDismissalKey = 'greentaxi-passenger-bar-dismissed';
function mobilePlatform() {
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/i.test(navigator.userAgent) ? 'android' : null;
}
function installed() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.greenTaxiPassengerInstall?.installed === true;
}
function dismissed() {
  try { return sessionStorage.getItem(dismissalKey) === '1'; }
  catch { return false; }
}
function barDismissedInit() {
  try { return sessionStorage.getItem(barDismissalKey) === '1'; }
  catch { return false; }
}

export default function PassengerInstallOffer() {
  const [device] = useState(mobilePlatform);
  const [isInstalled, setInstalled] = useState(installed);
  const [open, setOpen] = useState(() => !dismissed());
  const [barDismissed, setBarDismissed] = useState(barDismissedInit);
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 160);
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const visible = !!device && !isInstalled && open && location.pathname === '/';

  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone)');
    const updateMode = () => setInstalled(installed());
    const onScroll = () => setScrolled(window.scrollY > 160);
    window.addEventListener('appinstalled', updateMode);
    window.addEventListener('scroll', onScroll, { passive: true });
    mode.addEventListener?.('change', updateMode);
    updateMode();
    onScroll();
    return () => {
      window.removeEventListener('appinstalled', updateMode);
      window.removeEventListener('scroll', onScroll);
      mode.removeEventListener?.('change', updateMode);
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      if (restoreFocus.current) launcher.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
      return;
    }
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    element.focus({ preventScroll: true });
    return () => { if (element.open && typeof element.close === 'function') element.close(); };
  }, [visible]);

  if (!device || location.pathname !== '/') return null;
  if (isInstalled) return <a className="passenger-install-link" href="/booking"><CalendarDays size={18} />ჩემი ჯავშნები</a>;

  function dismiss() {
    try { sessionStorage.setItem(dismissalKey, '1'); } catch { /* The current tab still remembers its state. */ }
    restoreFocus.current = true;
    setOpen(false);
  }
  function dismissBar() {
    try { sessionStorage.setItem(barDismissalKey, '1'); } catch { /* The current tab still remembers its state. */ }
    setBarDismissed(true);
  }

  const ios = device === 'ios';
  const storeUrl = ios ? APP_STORE_URL : GOOGLE_PLAY_URL;
  const storeLabel = ios ? 'გადმოწერა App Store-დან' : 'გადმოწერა Google Play-დან';

  if (!open) {
    return (
      <>
        <button className="passenger-install-link" type="button" ref={launcher} onClick={() => setOpen(true)}>
          <Smartphone size={18} />აპის გადმოწერა
        </button>
        {!barDismissed && (
          <aside
            className={`passenger-install-bar${scrolled ? ' is-visible' : ''}`}
            aria-label="გადმოწერეთ Green Taxi აპლიკაცია"
            aria-hidden={!scrolled}
          >
            <img className="passenger-install-bar-icon" src="/driver-icons/icon-192.png" alt="" width={38} height={38} />
            <div className="passenger-install-bar-copy">
              <strong>Green Taxi აპი</strong>
              <span>უფასო · სწრაფი ჯავშანი</span>
            </div>
            <a
              className={`passenger-install-bar-cta ${ios ? 'is-apple' : 'is-google'}`}
              href={storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={scrolled ? 0 : -1}
            >
              {ios ? <AppleIcon /> : <GooglePlayIcon />}
              <span>გადმოწერა</span>
            </a>
            <button
              className="passenger-install-bar-close"
              type="button"
              aria-label="ზოლის დახურვა"
              tabIndex={scrolled ? 0 : -1}
              onClick={dismissBar}
            >
              <X size={16} />
            </button>
          </aside>
        )}
      </>
    );
  }

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className="passenger-install-dialog"
      aria-labelledby="passenger-install-heading"
      aria-describedby="passenger-install-description"
      onCancel={event => { event.preventDefault(); dismiss(); }}
    >
      <div className="passenger-install-handle" aria-hidden="true" />
      <div className="passenger-install-top">
        <div className="passenger-install-app-head">
          <img
            className="passenger-install-app-icon"
            src="/driver-icons/icon-192.png"
            alt=""
            width={56}
            height={56}
          />
          <div className="passenger-install-app-meta">
            <span className="passenger-install-pill">ახალი აპლიკაცია</span>
            <strong>Green Taxi</strong>
            <small>{ios ? 'უფასო · App Store' : 'უფასო · Google Play'}</small>
          </div>
        </div>
        <button className="passenger-install-close" type="button" aria-label="დახურვა" onClick={dismiss}><X size={20} /></button>
      </div>
      <h2 id="passenger-install-heading">გადმოწერეთ Green Taxi აპლიკაცია</h2>
      <p id="passenger-install-description" className="passenger-install-lead">
        იმგზავრეთ გორი ↔ თბილისი უფრო სწრაფად და კომფორტულად — ტელეფონიდან ერთი შეხებით.
      </p>
      <ul className="passenger-install-perks">
        <li>
          <span className="passenger-install-perk-icon is-amber" aria-hidden="true"><BellRing size={16} /></span>
          <span><strong>მყისიერი Push შეტყობინება</strong> — წამებში გაიგეთ, როცა ოპერატორი ჯავშანს დაადასტურებს ან უარყოფს</span>
        </li>
        <li>
          <span className="passenger-install-perk-icon is-blue" aria-hidden="true"><Zap size={16} /></span>
          <span><strong>სწრაფი დაჯავშნა</strong> — ტელეფონი და მისამართი ავტომატურად იმახსოვრება</span>
        </li>
        <li>
          <span className="passenger-install-perk-icon is-emerald" aria-hidden="true"><Ticket size={16} /></span>
          <span><strong>ბილეთი სულ ხელთ გაქვთ</strong> — აქტიური რეისი და გაუქმება ერთ ეკრანზე</span>
        </li>
      </ul>
      <div className="passenger-install-actions">
        <a
          className={`passenger-install-primary ${ios ? 'is-apple' : 'is-google'}`}
          href={storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={dismiss}
        >
          {ios ? <AppleIcon /> : <GooglePlayIcon />}
          <span>{storeLabel}</span>
        </a>
        <button className="passenger-install-later" type="button" onClick={dismiss}>
          დაჯავშნის გაგრძელება საიტზე
        </button>
      </div>
    </dialog>
  );
}
