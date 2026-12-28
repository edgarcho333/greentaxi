import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, CheckCircle2, FileText, HelpCircle, Phone, ShieldCheck } from 'lucide-react';
import {
  LEGAL_CONTENT,
  LEGAL_ENTITY,
  LEGAL_LANGUAGES,
  pageMeta,
  type LegalLang,
  type LegalPageKind,
} from '../content/legalContent';
import './legal.css';

const SHORT_LANG_LABELS: Record<LegalLang, string> = {
  en: 'EN',
  ka: 'ქარ',
  ru: 'РУС',
};

function parseLangParam(search: string): LegalLang | null {
  try {
    const raw = new URLSearchParams(search).get('lang')?.toLowerCase();
    return raw && (LEGAL_LANGUAGES as readonly string[]).includes(raw) ? (raw as LegalLang) : null;
  } catch {
    return null;
  }
}

function detectInitialLang(): LegalLang {
  if (typeof window === 'undefined') return 'en';
  const fromQuery = parseLangParam(window.location.search);
  if (fromQuery) return fromQuery;
  const browserLang = (navigator.language || '').toLowerCase();
  if (browserLang.startsWith('ka')) return 'ka';
  if (browserLang.startsWith('ru')) return 'ru';
  return 'en';
}

export function resolveLegalPage(pathname: string): LegalPageKind | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/privacy') return 'privacy';
  if (clean === '/terms') return 'terms';
  if (clean === '/support') return 'support';
  return null;
}

export default function LegalPages({ page, initialLang }: { page: LegalPageKind; initialLang?: LegalLang }) {
  const [lang, setLang] = useState<LegalLang>(() => initialLang ?? detectInitialLang());
  const copy = LEGAL_CONTENT[lang];

  useEffect(() => {
    const meta = pageMeta(page, lang);
    document.title = meta.title;
    document.documentElement.lang = lang;
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', meta.description);
  }, [page, lang]);

  function selectLang(next: LegalLang) {
    setLang(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('lang', next);
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }

  const langSuffix = `?lang=${lang}`;

  const entityCard = (
    <section className="legal-card" aria-labelledby="legal-entity-heading">
      <h2 id="legal-entity-heading">{copy.entityCardTitle}</h2>
      <dl className="legal-entity-grid">
        <div className="legal-entity-row">
          <dt>{copy.entityFields.brand}</dt>
          <dd>{copy.entityValues.brand}</dd>
        </div>
        <div className="legal-entity-row">
          <dt>{copy.entityFields.legalName}</dt>
          <dd>{copy.entityValues.legalName}</dd>
        </div>
        <div className="legal-entity-row">
          <dt>{copy.entityFields.legalForm}</dt>
          <dd>{copy.entityValues.legalForm}</dd>
        </div>
        <div className="legal-entity-row">
          <dt>{copy.entityFields.idNumber}</dt>
          <dd>{LEGAL_ENTITY.idNumber}</dd>
        </div>
        <div className="legal-entity-row">
          <dt>{copy.entityFields.registrationDate}</dt>
          <dd>
            {LEGAL_ENTITY.registrationDate} ({LEGAL_ENTITY.extractNumber})
          </dd>
        </div>
        <div className="legal-entity-row">
          <dt>{copy.entityFields.authority}</dt>
          <dd>{copy.entityValues.authority}</dd>
        </div>
        <div className="legal-entity-row">
          <dt>{copy.entityFields.address}</dt>
          <dd>{copy.entityValues.address}</dd>
        </div>
        <div className="legal-entity-row">
          <dt>{copy.entityFields.phones}</dt>
          <dd>
            <a href={LEGAL_ENTITY.mobileHref}>{LEGAL_ENTITY.mobileDisplay}</a> ·{' '}
            <a href={LEGAL_ENTITY.landlineHref}>{LEGAL_ENTITY.landlineDisplay}</a>
          </dd>
        </div>
      </dl>
    </section>
  );

  return (
    <div className="legal-page">
      <header className="legal-header">
        <a className="legal-brand" href="/" aria-label="GreenTaxi">
          <img src="/brand-mark.png" alt="" width={32} height={32} style={{ objectFit: 'contain' }} />
          <span>
            Green<strong>Taxi</strong>
          </span>
        </a>
        <div className="legal-header-controls">
          <nav className="legal-nav" aria-label="Legal & Support">
            <a href={`/privacy${langSuffix}`} aria-current={page === 'privacy' ? 'page' : undefined}>
              {copy.navPrivacy}
            </a>
            <a href={`/terms${langSuffix}`} aria-current={page === 'terms' ? 'page' : undefined}>
              {copy.navTerms}
            </a>
            <a href={`/support${langSuffix}`} aria-current={page === 'support' ? 'page' : undefined}>
              {copy.navSupport}
            </a>
          </nav>
          <div className="legal-lang-switch" role="group" aria-label="Language">
            {LEGAL_LANGUAGES.map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => selectLang(code)}
              >
                {SHORT_LANG_LABELS[code]}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="legal-main">
        <a href="/" className="legal-back">
          <ArrowLeft size={16} aria-hidden="true" />
          {copy.backToBooking}
        </a>

        {page === 'privacy' && (
          <>
            <section className="legal-hero">
              <span className="legal-eyebrow">{copy.privacy.eyebrow}</span>
              <h1>{copy.privacy.title}</h1>
              <p>{copy.privacy.subtitle}</p>
              <span className="legal-updated">
                <ShieldCheck size={14} aria-hidden="true" />
                {copy.lastUpdatedLabel}: {copy.effectiveDate}
              </span>
            </section>

            <ul className="legal-highlights" aria-label="Key privacy highlights">
              {copy.privacy.highlights.map((item) => (
                <li key={item}>
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <section className="legal-card" aria-labelledby="data-summary-heading">
              <h2 id="data-summary-heading">{copy.privacy.tableTitle}</h2>
              <div className="legal-table-wrap">
                <table className="legal-table">
                  <thead>
                    <tr>
                      {copy.privacy.tableHeaders.map((header) => (
                        <th key={header} scope="col">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {copy.privacy.tableRows.map((row) => (
                      <tr key={row.category}>
                        <td>{row.category}</td>
                        <td>{row.details}</td>
                        <td>{row.purpose}</td>
                        <td>{row.retention}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {copy.privacy.sections.map((section) => (
              <section key={section.id} id={section.id} className="legal-card">
                <h2>{section.heading}</h2>
                {section.paragraphs.map((text, idx) => (
                  <p key={idx}>{text}</p>
                ))}
                {section.bullets && (
                  <ul>
                    {section.bullets.map((bullet, idx) => (
                      <li key={idx}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            {entityCard}
          </>
        )}

        {page === 'terms' && (
          <>
            <section className="legal-hero">
              <span className="legal-eyebrow">{copy.terms.eyebrow}</span>
              <h1>{copy.terms.title}</h1>
              <p>{copy.terms.subtitle}</p>
              <span className="legal-updated">
                <FileText size={14} aria-hidden="true" />
                {copy.lastUpdatedLabel}: {copy.effectiveDate}
              </span>
            </section>

            <ul className="legal-highlights" aria-label="Key terms highlights">
              {copy.terms.highlights.map((item) => (
                <li key={item}>
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            {copy.terms.sections.map((section) => (
              <section key={section.id} id={section.id} className="legal-card">
                <h2>{section.heading}</h2>
                {section.paragraphs.map((text, idx) => (
                  <p key={idx}>{text}</p>
                ))}
                {section.bullets && (
                  <ul>
                    {section.bullets.map((bullet, idx) => (
                      <li key={idx}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            {entityCard}
          </>
        )}

        {page === 'support' && (
          <>
            <section className="legal-hero">
              <span className="legal-eyebrow">{copy.support.eyebrow}</span>
              <h1>{copy.support.title}</h1>
              <p>{copy.support.subtitle}</p>
              <span className="legal-updated">
                <HelpCircle size={14} aria-hidden="true" />
                {copy.support.callSubtitle}
              </span>
            </section>

            <section className="legal-card" aria-labelledby="support-call-heading">
              <h2 id="support-call-heading">{copy.support.callTitle}</h2>
              <p>{copy.support.callSubtitle}</p>
              <div className="legal-phone-grid">
                <a className="legal-phone-card" href={LEGAL_ENTITY.mobileHref}>
                  <span className="legal-phone-icon" aria-hidden="true">
                    <Phone size={20} />
                  </span>
                  <div>
                    <span>{copy.support.mobileLabel}</span>
                    <strong>{LEGAL_ENTITY.mobileDisplay}</strong>
                    <small>{copy.support.mobileNote}</small>
                  </div>
                </a>
                <a className="legal-phone-card" href={LEGAL_ENTITY.landlineHref}>
                  <span className="legal-phone-icon" aria-hidden="true">
                    <Phone size={20} />
                  </span>
                  <div>
                    <span>{copy.support.landlineLabel}</span>
                    <strong>{LEGAL_ENTITY.landlineDisplay}</strong>
                    <small>{copy.support.landlineNote}</small>
                  </div>
                </a>
              </div>
            </section>

            <section className="legal-card" aria-labelledby="support-service-heading">
              <h2 id="support-service-heading">{copy.support.serviceTitle}</h2>
              <ul>
                {copy.support.serviceBullets.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>

            <section className="legal-card" aria-labelledby="support-cancel-heading">
              <h2 id="support-cancel-heading">{copy.support.cancellationTitle}</h2>
              {copy.support.cancellationParagraphs.map((text, idx) => (
                <p key={idx}>{text}</p>
              ))}
            </section>

            <section className="legal-card" id="data-deletion" aria-labelledby="support-deletion-heading">
              <h2 id="support-deletion-heading">{copy.support.deletionTitle}</h2>
              {copy.support.deletionParagraphs.map((text, idx) => (
                <p key={idx}>{text}</p>
              ))}
            </section>

            <section className="legal-card" aria-labelledby="support-faq-heading">
              <h2 id="support-faq-heading">{copy.support.faqTitle}</h2>
              <div className="legal-faq-list">
                {copy.support.faqs.map((faq) => (
                  <details key={faq.question} className="legal-faq-item">
                    <summary>{faq.question}</summary>
                    <p>{faq.answer}</p>
                  </details>
                ))}
              </div>
            </section>

            <section className="legal-card" aria-labelledby="support-links-heading">
              <h2 id="support-links-heading">{copy.support.linksTitle}</h2>
              <p>{copy.support.linksSubtitle}</p>
              <div className="legal-quick-links">
                <a href={`/privacy${langSuffix}`}>
                  {copy.navPrivacy} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
                <a href={`/terms${langSuffix}`}>
                  {copy.navTerms} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
                <a href="/">
                  {copy.navHome} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </div>
            </section>

            {entityCard}
          </>
        )}
      </main>

      <footer className="legal-footer">
        <span>{copy.footerCopy}</span>
        <nav className="legal-footer-links" aria-label="Footer">
          <a href="/">{copy.navHome}</a>
          <a href={`/support${langSuffix}`}>{copy.navSupport}</a>
          <a href={`/privacy${langSuffix}`}>{copy.navPrivacy}</a>
          <a href={`/terms${langSuffix}`}>{copy.navTerms}</a>
        </nav>
      </footer>
    </div>
  );
}
