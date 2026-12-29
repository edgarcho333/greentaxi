import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BellRing,
  CalendarDays,
  Clock3,
  Download,
  Menu,
  Phone,
  ShieldCheck,
  Smartphone,
  Ticket,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { LEGAL_ENTITY } from '../content/legalContent';
import AppStoreBadges, { APP_STORE_URL, GOOGLE_PLAY_URL, detectMobileOS } from './AppStoreBadges';
import PassengerInstallOffer from './PassengerInstallOffer';
import './landing.css';

const METRICS = [
  { value: '20 წმ', label: 'ჯავშნის გაფორმება — მეორე ჯერზე 1 შეხებით', tone: 'is-lime' },
  { value: 'Push', label: 'მყისიერი შეტყობინება ოპერატორის დადასტურებაზე', tone: 'is-blue' },
  { value: '0 ₾', label: 'წინასწარი გადახდა — იხდით მხოლოდ ადგილზე', tone: 'is-amber' },
  { value: '1 სთ', label: 'უფასო გაუქმება დადასტურებულ რეისამდე', tone: 'is-ink' },
] as const;

const ADVANTAGES = [
  {
    tone: 'is-blue',
    icon: Zap,
    title: 'დარეკვისა და ლოდინის გარეშე',
    description: 'ხედავთ ყველა თავისუფალ რეისს რეალურ დროში. ტელეფონი და აყვანის მისამართი ავტომატურად იმახსოვრება.',
  },
  {
    tone: 'is-amber',
    icon: BellRing,
    title: 'მყისიერი Push დადასტურება',
    description: 'ოპერატორი წამებში გადაამოწმებს განაცხადს და დადასტურება პირდაპირ ტელეფონის ეკრანზე მოგივათ.',
  },
  {
    tone: 'is-ink',
    icon: Ticket,
    title: 'ელექტრონული ბილეთი ერთ ეკრანზე',
    description: 'რეისის დრო, მისამართი, მგზავრების რაოდენობა და უფასო გაუქმების ღილაკი სულ ხელთ გაქვთ.',
  },
] as const;

const SERVICES = [
  {
    id: 'bag',
    image: '/landing/service-bag.webp',
    title: 'ბარგი',
    description: 'მიუთითეთ ჩემოდანი ან დამატებითი ბარგი წინასწარ — მძღოლს წინასწარ ეცოდინება.',
  },
  {
    id: 'pet',
    image: '/landing/service-pet.webp',
    title: 'ცხოველი',
    description: 'იმგზავრეთ თქვენს ოთხფეხა მეგობართან ერთად კომფორტულად და შეთანხმებულად.',
  },
  {
    id: 'parcel',
    image: '/landing/service-parcel.webp',
    title: 'გზავნილი',
    description: 'გააგზავნეთ ამანათი ან დოკუმენტი გორიდან თბილისში სამგზავრო ადგილის გარეშე.',
  },
  {
    id: 'car',
    image: '/landing/service-car.webp',
    title: 'მთლიანი მანქანა',
    description: 'დაჯავშნეთ მთლიანი 7-ადგილიანი მინივენი ოჯახისთვის ან მეგობრებისთვის.',
  },
] as const;

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const mobileOS = detectMobileOS();
  const ctaHref = mobileOS === 'ios' ? APP_STORE_URL : mobileOS === 'android' ? GOOGLE_PLAY_URL : '#download';
  const externalCta = ctaHref.startsWith('http');

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-inner">
          <a className="landing-brand" href="/" aria-label="GreenTaxi — მთავარი გვერდი">
            <img className="landing-brand-mark" src="/brand-mark.png" alt="" width={36} height={36} />
            <span>Green<strong>Taxi</strong></span>
          </a>

          <nav
            className={`landing-nav${menuOpen ? ' is-open' : ''}`}
            id="landing-navigation"
            aria-label="მთავარი ნავიგაცია"
          >
            <a href="#why" onClick={() => setMenuOpen(false)}>უპირატესობები</a>
            <a href="#route" onClick={() => setMenuOpen(false)}>მარშრუტი</a>
            <a href="#services" onClick={() => setMenuOpen(false)}>სერვისები</a>
            <a href="#contact" onClick={() => setMenuOpen(false)}>კონტაქტი</a>
            <div className="landing-nav-mobile-secondary">
              <a href="/driver" onClick={() => setMenuOpen(false)}>მძღოლებისთვის</a>
              <a href="/admin" onClick={() => setMenuOpen(false)}>თანამშრომლებისთვის</a>
            </div>
          </nav>

          <div className="landing-header-actions">
            <a
              className="landing-header-cta"
              href={ctaHref}
              target={externalCta ? '_blank' : undefined}
              rel={externalCta ? 'noopener noreferrer' : undefined}
            >
              <span className="landing-header-cta-badge" aria-hidden="true">
                <Download size={14} />
              </span>
              <span>გადმოწერე აპი</span>
            </a>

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
        </div>
      </header>

      <main className="landing-main">
        {/* HERO — PURE WHITE EDITORIAL CANVAS */}
        <section className="landing-hero-band" id="download" aria-labelledby="landing-title">
          <div className="landing-container landing-hero">
            <div className="landing-hero-copy">
              <span className="landing-eyebrow">
                <span className="landing-eyebrow-dot" aria-hidden="true" />
                უფასო აპლიკაცია · iOS და Android
              </span>

              <h1 id="landing-title">
                გორი <span className="landing-title-arrow" aria-hidden="true">→</span> თბილისი
                <span className="landing-title-line">
                  დაჯავშნეთ <mark className="landing-title-mark">წამებში</mark>
                </span>
              </h1>

              <p className="landing-hero-lead">
                მგზავრობის, მთლიანი მანქანის ან გზავნილის შეკვეთა ხდება მხოლოდ{' '}
                <strong>Green Taxi</strong>-ს აპლიკაციაში — აყვანა თქვენი მისამართიდან
                დიდუბემდე, მყისიერი Push დადასტურებით.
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
                      width={80}
                      height={80}
                    />
                  </div>
                  <div>
                    <strong>დაასკანერეთ კამერით</strong>
                    <small>iPhone და Android ავტომატურად გაიხსნება</small>
                  </div>
                </div>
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
                  />
                </div>

                <div className="landing-phone-frame">
                  <img
                    className="landing-phone-screen"
                    src="/landing/app-home.webp"
                    alt="Green Taxi მობილური აპლიკაციის მთავარი ეკრანი"
                    width={640}
                    height={1387}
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

        {/* METRICS + WHY — WARM STONE SURFACE */}
        <section className="landing-band-stone" id="why" aria-labelledby="why-title">
          <div className="landing-container">
            <div className="landing-metrics" aria-label="ძირითადი უპირატესობები">
              {METRICS.map(item => (
                <div className="landing-metric-item" key={item.value}>
                  <span className={`landing-metric-accent ${item.tone}`} aria-hidden="true" />
                  <strong>{item.value}</strong>
                  <span>{item.label}</span>
                </div>
              ))}
            </div>

            <div className="landing-section-head">
              <span className="landing-section-eyebrow">რატომ მობილური აპლიკაცია</span>
              <h2 id="why-title">მგზავრობის დაჯავშნა ახლა ბევრად მარტივია</h2>
              <p>ყველაფერი, რაც ადრე სატელეფონო ზარს სჭირდებოდა, ახლა ერთ ეკრანზეა.</p>
            </div>

            <div className="landing-advantages-grid">
              {ADVANTAGES.map(item => {
                const Icon = item.icon;
                return (
                  <article className="landing-advantage-card" key={item.title}>
                    <span className={`landing-advantage-icon ${item.tone}`} aria-hidden="true">
                      <Icon size={22} />
                    </span>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* ROUTE & CONDITIONS — PURE WHITE BAND */}
        <section className="landing-band-white" id="route" aria-labelledby="route-title">
          <div className="landing-container">
            <div className="landing-route-card">
              <div className="landing-route-banner">
                <img
                  src="/landing/hero-cover.webp"
                  alt="გორის ციხიდან თბილისისკენ მიმავალი Green Taxi-ს მინივენი"
                  width={1160}
                  height={539}
                />
                <div className="landing-route-banner-overlay">
                  <span className="landing-route-chip">ყოველდღიური მიმართულება</span>
                  <h2 id="route-title">
                    გორი <ArrowRight size={24} aria-hidden="true" /> თბილისი
                  </h2>
                  <p>გორში აგიყვანთ მითითებული მისამართიდან. თბილისში — დიდუბის ავტოსადგური.</p>
                  <a
                    className="landing-route-action"
                    href={ctaHref}
                    target={externalCta ? '_blank' : undefined}
                    rel={externalCta ? 'noopener noreferrer' : undefined}
                  >
                    <span>დაჯავშნეთ აპლიკაციაში</span>
                    <span className="landing-route-action-arrow" aria-hidden="true">
                      <ArrowRight size={16} />
                    </span>
                  </a>
                </div>
              </div>

              <div className="landing-route-facts">
                <div className="landing-fact">
                  <span className="landing-fact-icon"><Users size={20} aria-hidden="true" /></span>
                  <div>
                    <h3>1–8 ადგილი ან მთლიანი მანქანა</h3>
                    <p>კომფორტული 7-ადგილიანი მინივენები როგორც ინდივიდუალური, ისე ოჯახური მგზავრობისთვის.</p>
                  </div>
                </div>

                <div className="landing-fact">
                  <span className="landing-fact-icon"><CalendarDays size={20} aria-hidden="true" /></span>
                  <div>
                    <h3>დღეს და ხვალ</h3>
                    <p>ყოველდღიური საათობრივი რეისები. ხვალის ჯავშანი წინასწარ იხსნება 13:00-ის ჩათვლით.</p>
                  </div>
                </div>

                <div className="landing-fact">
                  <span className="landing-fact-icon"><ShieldCheck size={20} aria-hidden="true" /></span>
                  <div>
                    <h3>უფასო გაუქმება</h3>
                    <p>დადასტურებამდე — ნებისმიერ დროს; დადასტურებულ ჯავშანზე — რეისამდე 1 საათით ადრე.</p>
                  </div>
                </div>

                <div className="landing-fact">
                  <span className="landing-fact-icon"><Banknote size={20} aria-hidden="true" /></span>
                  <div>
                    <h3>გადახდა ადგილზე</h3>
                    <p>წინასწარი ბარათით გადახდა საჭირო არ არის — მგზავრობის საფასურს ადგილზე იხდით.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3D SERVICES — WARM STONE BAND */}
        <section className="landing-band-stone" id="services" aria-labelledby="services-title">
          <div className="landing-container">
            <div className="landing-section-head">
              <span className="landing-section-eyebrow">სერვისები აპლიკაციაში</span>
              <h2 id="services-title">მეტი ვიდრე უბრალოდ მგზავრობა</h2>
              <p>დაამატეთ ბარგი, ცხოველი, გზავნილი ან მთლიანი მანქანა პირდაპირ შეკვეთის ეკრანზე.</p>
            </div>

            <div className="landing-services-grid">
              {SERVICES.map(service => (
                <article className="landing-service-card" key={service.id}>
                  <div className="landing-service-art">
                    <img src={service.image} alt={service.title} width={240} height={240} />
                  </div>
                  <h3>{service.title}</h3>
                  <p>{service.description}</p>
                  <span className="landing-service-tag">
                    <span className="landing-service-dot" aria-hidden="true" />
                    აპში 1 შეხებით
                  </span>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* FINAL CONVERSION CTA + QR + CONTACTS — SOLID OBSIDIAN */}
        <section className="landing-band-white landing-cta-band" id="contact" aria-labelledby="cta-title">
          <div className="landing-container">
            <div className="landing-cta-box">
              <div className="landing-cta-grid">
                <div className="landing-cta-copy">
                  <div className="landing-cta-app-pill">
                    <img src="/driver-icons/icon-192.png" alt="" width={30} height={30} />
                    <span>Green Taxi · უფასო აპლიკაცია</span>
                  </div>
                  <h2 id="cta-title">გადმოწერეთ აპლიკაცია და დაჯავშნეთ შემდეგი მგზავრობა</h2>
                  <p>
                    ჯავშნის გაფორმება ხდება მხოლოდ მობილურ აპლიკაციაში — ხელმისაწვდომია
                    App Store-სა და Google Play-ზე.
                  </p>
                  <AppStoreBadges className="landing-cta-badges" variant="dark" smartMobile />
                </div>

                <div className="landing-cta-qr">
                  <img
                    src="/landing/app-qr.svg"
                    alt="Green Taxi აპლიკაციის QR კოდი"
                    width={136}
                    height={136}
                  />
                  <strong>დაასკანერეთ ტელეფონით</strong>
                  <small>გაიხსნება App Store ან Google Play</small>
                </div>
              </div>

              <div className="landing-contact-strip">
                <a className="landing-contact-item" href={LEGAL_ENTITY.mobileHref}>
                  <span className="landing-contact-icon"><Phone size={18} aria-hidden="true" /></span>
                  <div>
                    <small>მობილური ოფისი</small>
                    <strong>{LEGAL_ENTITY.mobileDisplay}</strong>
                  </div>
                </a>

                <a className="landing-contact-item" href={LEGAL_ENTITY.landlineHref}>
                  <span className="landing-contact-icon"><Phone size={18} aria-hidden="true" /></span>
                  <div>
                    <small>ოფისის ტელეფონი</small>
                    <strong>{LEGAL_ENTITY.landlineDisplay}</strong>
                  </div>
                </a>

                <div className="landing-contact-item">
                  <span className="landing-contact-icon"><Clock3 size={18} aria-hidden="true" /></span>
                  <div>
                    <small>მუშაობის გრაფიკი</small>
                    <strong>ყოველდღე · გორი ↔ თბილისი</strong>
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
            <img src="/brand-mark.png" alt="" width={24} height={24} />
            <span>© 2026 GreenTaxi. ყველა უფლება დაცულია.</span>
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
