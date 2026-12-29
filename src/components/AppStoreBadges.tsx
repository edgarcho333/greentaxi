import { ArrowUpRight } from 'lucide-react';

export const APP_STORE_URL = 'https://apps.apple.com/app/id6850177913';
export const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=ge.greentaxi.passenger';

export function detectMobileOS(): 'ios' | 'android' | null {
  if (typeof navigator === 'undefined') return null;
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(navigator.userAgent)) return 'android';
  return null;
}

export function AppleIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.67-.81 1.12-1.94 1-3.08-.96.04-2.13.64-2.82 1.45-.61.71-1.15 1.86-1.01 2.97 1.08.08 2.16-.54 2.83-1.34Z" />
    </svg>
  );
}

export function GooglePlayIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M3.609 1.814L13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92Z" />
      <path fill="#34A853" d="M14.5 11.293 17.347 8.446 5.263 1.564a1.05 1.05 0 0 0-.968-.022L14.5 11.293Z" />
      <path fill="#FBBC05" d="M20.992 10.525l-2.94-1.675L14.897 12l3.155 3.15 2.94-1.675a1.69 1.69 0 0 0 0-2.95Z" />
      <path fill="#EA4335" d="M14.5 12.707 4.295 22.458a1.05 1.05 0 0 0 .968-.022l12.084-6.882L14.5 12.707Z" />
    </svg>
  );
}

export default function AppStoreBadges({
  className = '',
  variant = 'light',
  smartMobile = false,
}: {
  className?: string;
  variant?: 'light' | 'dark';
  smartMobile?: boolean;
}) {
  const os = smartMobile ? detectMobileOS() : null;

  if (os === 'ios') {
    return (
      <div className={`gt-mobile-cta-stack${className ? ` ${className}` : ''}`}>
        <a
          className="gt-btn-store gt-btn-apple gt-btn-hero-full"
          href={APP_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="გადმოწერა App Store-დან (iPhone)"
        >
          <span className="gt-btn-store-left">
            <AppleIcon />
            <span>
              <small>უფასო აპლიკაცია iPhone-ზე</small>
              <strong>გადმოწერა App Store-დან</strong>
            </span>
          </span>
          <span className="gt-btn-arrow" aria-hidden="true"><ArrowUpRight size={18} /></span>
        </a>
        <a
          className={`gt-alt-store-link${variant === 'dark' ? ' is-dark' : ''}`}
          href={GOOGLE_PLAY_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Android გაქვთ? გადმოწერეთ Google Play-დან →
        </a>
      </div>
    );
  }

  if (os === 'android') {
    return (
      <div className={`gt-mobile-cta-stack${className ? ` ${className}` : ''}`}>
        <a
          className={`gt-btn-store ${variant === 'dark' ? 'gt-btn-lime' : 'gt-btn-google'} gt-btn-hero-full`}
          href={GOOGLE_PLAY_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="გადმოწერა Google Play-დან (Android)"
        >
          <span className="gt-btn-store-left">
            <GooglePlayIcon />
            <span>
              <small>უფასო აპლიკაცია Android-ზე</small>
              <strong>გადმოწერა Google Play-დან</strong>
            </span>
          </span>
          <span className="gt-btn-arrow" aria-hidden="true"><ArrowUpRight size={18} /></span>
        </a>
        <a
          className={`gt-alt-store-link${variant === 'dark' ? ' is-dark' : ''}`}
          href={APP_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          iPhone გაქვთ? გადმოწერეთ App Store-დან →
        </a>
      </div>
    );
  }

  return (
    <div className={`public-app-badges${className ? ` ${className}` : ''}`} role="group" aria-label="გადმოწერეთ Green Taxi აპლიკაცია">
      <a
        className="public-store-badge gt-btn-store gt-btn-apple"
        href={APP_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="გადმოწერა App Store-დან (iPhone)"
      >
        <span className="gt-btn-store-left">
          <AppleIcon />
          <span>
            <small>გადმოწერა</small>
            <strong>App Store</strong>
          </span>
        </span>
        <span className="gt-btn-arrow" aria-hidden="true"><ArrowUpRight size={16} /></span>
      </a>
      <a
        className={`public-store-badge gt-btn-store ${variant === 'dark' ? 'gt-btn-lime' : 'gt-btn-google'}`}
        href={GOOGLE_PLAY_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="გადმოწერა Google Play-დან (Android)"
      >
        <span className="gt-btn-store-left">
          <GooglePlayIcon />
          <span>
            <small>გადმოწერა</small>
            <strong>Google Play</strong>
          </span>
        </span>
        <span className="gt-btn-arrow" aria-hidden="true"><ArrowUpRight size={16} /></span>
      </a>
    </div>
  );
}
