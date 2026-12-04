import { useEffect, useRef, useState } from 'react';
import { Bell, CalendarDays, HousePlus, Share, X } from 'lucide-react';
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
  const [instructions, setInstructions] = useState(false);
  const [canPrompt, setCanPrompt] = useState(() => !!window.greenTaxiPassengerInstall?.prompt);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const visible = !!device && !isInstalled && open && location.pathname === '/';

  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone)');
    const updateMode = () => setInstalled(installed());
    const updatePrompt = () => setCanPrompt(!!window.greenTaxiPassengerInstall?.prompt);
    window.addEventListener('beforeinstallprompt', updatePrompt);
    window.addEventListener('appinstalled', updateMode);
    mode.addEventListener?.('change', updateMode);
    updateMode(); updatePrompt();
    return () => {
      window.removeEventListener('beforeinstallprompt', updatePrompt);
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
    setInstructions(false);
  }

  async function requestInstallation() {
    const state = window.greenTaxiPassengerInstall;
    if (!state?.prompt) { setInstructions(true); return; }
    const event = state.prompt;
    state.prompt = null;
    setBusy(true); setCanPrompt(false);
    try {
      await event.prompt();
      const { outcome } = await event.userChoice;
      if (outcome === 'accepted') dismiss();
      else setInstructions(true);
    } catch { setInstructions(true); }
    finally { setBusy(false); }
  }

  if (!open) return <button className="passenger-install-link" type="button" ref={launcher} onClick={() => setOpen(true)}><HousePlus size={18} />აპის დამატება</button>;
  const ios = device === 'ios';
  const samsung = /SamsungBrowser\//i.test(navigator.userAgent);
  return <dialog ref={dialog} className="passenger-install-dialog" aria-labelledby="passenger-install-heading"
    aria-describedby="passenger-install-description" onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="passenger-install-top"><span className="passenger-install-icon"><Bell size={25} aria-hidden="true" /></span>
      <button className="passenger-install-close" type="button" aria-label="დახურვა" onClick={dismiss}><X size={22} /></button></div>
    <h2 id="passenger-install-heading">დაამატეთ GreenTaxi მთავარ ეკრანზე</h2>
    <p id="passenger-install-description">გახსენით აპი და ჯავშნის გვერდზე ჩართეთ შეტყობინებები. შეგატყობინებთ, როცა ოპერატორი ჯავშანს დაადასტურებს ან უარყოფს.</p>
    {ios ? <ol className="passenger-install-steps">
      <li>Safari-ში გახსენით <Share size={16} aria-hidden="true" /> <strong>Share</strong> (გაზიარება).</li>
      <li>აირჩიეთ <strong>Add to Home Screen</strong>. თუ ჩანს <strong>Open as Web App</strong>, დატოვეთ ჩართული და დააჭირეთ <strong>Add</strong>.</li>
    </ol> : instructions && <div className="passenger-install-steps" role="status">
      {samsung ? <p>Samsung Internet-ის მენიუში ☰ აირჩიეთ <strong>Add page to</strong> და შემდეგ <strong>Home screen</strong>.</p>
        : <p>Chrome-ის მენიუში ⋮ აირჩიეთ <strong>Add to Home screen</strong> და შემდეგ <strong>Install</strong>.</p>}
      <p>თუ არჩევანი არ ჩანს, გახსენით გვერდი Chrome-ის ჩვეულებრივ ჩანართში.</p>
    </div>}
    {ios && <p className="passenger-install-version">შეტყობინებებისთვის საჭიროა iOS / iPadOS 16.4 ან უფრო ახალი ვერსია.</p>}
    <div className="passenger-install-actions">
      {!ios && (!instructions || canPrompt) && <button className="passenger-install-primary" type="button"
        onClick={() => void requestInstallation()} disabled={busy}><HousePlus size={19} />{canPrompt ? 'აპის დაყენება' : 'როგორ დავამატო?'}</button>}
      <button className={ios || (instructions && !canPrompt) ? 'passenger-install-primary' : 'passenger-install-later'}
        type="button" onClick={dismiss}>დაჯავშნის გაგრძელება</button>
    </div>
  </dialog>;
}
