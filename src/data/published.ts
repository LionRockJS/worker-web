// ============================================================
// The ONLY module that touches the database. Every statement is a
// parameterized SELECT — there is no INSERT/UPDATE/DELETE anywhere
// in worker-web, so the published database is read-only by
// construction. Treat this invariant as load-bearing in review.
// ============================================================

import type { LivePageRow, LiveTagRow } from '../types';

const PAGE_COLUMNS =
  'id, uuid, created_at, updated_at, name, slug, weight, start, end, timezone, page_type, lect, page_id, creator, editors';

// live_pages also holds rows that are NOT public site content:
//  - worker-rsvp submission rows (rsvp_response / rsvp_registration —
//    contract: worker-cms src/publish/README.md), and
//  - the events plugin's auto-published operational pages (guest, mail_list,
//    edm, label), which worker-rsvp reads behind HMAC-signed links.
// All of them carry PII (emails, phones, answers) — EVERY query in this
// module must exclude them, including type/tag lookups where the attacker
// picks the filter value. COALESCE keeps NULL-typed pages visible (NOT IN is
// NULL-hostile).
const PRIVATE_TYPES = ['rsvp_response', 'rsvp_registration', 'guest', 'mail_list', 'edm', 'label'] as const;
const isPublicSql = (column = 'page_type'): string =>
  `COALESCE(${column}, '') NOT IN (${PRIVATE_TYPES.map((t) => `'${t}'`).join(', ')})`;
const IS_PUBLIC = isPublicSql();

/** A single published page by its slug, or null. */
export async function getPageBySlug(db: D1Database, slug: string): Promise<LivePageRow | null> {
  return db
    .prepare(`SELECT ${PAGE_COLUMNS} FROM live_pages WHERE slug = ? AND ${IS_PUBLIC} LIMIT 1`)
    .bind(slug)
    .first<LivePageRow>();
}

/** All published pages of a page type, lightest weight first. */
export async function listPagesByType(db: D1Database, pageType: string): Promise<LivePageRow[]> {
  const { results } = await db
    .prepare(`SELECT ${PAGE_COLUMNS} FROM live_pages WHERE page_type = ? AND ${IS_PUBLIC} ORDER BY weight ASC, name ASC`)
    .bind(pageType)
    .all<LivePageRow>();
  return results;
}

/** Every published page (used for the home listing and sitemap). */
export async function listAllPages(db: D1Database, limit = 500): Promise<LivePageRow[]> {
  const { results } = await db
    .prepare(`SELECT ${PAGE_COLUMNS} FROM live_pages WHERE ${IS_PUBLIC} ORDER BY weight ASC, updated_at DESC LIMIT ?`)
    .bind(limit)
    .all<LivePageRow>();
  return results;
}

/** Tag display metadata by slug. Returns null if the table is absent/unpopulated. */
export async function getTagBySlug(db: D1Database, slug: string): Promise<LiveTagRow | null> {
  try {
    return await db
      .prepare('SELECT tag_id, slug, name, weight FROM live_tags WHERE slug = ? LIMIT 1')
      .bind(slug)
      .first<LiveTagRow>();
  } catch {
    // live_tags is a worker-cms-side addition (see README → Tag metadata);
    // degrade gracefully until the CMS publishes it.
    return null;
  }
}

/** Pages carrying a given tag id, lightest link weight first. */
export async function listPagesByTagId(db: D1Database, tagId: number): Promise<LivePageRow[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT ${PAGE_COLUMNS.split(', ').map((c) => `p.${c}`).join(', ')}
         FROM live_pages p
         JOIN live_page_tags t ON t.page_id = p.id
         WHERE t.tag_id = ? AND ${isPublicSql('p.page_type')}
         ORDER BY t.weight ASC, p.weight ASC, p.name ASC`,
      )
      .bind(tagId)
      .all<LivePageRow>();
    return results;
  } catch {
    return [];
  }
}

/** All tags that have at least one published page, for listing/navigation. */
export async function listTags(db: D1Database): Promise<LiveTagRow[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT t.tag_id, t.slug, t.name, t.weight
         FROM live_tags t
         WHERE EXISTS (
           SELECT 1 FROM live_page_tags l
           JOIN live_pages p ON p.id = l.page_id
           WHERE l.tag_id = t.tag_id AND ${isPublicSql('p.page_type')}
         )
         ORDER BY t.weight ASC, t.name ASC`,
      )
      .all<LiveTagRow>();
    return results;
  } catch {
    return [];
  }
}
