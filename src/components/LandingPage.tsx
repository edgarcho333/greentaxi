import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BellRing,
  CalendarDays,
  CarFront,
  Check,
  Clock3,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { LEGAL_ENTITY } from '../content/legalContent';
import AppStoreBadges from './AppStoreBadges';
import PassengerInstallOffer from './PassengerInstallOffer';
import './landing.css';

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

const STEPS = [
  {
    number: '01',
    title: 'გადმოწერეთ აპლიკაცია',
    description: 'უფასოდ App Store-დან (iPhone) ან Google Play-დან (Android) — რეგისტრაცია საჭირო არ არის.',
  },
  {
    number: '02',
    title: 'აირჩიეთ რეისი და მისამართი',
    description: 'მიუთითეთ დღე, საათი და აყვანის მისამართი გორში. ტელეფონი და მისამართი შემდეგი ჯავშნისთვის ავტომატურად იმახსოვრება.',
  },
  {
    number: '03',
    title: 'მიიღეთ დადასტურება Push-ით',
    description: 'ოპერატორი წამებში გადაამოწმებს განაცხადს, ხოლო დადასტურება და მგზავრობის ბილეთი პირდაპირ ტელეფონზე მოგივათ.',
  },
] as const;

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-inner">
          <a className="landing-brand" href="/" aria-label="GreenTaxi — მთავარი გვერდი">
            <img className="landing-brand-mark" src="/brand-mark.png" alt="" width={36} height={36} />
            <span>Green<strong>Taxi</strong></span>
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

          <nav
            className={`landing-nav${menuOpen ? ' is-open' : ''}`}
            id="landing-navigation"
            aria-label="მთავარი ნავიგაცია"
          >
            <a href="#route" onClick={() => setMenuOpen(false)}>მარშრუტი</a>
            <a href="#services" onClick={() => setMenuOpen(false)}>სერვისები</a>
            <a href="#how" onClick={() => setMenuOpen(false)}>როგორ მუშაობს</a>
            <a href="#contact" onClick={() => setMenuOpen(false)}>კონტაქტი</a>
            <a href="/driver" className="landing-nav-pill">
              <CarFront size={16} aria-hidden="true" />
              მძღოლებისთვის
            </a>
            <a href="/admin" className="landing-nav-staff">
              თანამშრომლებისთვის <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </nav>
        </div>
      </header>

      <main className="landing-main">
        {/* HERO */}
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-copy">
            <span className="landing-eyebrow">
              <span className="landing-eyebrow-dot" aria-hidden="true" />
              ყოველდღე · გორი ↔ თბილისი
            </span>

            <h1 id="landing-title">
              მგზავრობა გორიდან თბილისში — <span>ერთი შეხებით</span>
            </h1>

            <p className="landing-hero-lead">
              დაჯავშნეთ ადგილები, მთლიანი მანქანა ან გზავნილი მხოლოდ <strong>Green Taxi</strong>-ს
              მობილურ აპლიკაციაში — აყვანა თქვენი მისამართიდან, მყისიერი Push დადასტურებით.
            </p>

            <div className="landing-hero-download">
              <span className="landing-download-label">
                <Smartphone size={15} aria-hidden="true" />
                ჯავშანი ხელმისაწვდომია მხოლოდ მობილურ აპლიკაციაში
              </span>
              <AppStoreBadges className="landing-store-badges" />
            </div>

            <ul className="landing-trust-list">
              <li><Check size={16} aria-hidden="true" />უფასო iOS &amp; Android აპი</li>
              <li><Check size={16} aria-hidden="true" />მყისიერი Push შეტყობინება</li>
              <li><Check size={16} aria-hidden="true" />გადახდა ადგილზე</li>
            </ul>

            <PassengerInstallOffer />
          </div>

          <div className="landing-hero-visual" aria-hidden="true">
            <div className="landing-phone-glow" />
            <div className="landing-phone-frame">
              <img
                className="landing-phone-screen"
                src="/landing/app-home.webp"
                alt="Green Taxi მობილური აპლიკაციის მთავარი ეკრანი"
                width={640}
                height={1387}
              />
            </div>

            <div className="landing-float-card landing-float-top">
              <span className="landing-float-icon is-amber"><BellRing size={17} /></span>
              <div>
                <strong>ჯავშანი დადასტურდა</strong>
                <small>გორი → თბილისი · 17:00</small>
              </div>
            </div>

            <div className="landing-float-card landing-float-bottom">
              <span className="landing-float-icon is-emerald"><MapPin size={17} /></span>
              <div>
                <strong>აყვანა მისამართიდან</strong>
                <small>გორი → დიდუბე, თბილისი</small>
              </div>
            </div>
          </div>
        </section>

        {/* ROUTE & CONDITIONS */}
        <section className="landing-section landing-route" id="route" aria-labelledby="route-title">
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
        </section>

        {/* 3D SERVICES */}
        <section className="landing-section" id="services" aria-labelledby="services-title">
          <div className="landing-section-head">
            <span className="landing-section-eyebrow">სერვისები აპლიკაციაში</span>
            <h2 id="services-title">ყველაფერი, რაც მგზავრობისთვის გჭირდებათ</h2>
            <p>აირჩიეთ სასურველი დამატებითი სერვისი პირდაპირ შეკვეთისას.</p>
          </div>

          <div className="landing-services-grid">
            {SERVICES.map(service => (
              <article className="landing-service-card" key={service.id}>
                <div className="landing-service-art">
                  <img src={service.image} alt={service.title} width={240} height={240} loading="lazy" />
                </div>
                <h3>{service.title}</h3>
                <p>{service.description}</p>
              </article>
            ))}
          </div>
        </section>

        {/* HOW IT WORKS + TICKET MOCKUP */}
        <section className="landing-section landing-how" id="how" aria-labelledby="how-title">
          <div className="landing-how-visual" aria-hidden="true">
            <div className="landing-phone-frame landing-phone-frame-secondary">
              <img
                className="landing-phone-screen"
                src="/landing/app-ticket.webp"
                alt="დადასტურებული მგზავრობის ბილეთი Green Taxi აპლიკაციაში"
                width={640}
                height={1387}
                loading="lazy"
              />
            </div>
          </div>

          <div className="landing-how-copy">
            <span className="landing-section-eyebrow">როგორ მუშაობს</span>
            <h2 id="how-title">სამი მარტივი ნაბიჯი მგზავრობამდე</h2>
            <p className="landing-how-lead">
              აპლიკაციაში ჯავშნის გაგზავნას 20 წამზე ნაკლები სჭირდება — ყოველი მომდევნო
              შეკვეთა კი ერთ შეხებაში ხდება.
            </p>

            <ol className="landing-steps">
              {STEPS.map(step => (
                <li key={step.number}>
                  <span className="landing-step-num">{step.number}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="landing-how-cta">
              <AppStoreBadges className="landing-store-badges" />
            </div>
          </div>
        </section>

        {/* FINAL DOWNLOAD CTA + CONTACTS */}
        <section className="landing-section landing-cta-section" id="contact" aria-labelledby="cta-title">
          <div className="landing-cta-box">
            <div className="landing-cta-top">
              <img
                className="landing-cta-icon"
                src="/driver-icons/icon-192.png"
                alt=""
                width={64}
                height={64}
              />
              <h2 id="cta-title">გადმოწერეთ Green Taxi და დაჯავშნეთ ახლავე</h2>
              <p>
                ჯავშნის გაფორმება ხდება მხოლოდ მობილურ აპლიკაციაში — ხელმისაწვდომია უფასოდ
                App Store-სა და Google Play-ზე.
              </p>
              <AppStoreBadges className="landing-cta-badges" />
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
