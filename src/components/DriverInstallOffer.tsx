import { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, HousePlus, Menu, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { androidChromeIntent } from '../../shared/driver-install';
import { AppleIcon } from './AppStoreBadges';
import './driver-install.css';

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
type Platform = 'ios' | 'android' | null;
const dismissalKey = 'greentaxi_driver_install_dismissed_at';
const dismissalDuration = 7 * 24 * 60 * 60 * 1_000;

function platform(): Platform {
  if (/GreenTaxiDriver\//i.test(navigator.userAgent)) return null;
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  return /Android/i.test(navigator.userAgent) ? 'android' : null;
}

function standalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function wasDismissed() {
  try {
    const timestamp = Number(localStorage.getItem(dismissalKey));
    return timestamp > 0 && timestamp <= Date.now() && Date.now() - timestamp < dismissalDuration;
  } catch { return false; }
}

/** Lives above the login/home switch so a pending browser prompt survives login. */
export function useDriverInstall() {
  const [device] = useState(platform);
  const [installed, setInstalled] = useState(standalone);
  const [dismissed, setDismissed] = useState(wasDismissed);
  const [instructions, setInstructions] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    if (/GreenTaxiDriver\//i.test(navigator.userAgent)) return () => { mounted.current = false; };
    const originalTitle = document.title;
    document.title = 'GreenTaxi — მძღოლი';
    const elements: HTMLElement[] = [];
    const append = (tag: 'link' | 'meta', attributes: Record<string, string>) => {
      const element = document.createElement(tag);
      for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
      element.setAttribute('data-driver-install-meta', '');
      document.head.append(element); elements.push(element);
    };
    append('link', { rel: 'manifest', href: '/driver.webmanifest' });
    append('link', { rel: 'apple-touch-icon', href: '/driver-icons/apple-touch-icon.png', sizes: '180x180' });
    append('meta', { name: 'mobile-web-app-capable', content: 'yes' });
    append('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
    append('meta', { name: 'apple-mobile-web-app-title', content: 'GreenTaxi' });
    append('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'default' });

    const displayMode = window.matchMedia('(display-mode: standalone)');
    const displayChanged = () => setInstalled(standalone());
    const offered = (event: Event) => {
      if (!device || standalone()) return;
      event.preventDefault(); setPrompt(event as InstallPrompt);
    };
    const accepted = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener('beforeinstallprompt', offered);
    window.addEventListener('appinstalled', accepted);
    displayMode.addEventListener?.('change', displayChanged);
    // Navigation stays online; this worker never stores orders, sessions, or API responses.
    if ('serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/driver-sw.js', { scope: '/driver', updateViaCache: 'none' }).catch(() => {});
    }
    return () => {
      mounted.current = false;
      elements.forEach(element => element.remove()); document.title = originalTitle;
      window.removeEventListener('beforeinstallprompt', offered);
      window.removeEventListener('appinstalled', accepted);
      displayMode.removeEventListener?.('change', displayChanged);
    };
  }, [device]);

  function dismiss() {
    try { localStorage.setItem(dismissalKey, String(Date.now())); } catch { /* Private browsing can deny storage. */ }
    setDismissed(true); setInstructions(false);
  }
  function reopen() { setDismissed(false); setInstructions(true); }
  async function install() {
    if (busy) return;
    if (!prompt) { setInstructions(true); return; }
    const current = prompt; setPrompt(null); setBusy(true);
    try {
      await current.prompt();
      const choice = await current.userChoice;
      if (!mounted.current) return;
      if (choice.outcome === 'accepted') setInstalled(true);
      else setInstructions(true);
    } catch { if (mounted.current) setInstructions(true); }
    finally { if (mounted.current) setBusy(false); }
  }
  return { device, installed, dismissed, instructions, busy, canPrompt: !!prompt, dismiss, reopen, install, closeInstructions: () => setInstructions(false) };
}

export type DriverInstallState = ReturnType<typeof useDriverInstall>;

export default function DriverInstallOffer({ install }: { install: DriverInstallState }) {
  const [androidBrowser, setAndroidBrowser] = useState<'chrome' | 'samsung'>(() => /SamsungBrowser\//i.test(navigator.userAgent) ? 'samsung' : 'chrome');
  if (!install.device || install.installed) return null;
  if (install.dismissed) return <div className="driver-install-reopen"><button type="button" onClick={install.reopen}><HousePlus size={19} />მთავარ ეკრანზე დამატება</button></div>;
  const ios = install.device === 'ios';
  const chromeIntent = ios ? null : androidChromeIntent(window.location.origin);
  return <section className="driver-install-offer" aria-label="მთავარ ეკრანზე დამატება" data-driver-install-offer>
    <div className="driver-install-heading"><Smartphone size={24} /><h2>GreenTaxi მთავარ ეკრანზე</h2><button type="button" className="driver-install-dismiss" aria-label="დამატების შეთავაზების დახურვა" onClick={install.dismiss}><X size={23} /></button></div>
    <p>მძღოლის გვერდი ერთი შეხებით გახსენით — როგორც აპი.</p>
    <button type="button" className="driver-install-action" aria-expanded={install.instructions} aria-controls="driver-install-instructions" disabled={install.busy} onClick={() => void install.install()}><HousePlus size={22} />{install.busy ? 'იხსნება…' : ios || !install.canPrompt ? 'როგორ დავამატო?' : 'დამატება'}</button>
    {install.instructions && <div id="driver-install-instructions" className="driver-install-instructions">
      {!ios && <><p className="driver-install-browser-note">გამოიყენეთ ჩვეულებრივი ჩანართი — არა ინკოგნიტო ან საიდუმლო რეჟიმი.</p><div className="driver-install-browser-picker" role="group" aria-label="Android ბრაუზერი"><button type="button" aria-pressed={androidBrowser === 'chrome'} onClick={() => setAndroidBrowser('chrome')}>Chrome</button><button type="button" aria-pressed={androidBrowser === 'samsung'} onClick={() => setAndroidBrowser('samsung')}>Samsung Internet</button></div></>}
      <ol>{ios ? <><li>გახსენით ეს გვერდი <strong>Safari</strong>-ში.</li><li>დააჭირეთ <Share size={20} aria-hidden="true" /> <strong>გაზიარებას</strong> (Share).</li><li>აირჩიეთ <strong>მთავარ ეკრანზე დამატება</strong> (Add to Home Screen), შემდეგ — <strong>დამატება</strong> (Add).</li></> : androidBrowser === 'samsung' ? <><li>გახსენით გვერდი <strong>Samsung Internet</strong>-ში.</li><li>დააჭირეთ ქვედა <Menu size={20} aria-hidden="true" /> <strong>მენიუს</strong>.</li><li>აირჩიეთ <strong>გვერდის დამატება</strong> (Add page to), შემდეგ — <strong>მთავარი ეკრანი</strong> (Home screen).</li><li>დააჭირეთ <strong>დამატებას</strong> (Add).</li></> : <><li>გახსენით გვერდი <strong>Chrome</strong>-ში.</li><li>დააჭირეთ <MoreVertical size={20} aria-hidden="true" /> <strong>მენიუს</strong>.</li><li>აირჩიეთ <strong>მთავარ ეკრანზე დამატება</strong> (Add to Home screen) ან <strong>აპის დაყენება</strong> (Install app).</li><li>დაადასტურეთ <strong>დაყენება</strong> (Install) ან <strong>მალსახმობის შექმნა</strong> (Create shortcut / Add).</li></>}</ol>
      {!ios && <div className="driver-install-open-browser"><p className="driver-install-browser-note">თუ გვერდი სხვა აპში გაიხსნა ან ეს პუნქტები არ ჩანს, გახსენით Chrome-ში.</p>{chromeIntent && <a className="driver-install-browser-link" href={chromeIntent}><ExternalLink size={20} />გახსნა Chrome-ში</a>}</div>}
      <p className="driver-install-note">შესასვლელად ისევ თქვენი ტელეფონის ნომერი გამოიყენეთ. ჯავშნების სანახავად ინტერნეტია საჭირო.</p>
      <button type="button" className="driver-install-understood" onClick={install.closeInstructions}>გასაგებია</button>
    </div>}
  </section>;
}

export function DriverAndroidDownload({ device }: { device: Platform }) {
  const [iosHelpOpen, setIosHelpOpen] = useState(false);
  if (/GreenTaxiDriver\//i.test(navigator.userAgent)) return null;
  const showAndroid = device !== 'ios';
  const showIos = device !== 'android';

  return (
    <div className="driver-install-downloads">
      <div className={`driver-download-grid${showAndroid && showIos ? ' has-both' : ''}`}>
        {showIos && (
          <button
            type="button"
            className="driver-download-btn is-ios"
            aria-expanded={iosHelpOpen}
            onClick={() => setIosHelpOpen(v => !v)}
          >
            <AppleIcon />
            <span>iPhone-ზე დაყენება</span>
          </button>
        )}
        {showAndroid && (
          <a className="driver-download-btn is-android" href="/downloads/GreenTaxi-Driver-Android.apk" download>
            <Download size={19} aria-hidden="true" />
            <span>Android აპის ჩამოტვირთვა</span>
          </a>
        )}
      </div>
      {showIos && iosHelpOpen && (
        <div className="driver-ios-guide" role="region" aria-label="iPhone-ზე დაყენების ინსტრუქცია">
          <div className="driver-ios-guide-head">
            <strong>iPhone-ზე აპივით დამატება (Safari)</strong>
            <button type="button" aria-label="დახურვა" onClick={() => setIosHelpOpen(false)}><X size={18} /></button>
          </div>
          <ol>
            <li>გახსენით <strong>green-taxi.ge/driver</strong> <strong>Safari</strong>-ში.</li>
            <li>დააჭირეთ <Share size={17} aria-hidden="true" /> <strong>გაზიარებას</strong> (Share).</li>
            <li>აირჩიეთ <strong>მთავარ ეკრანზე დამატება</strong> (Add to Home Screen) და დააჭირეთ <strong>Add</strong>.</li>
          </ol>
        </div>
      )}
    </div>
  );
}
