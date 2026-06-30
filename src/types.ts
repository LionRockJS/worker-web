// Shared types for worker-web (the public, read-only site).

/** Optional Cloudflare rate-limit binding (declared `unsafe` in wrangler.toml). */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  /** The cms-published D1 database. SELECT-only from this Worker. */
  PUBLISHED_DB: D1Database;
  /** Deploy version metadata (for the /healthz fingerprint). */
  CF_VERSION_METADATA?: { id: string; tag: string; timestamp: string };
  /** Per-colo IP rate limiter. Absent in tests; code degrades gracefully. */
  PAGE_RATE_LIMITER?: RateLimiter;

  CANONICAL_ORIGIN: string;
  SITE_TITLE: string;
  DEFAULT_LANGUAGE: string;
  DEFAULT_TIMEZONE?: string;
  CACHE_MAX_AGE?: string;
  CACHE_STALE_WHILE_REVALIDATE?: string;
}

/** A row of the published `live_pages` table (mirrors cms/migrations/published). */
export interface LivePageRow {
  id: number;
  uuid: string;
  created_at: string;
  updated_at: string;
  name: string;
  slug: string;
  weight: number;
  start: string | null;
  end: string | null;
  timezone: string | null;
  page_type: string | null;
  lect: string | null;
  page_id: number | null;
  creator: number | null;
  editors: string | null;
}

/** A row of the `live_tags` table (worker-cms must publish into this; see README). */
export interface LiveTagRow {
  tag_id: number;
  slug: string;
  name: string;
  weight: number;
}
