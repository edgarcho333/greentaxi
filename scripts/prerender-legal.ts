import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGAL_CONTENT, LEGAL_ENTITY, pageMeta, type LegalPageKind } from '../src/content/legalContent.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderEntityHtml(): string {
  const copy = LEGAL_CONTENT.en;
  const rows: Array<[string, string]> = [
    [copy.entityFields.brand, escapeHtml(copy.entityValues.brand)],
    [copy.entityFields.legalName, escapeHtml(copy.entityValues.legalName)],
    [copy.entityFields.legalForm, escapeHtml(copy.entityValues.legalForm)],
    [copy.entityFields.idNumber, escapeHtml(LEGAL_ENTITY.idNumber)],
    [copy.entityFields.registrationDate, escapeHtml(`${LEGAL_ENTITY.registrationDate} (${LEGAL_ENTITY.extractNumber})`)],
    [copy.entityFields.authority, escapeHtml(copy.entityValues.authority)],
    [copy.entityFields.address, escapeHtml(copy.entityValues.address)],
    [
      copy.entityFields.phones,
      `<a href="${LEGAL_ENTITY.mobileHref}">${escapeHtml(LEGAL_ENTITY.mobileDisplay)}</a> · <a href="${LEGAL_ENTITY.landlineHref}">${escapeHtml(LEGAL_ENTITY.landlineDisplay)}</a>`,
    ],
  ];
  return `<section class="legal-card"><h2>${escapeHtml(copy.entityCardTitle)}</h2><dl class="legal-entity-grid">${rows
    .map(([k, v]) => `<div class="legal-entity-row"><dt>${escapeHtml(k)}</dt><dd>${v}</dd></div>`)
    .join('')}</dl></section>`;
}

function renderPageBody(page: LegalPageKind): string {
  const copy = LEGAL_CONTENT.en;
  let main = '';

  if (page === 'privacy') {
    const p = copy.privacy;
    main = `
      <section class="legal-hero">
        <span class="legal-eyebrow">${escapeHtml(p.eyebrow)}</span>
        <h1>${escapeHtml(p.title)}</h1>
        <p>${escapeHtml(p.subtitle)}</p>
        <span class="legal-updated">${escapeHtml(copy.lastUpdatedLabel)}: ${escapeHtml(copy.effectiveDate)}</span>
      </section>
      <ul class="legal-highlights">${p.highlights.map((h) => `<li><span>${escapeHtml(h)}</span></li>`).join('')}</ul>
      <section class="legal-card">
        <h2>${escapeHtml(p.tableTitle)}</h2>
        <div class="legal-table-wrap"><table class="legal-table">
          <thead><tr>${p.tableHeaders.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>${p.tableRows
            .map(
              (r) =>
                `<tr><td>${escapeHtml(r.category)}</td><td>${escapeHtml(r.details)}</td><td>${escapeHtml(r.purpose)}</td><td>${escapeHtml(r.retention)}</td></tr>`,
            )
            .join('')}</tbody>
        </table></div>
      </section>
      ${p.sections
        .map(
          (s) =>
            `<section id="${escapeHtml(s.id)}" class="legal-card"><h2>${escapeHtml(s.heading)}</h2>${s.paragraphs
              .map((text) => `<p>${escapeHtml(text)}</p>`)
              .join('')}${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}</section>`,
        )
        .join('')}
      ${renderEntityHtml()}`;
  } else if (page === 'terms') {
    const t = copy.terms;
    main = `
      <section class="legal-hero">
        <span class="legal-eyebrow">${escapeHtml(t.eyebrow)}</span>
        <h1>${escapeHtml(t.title)}</h1>
        <p>${escapeHtml(t.subtitle)}</p>
        <span class="legal-updated">${escapeHtml(copy.lastUpdatedLabel)}: ${escapeHtml(copy.effectiveDate)}</span>
      </section>
      <ul class="legal-highlights">${t.highlights.map((h) => `<li><span>${escapeHtml(h)}</span></li>`).join('')}</ul>
      ${t.sections
        .map(
          (s) =>
            `<section id="${escapeHtml(s.id)}" class="legal-card"><h2>${escapeHtml(s.heading)}</h2>${s.paragraphs
              .map((text) => `<p>${escapeHtml(text)}</p>`)
              .join('')}${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}</section>`,
        )
        .join('')}
      ${renderEntityHtml()}`;
  } else {
    const s = copy.support;
    main = `
      <section class="legal-hero">
        <span class="legal-eyebrow">${escapeHtml(s.eyebrow)}</span>
        <h1>${escapeHtml(s.title)}</h1>
        <p>${escapeHtml(s.subtitle)}</p>
      </section>
      <section class="legal-card">
        <h2>${escapeHtml(s.callTitle)}</h2>
        <p>${escapeHtml(s.callSubtitle)}</p>
        <div class="legal-phone-grid">
          <a class="legal-phone-card" href="${LEGAL_ENTITY.mobileHref}"><div><span>${escapeHtml(s.mobileLabel)}</span><strong>${escapeHtml(LEGAL_ENTITY.mobileDisplay)}</strong><small>${escapeHtml(s.mobileNote)}</small></div></a>
          <a class="legal-phone-card" href="${LEGAL_ENTITY.landlineHref}"><div><span>${escapeHtml(s.landlineLabel)}</span><strong>${escapeHtml(LEGAL_ENTITY.landlineDisplay)}</strong><small>${escapeHtml(s.landlineNote)}</small></div></a>
        </div>
      </section>
      <section class="legal-card"><h2>${escapeHtml(s.serviceTitle)}</h2><ul>${s.serviceBullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul></section>
      <section class="legal-card"><h2>${escapeHtml(s.cancellationTitle)}</h2>${s.cancellationParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</section>
      <section class="legal-card" id="data-deletion"><h2>${escapeHtml(s.deletionTitle)}</h2>${s.deletionParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</section>
      <section class="legal-card"><h2>${escapeHtml(s.faqTitle)}</h2><div class="legal-faq-list">${s.faqs
        .map((faq) => `<details class="legal-faq-item"><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`)
        .join('')}</div></section>
      ${renderEntityHtml()}`;
  }

  return `<div class="legal-page"><header class="legal-header"><a class="legal-brand" href="/"><img src="/brand-mark.png" alt="" width="28" height="28" style="object-fit:contain;display:block" /><span>Green<strong>Taxi</strong></span></a><nav class="legal-nav" aria-label="Legal &amp; Support"><a href="/privacy">${escapeHtml(copy.navPrivacy)}</a><a href="/terms">${escapeHtml(copy.navTerms)}</a><a href="/support">${escapeHtml(copy.navSupport)}</a></nav></header><main class="legal-main">${main}</main><footer class="legal-footer"><span>${escapeHtml(copy.footerCopy)}</span><nav class="legal-footer-links"><a href="/">${escapeHtml(copy.navHome)}</a><a href="/support">${escapeHtml(copy.navSupport)}</a><a href="/privacy">${escapeHtml(copy.navPrivacy)}</a><a href="/terms">${escapeHtml(copy.navTerms)}</a></nav></footer></div>`;
}

const template = await readFile(resolve(distDir, 'index.html'), 'utf8');
const pages: LegalPageKind[] = ['privacy', 'terms', 'support'];

for (const page of pages) {
  const meta = pageMeta(page, 'en');
  let html = template
    .replace('<html lang="ka">', '<html lang="en">')
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(meta.title)}</title>`)
    .replace(
      /<meta name="description" content="[^"]*"\s*\/>/,
      `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    )
    .replace('<div id="root"></div>', `<div id="root">${renderPageBody(page)}</div>`);
  await writeFile(resolve(distDir, `${page}.html`), html, 'utf8');
}
