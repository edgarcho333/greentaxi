import { useState } from 'react';
import {
  ArrowUpRight,
  BellRing,
  CarFront,
  Menu,
  Phone,
  Smartphone,
  X,
} from 'lucide-react';
import { LEGAL_ENTITY } from '../content/legalContent';
import AppStoreBadges from './AppStoreBadges';
import PassengerInstallOffer from './PassengerInstallOffer';
import './landing.css';

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-inner">
          <a className="landing-brand" href="/" aria-label="GreenTaxi — მთავარი გვერდი">
            <img className="landing-brand-mark" src="/brand-mark.png" alt="" width={36} height={36} fetchPriority="high" decoding="sync" />
            <span>Green<strong>Taxi</strong></span>
          </a>

          <nav
            className={`landing-nav${menuOpen ? ' is-open' : ''}`}
            id="landing-navigation"
            aria-label="მთავარი ნავიგაცია"
          >
            <a href="/booking" onClick={() => setMenuOpen(false)}>ჩემი ჯავშნები</a>
            <a href="/driver" className="landing-nav-driver" onClick={() => setMenuOpen(false)}>
              <CarFront size={16} aria-hidden="true" />
              მძღოლებისთვის
            </a>
            <a href="/admin" className="landing-nav-staff" onClick={() => setMenuOpen(false)}>
              თანამშრომლებისთვის <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </nav>

          <button
            className="landing-menu-toggle"
            type="button"
            aria-label={menuOpen ? 'მენიუს დახურვა' : 'მენიუს გახსნა'}
            aria-expanded={menuOpen}
            aria-controls="landing-navigation"
            onClick={() => setMenuOpen(value => !value)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero-band" id="download" aria-labelledby="landing-title">
          <div className="landing-container landing-hero">
            <div className="landing-hero-copy">
              <span className="landing-eyebrow">
                <span className="landing-eyebrow-dot" aria-hidden="true" />
                უფასო აპლიკაცია · გორი ↔ თბილისი
              </span>

              <h1 id="landing-title">
                გორი <span className="landing-title-arrow" aria-hidden="true">→</span> თბილისი
                <span className="landing-title-line">დაჯავშნეთ აპლიკაციაში</span>
              </h1>

              <p className="landing-hero-lead">
                აყვანა თქვენი მისამართიდან დიდუბემდე. მგზავრობა, მთლიანი მანქანა და
                გზავნილი — მხოლოდ <strong>Green Taxi</strong>-ს აპლიკაციაში.
              </p>

              <div className="landing-download-panel">
                <div className="landing-download-primary">
                  <span className="landing-download-label">
                    <Smartphone size={15} aria-hidden="true" />
                    ჯავშანი ხელმისაწვდომია მხოლოდ აპლიკაციაში
                  </span>
                  <AppStoreBadges className="landing-store-badges" smartMobile />
                </div>

                <div className="landing-qr-card" aria-label="QR კოდი აპლიკაციის გადმოსაწერად">
                  <div className="landing-qr-frame">
                    <img
                      src="/landing/app-qr.svg"
                      alt="Green Taxi აპლიკაციის QR კოდი"
                      width={76}
                      height={76}
                    />
                  </div>
                  <div>
                    <strong>დაასკანერეთ კამერით</strong>
                    <small>iPhone და Android ავტომატურად გაიხსნება</small>
                  </div>
                </div>
              </div>

              <div className="landing-hero-contact">
                <a href={LEGAL_ENTITY.mobileHref}>
                  <Phone size={15} aria-hidden="true" />
                  <span>{LEGAL_ENTITY.mobileDisplay}</span>
                </a>
                <span className="landing-contact-sep" aria-hidden="true">·</span>
                <a href={LEGAL_ENTITY.landlineHref}>{LEGAL_ENTITY.landlineDisplay}</a>
              </div>

              <PassengerInstallOffer />
            </div>

            <div className="landing-hero-visual" aria-hidden="true">
              <div className="landing-visual-stage">
                <div className="landing-phone-back">
                  <img
                    className="landing-phone-screen"
                    src="/landing/app-ticket.webp"
                    alt=""
                    width={640}
                    height={1387}
                    loading="lazy"
                    decoding="async"
                  />
                </div>

                <div className="landing-phone-frame">
                  <img
                    className="landing-phone-screen"
                    src="/landing/app-home.webp"
                    alt="Green Taxi მობილური აპლიკაციის მთავარი ეკრანი"
                    width={640}
                    height={1387}
                    fetchPriority="high"
                    decoding="async"
                  />
                </div>

                <div className="landing-float-pill">
                  <span className="landing-float-icon"><BellRing size={16} /></span>
                  <div>
                    <strong>ჯავშანი დადასტურდა</strong>
                    <small>გორი → თბილისი · 17:00 რეისი</small>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-brand">
            <img src="/brand-mark.png" alt="" width={22} height={22} />
            <span>© 2026 GreenTaxi</span>
          </div>

          <nav className="landing-footer-links" aria-label="დამატებითი გვერდები">
            <a href="/driver">მძღოლებისთვის</a>
            <a href="/booking">ჩემი ჯავშნები</a>
            <a href="/support">მხარდაჭერა</a>
            <a href="/privacy">კონფიდენციალურობა</a>
            <a href="/terms">წესები</a>
            <a href="/admin">თანამშრომლებისთვის <ArrowUpRight size={14} aria-hidden="true" /></a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
