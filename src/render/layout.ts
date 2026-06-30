// The HTML document shell. No inline <script> or <style> — styling comes from
// the same-origin /assets/site.css, which keeps the CSP strict (no 'unsafe-inline').

import { escapeHtml } from './escape';

export interface DocumentOptions {
  siteTitle: string;
  /** Page title (without the site-title suffix). */
  title: string;
  /** Meta description. */
  description?: string;
  /** Absolute canonical URL for this page. */
  canonicalUrl?: string;
  /** Document language. */
  lang: string;
  /** Pre-escaped, trusted HTML for <main>. */
  bodyHtml: string;
}

export function renderDocument(options: DocumentOptions): string {
  const { siteTitle, title, description, canonicalUrl, lang, bodyHtml } = options;
  const fullTitle = title ? `${title} — ${siteTitle}` : siteTitle;

  const head = [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(fullTitle)}</title>`,
    description ? `<meta name="description" content="${escapeHtml(description)}">` : '',
    canonicalUrl ? `<link rel="canonical" href="${escapeHtml(canonicalUrl)}">` : '',
    `<meta property="og:title" content="${escapeHtml(fullTitle)}">`,
    description ? `<meta property="og:description" content="${escapeHtml(description)}">` : '',
    canonicalUrl ? `<meta property="og:url" content="${escapeHtml(canonicalUrl)}">` : '',
    '<meta name="referrer" content="strict-origin-when-cross-origin">',
    '<link rel="stylesheet" href="/assets/site.css">',
  ]
    .filter(Boolean)
    .join('\n    ');

  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
  <head>
    ${head}
  </head>
  <body>
    <header class="site-header">
      <a class="site-header__brand" href="/">${escapeHtml(siteTitle)}</a>
    </header>
    <main class="site-main">
${bodyHtml}
    </main>
    <footer class="site-footer">
      <p>${escapeHtml(siteTitle)}</p>
    </footer>
  </body>
</html>`;
}
