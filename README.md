# worker-web

Public, **read-only** website that renders pages published by
[`worker-cms`](../cms). It is a Cloudflare Worker (Hono + TypeScript) that binds
the CMS's published D1 database and server-renders each page — minimal client JS,
strict security headers.

## Architecture

```
worker-cms  ──publish──▶  cms-published (D1)  ──read──▶  worker-web  ──HTML──▶  visitor
                          live_pages
                          live_page_tags
                          live_tags  (see "Tag metadata")
```

- **Data source:** the same D1 database worker-cms publishes to, bound here as
  `PUBLISHED_DB`. This Worker only issues `SELECT`s — there is no
  INSERT/UPDATE/DELETE anywhere in `src/`, so the database is read-only by
  construction. The schema is owned/migrated by worker-cms; `wrangler.toml`
  deliberately omits `migrations_dir` so this Worker can never re-migrate it.
- **Rendering:** the page body (`lect`, JSON in `live_pages.lect`) is parsed and
  flattened by a vendored read-only subset of the CMS lect reader
  (`src/lect/`) — no blueprint or CMS-admin DB access needed — then mapped to
  HTML in `src/render/`. Per-`page_type` layouts can be registered in
  `pageTemplates` (`src/render/page.ts`); everything else uses the generic renderer.
- **Scheduling:** a page is shown only when "now" is within its
  `[start, end]` window, interpreted in the page's `timezone` (UTC offset or IANA
  name). See `src/data/schedule.ts`.

## Routes

| Route | Description |
|-------|-------------|
| `GET /` | Home — listing of visible pages |
| `GET /:slug` | A single published page |
| `GET /type/:pageType` | Pages of a given type |
| `GET /tag/:slug` | Pages carrying a tag (needs `live_tags`) |
| `GET /sitemap.xml`, `GET /robots.txt` | Generated from visible pages |
| `GET /healthz` | Liveness + deploy version |
| `GET /assets/site.css` | Stylesheet (same-origin, keeps CSP strict) |

Only `GET`/`HEAD`/`OPTIONS` are accepted; anything else returns `405`.

## Security posture

- Strict CSP (`default-src 'self'`, `object-src 'none'`, `base-uri 'none'`,
  `frame-ancestors 'none'`, **no `unsafe-inline`**), HSTS preload, `nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP —
  applied to **every** response (including 404/500) in the outer fetch wrapper.
- Canonical-host 308 redirect to `CANONICAL_ORIGIN` (defuses host-header / cache
  poisoning); localhost exempt for dev.
- All editor-authored text is HTML-escaped on output (`src/render/escape.ts`) —
  the stored-XSS boundary.
- Parameterized `SELECT`s only (`src/data/published.ts`); covered by a SQL-injection
  test.
- Optional per-IP rate limiter (`PAGE_RATE_LIMITER`); fails open if unavailable.
- Edge caching via `Cache-Control: s-maxage + stale-while-revalidate`.
- No secrets, cookies, sessions, or PII. One runtime dependency (`hono`).

## Tag metadata (cross-repo prerequisite)

The published D1 stores tag links as `tag_id` only — tag **slug/name live in the
CMS admin DB**, not in `cms-published`. For `/tag/:slug` pages to resolve names,
worker-cms must publish tag display metadata into a `live_tags(tag_id, slug, name,
weight)` table (upsert on publish in `cms/src/publish/d1.ts`, cleanup on
`removeTag`). Until that lands, `/tag/:slug` degrades gracefully (the queries
catch the missing table and return empty). The local schema copy under
`migrations/published/` already includes `live_tags` for dev/tests.

## Local development

```bash
npm install
npm run db:setup:local     # creates + seeds a local cms-published with sample pages
npm run dev                # wrangler dev --local
```

Then open http://localhost:8787 — try `/hello-world`, `/type/article`,
`/tag/news`, and `/future-launch` (hidden: scheduled for 2099).

## Testing & deploy

```bash
npm run type-check
npm run test               # vitest: routes, headers, scheduling, render/XSS, SQL-safety
npm run deploy             # wrangler deploy
```

Before deploying, confirm `PUBLISHED_DB.database_id` in `wrangler.toml` matches
the real `cms-published` database, and set `CANONICAL_ORIGIN`/`SITE_TITLE` for
your domain.
