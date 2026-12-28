import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Smartphone, X } from 'lucide-react';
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

export default function PassengerInstallOffer() {
  const [device] = useState(mobilePlatform);
  const [isInstalled, setInstalled] = useState(installed);
  const [open, setOpen] = useState(() => !dismissed());
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const visible = !!device && !isInstalled && open && location.pathname === '/';

  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone)');
    const updateMode = () => setInstalled(installed());
    window.addEventListener('appinstalled', updateMode);
    mode.addEventListener?.('change', updateMode);
    updateMode();
    return () => {
      window.removeEventListener('appinstalled', updateMode);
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
    return () => { if (element.open && typeof element.close === 'function') element.close(); };
  }, [visible]);

  if (!device || location.pathname !== '/') return null;
  if (isInstalled) return <a className="passenger-install-link" href="/booking"><CalendarDays size={18} />ჩემი ჯავშნები</a>;

  function dismiss() {
    try { sessionStorage.setItem(dismissalKey, '1'); } catch { /* The current tab still remembers its state. */ }
    restoreFocus.current = true;
    setOpen(false);
  }

  const ios = device === 'ios';
  const storeUrl = ios ? APP_STORE_URL : GOOGLE_PLAY_URL;
  const storeLabel = ios ? 'გადმოწერა App Store-დან' : 'გადმოწერა Google Play-დან';

  if (!open) {
    return (
      <button className="passenger-install-link" type="button" ref={launcher} onClick={() => setOpen(true)}>
        <Smartphone size={18} />აპის გადმოწერა
      </button>
    );
  }

  return (
    <dialog
      ref={dialog}
      className="passenger-install-dialog"
      aria-labelledby="passenger-install-heading"
      aria-describedby="passenger-install-description"
      onCancel={event => { event.preventDefault(); dismiss(); }}
    >
      <div className="passenger-install-top">
        <span className="passenger-install-icon"><Smartphone size={25} aria-hidden="true" /></span>
        <button className="passenger-install-close" type="button" aria-label="დახურვა" onClick={dismiss}><X size={22} /></button>
      </div>
      <h2 id="passenger-install-heading">გადმოწერეთ Green Taxi აპლიკაცია</h2>
      <p id="passenger-install-description">
        დაჯავშნეთ წამებში და მიიღეთ მყისიერი Push შეტყობინებები, როცა ოპერატორი ჯავშანს დაადასტურებს ან უარყოფს.
      </p>
      <div className="passenger-install-actions">
        <a
          className="passenger-install-primary"
          href={storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={dismiss}
        >
          {ios ? <AppleIcon /> : <GooglePlayIcon />}
          {storeLabel}
        </a>
        <button className="passenger-install-later" type="button" onClick={dismiss}>
          დაჯავშნის გაგრძელება საიტზე
        </button>
      </div>
    </dialog>
  );
}
