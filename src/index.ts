// ============================================================
// worker-web — public, read-only website for CMS-published pages.
//
// Reads the cms-published D1 (PUBLISHED_DB) and server-renders each
// page. GET/HEAD only; no cookies, auth, or secrets. Security headers
// and canonical-host handling are applied to EVERY response in the
// outer fetch wrapper, so error/404 paths are covered too.
// ============================================================

import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env, LivePageRow } from './types';

type AppContext = Context<{ Bindings: Env }>;
import { canonicalHostResponse, withSecurityHeaders } from './security/http';
import {
  getPageBySlug,
  getTagBySlug,
  listAllPages,
  listPagesByTagId,
  listPagesByType,
} from './data/published';
import { isVisibleAt, visibleNow } from './data/schedule';
import { renderDocument } from './render/layout';
import { renderListing } from './render/listing';
import type { ListingItem } from './render/listing';
import { pageSummary, parsePagePrint, renderPageMain } from './render/page';
import { humanizeLabel } from './render/escape';
import { SITE_CSS } from './render/css';

const app = new Hono<{ Bindings: Env }>();

// ── Cross-cutting middleware (responses are header-wrapped in the outer fetch) ──
app.use('*', async (c, next) => {
  const method = c.req.method;
  if (method === 'OPTIONS') return c.body(null, 204, { Allow: 'GET, HEAD, OPTIONS' });
  if (method !== 'GET' && method !== 'HEAD') {
    return c.text('Method Not Allowed', 405, { Allow: 'GET, HEAD, OPTIONS' });
  }

  const limiter = c.env.PAGE_RATE_LIMITER;
  if (limiter) {
    const ip = c.req.header('CF-Connecting-IP') ?? 'anonymous';
    try {
      const { success } = await limiter.limit({ key: ip });
      if (!success) return c.text('Too Many Requests', 429, { 'Retry-After': '60' });
    } catch {
      // A limiter hiccup must not take the site down — fail open.
    }
  }

  await next();
  return;
});

// ── Static + operational endpoints ────────────────────────────────────────────
app.get('/assets/site.css', (c) =>
  c.body(SITE_CSS, 200, {
    'Content-Type': 'text/css; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  }),
);

app.get('/healthz', (c) =>
  c.json(
    { status: 'ok', version: c.env.CF_VERSION_METADATA?.id ?? null },
    200,
    { 'Cache-Control': 'no-store' },
  ),
);

app.get('/robots.txt', (c) => {
  const origin = canonicalOrigin(c.env, c.req.url);
  return c.body(`User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`, 200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
});

app.get('/sitemap.xml', async (c) => {
  const origin = canonicalOrigin(c.env, c.req.url);
  const pages = visibleNow(await listAllPages(c.env.PUBLISHED_DB), Date.now(), c.env.DEFAULT_TIMEZONE);
  const urls = pages
    .map((page) => {
      const lastmod = (page.updated_at ?? '').split(' ')[0];
      return `  <url><loc>${origin}/${encodeURIComponent(page.slug)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return c.body(xml, 200, {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': contentCacheControl(c.env),
  });
});

// ── Home ───────────────────────────────────────────────────────────────────────
app.get('/', async (c) => {
  const pages = visibleNow(await listAllPages(c.env.PUBLISHED_DB, 100), Date.now(), c.env.DEFAULT_TIMEZONE).slice(0, 50);
  const items = pages.map((page) => toListingItem(c.env, page));
  const body = renderListing({ heading: c.env.SITE_TITLE, items });
  return htmlResponse(c, renderDocument({
    siteTitle: c.env.SITE_TITLE,
    title: '',
    lang: language(c.env),
    canonicalUrl: `${canonicalOrigin(c.env, c.req.url)}/`,
    bodyHtml: body,
  }));
});

// ── Listing by page type ────────────────────────────────────────────────────────
app.get('/type/:pageType', async (c) => {
  const pageType = c.req.param('pageType');
  const pages = visibleNow(await listPagesByType(c.env.PUBLISHED_DB, pageType), Date.now(), c.env.DEFAULT_TIMEZONE);
  if (!pages.length) return notFound(c);
  const items = pages.map((page) => toListingItem(c.env, page));
  const heading = humanizeLabel(pageType);
  return htmlResponse(c, renderDocument({
    siteTitle: c.env.SITE_TITLE,
    title: heading,
    lang: language(c.env),
    canonicalUrl: `${canonicalOrigin(c.env, c.req.url)}/type/${encodeURIComponent(pageType)}`,
    bodyHtml: renderListing({ heading, items }),
  }));
});

// ── Listing by tag ───────────────────────────────────────────────────────────────
app.get('/tag/:slug', async (c) => {
  const slug = c.req.param('slug');
  const tag = await getTagBySlug(c.env.PUBLISHED_DB, slug);
  if (!tag) return notFound(c);
  const pages = visibleNow(await listPagesByTagId(c.env.PUBLISHED_DB, tag.tag_id), Date.now(), c.env.DEFAULT_TIMEZONE);
  const items = pages.map((page) => toListingItem(c.env, page));
  return htmlResponse(c, renderDocument({
    siteTitle: c.env.SITE_TITLE,
    title: tag.name,
    lang: language(c.env),
    canonicalUrl: `${canonicalOrigin(c.env, c.req.url)}/tag/${encodeURIComponent(slug)}`,
    bodyHtml: renderListing({ heading: tag.name, items }),
  }));
});

// ── Single page (catch-all, registered last) ─────────────────────────────────────
app.get('/:slug', async (c) => {
  const slug = c.req.param('slug');
  const page = await getPageBySlug(c.env.PUBLISHED_DB, slug);
  // A scheduled (not-yet/no-longer visible) page is indistinguishable from a
  // missing one — never reveal its existence.
  if (!page || !isVisibleAt(page, Date.now(), c.env.DEFAULT_TIMEZONE)) return notFound(c);

  const print = parsePagePrint(page, language(c.env), language(c.env));
  const body = renderPageMain(page, print);
  return htmlResponse(c, renderDocument({
    siteTitle: c.env.SITE_TITLE,
    title: page.name,
    description: pageSummary(print) || undefined,
    lang: language(c.env),
    canonicalUrl: `${canonicalOrigin(c.env, c.req.url)}/${encodeURIComponent(slug)}`,
    bodyHtml: body,
  }));
});

app.notFound((c) => notFound(c));

app.onError((err, c) => {
  console.error('worker-web error:', err);
  const body = `      <section class="error">
        <p class="error__code">500</p>
        <p>Something went wrong. Please try again later.</p>
      </section>`;
  const html = renderDocument({ siteTitle: c.env.SITE_TITLE, title: 'Error', lang: language(c.env), bodyHtml: body });
  return c.html(html, 500, { 'Cache-Control': 'no-store' });
});

// ── Helpers ──────────────────────────────────────────────────────────────────────
function language(env: Env): string {
  return env.DEFAULT_LANGUAGE || 'en';
}

function contentCacheControl(env: Env): string {
  const maxAge = env.CACHE_MAX_AGE ?? '60';
  const swr = env.CACHE_STALE_WHILE_REVALIDATE ?? '600';
  return `public, max-age=0, s-maxage=${maxAge}, stale-while-revalidate=${swr}`;
}

/** Canonical origin for absolute URLs; falls back to the request origin if unset/invalid. */
function canonicalOrigin(env: Env, requestUrl: string): string {
  try {
    return new URL(env.CANONICAL_ORIGIN).origin;
  } catch {
    return new URL(requestUrl).origin;
  }
}

function toListingItem(env: Env, page: LivePageRow): ListingItem {
  const print = parsePagePrint(page, language(env), language(env));
  return { href: `/${page.slug}`, title: page.name, summary: pageSummary(print) };
}

function htmlResponse(c: AppContext, html: string): Response {
  return c.html(html, 200, { 'Cache-Control': contentCacheControl(c.env) });
}

function notFound(c: AppContext): Response {
  const body = `      <section class="error">
        <p class="error__code">404</p>
        <p>We couldn't find that page.</p>
        <p><a href="/">Back to home</a></p>
      </section>`;
  const html = renderDocument({ siteTitle: c.env.SITE_TITLE, title: 'Not found', lang: language(c.env), bodyHtml: body });
  return c.html(html, 404, { 'Cache-Control': 'no-store' });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const redirect = canonicalHostResponse(request, env.CANONICAL_ORIGIN);
    if (redirect) return withSecurityHeaders(redirect);
    const response = await app.fetch(request, env, ctx);
    return withSecurityHeaders(response);
  },
};
