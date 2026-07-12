import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

async function request(path: string, method = 'GET'): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`http://localhost${path}`, { method }), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

beforeEach(async () => {
  await env.PUBLISHED_DB.exec('DELETE FROM live_page_tags');
  await env.PUBLISHED_DB.exec('DELETE FROM live_pages');
  await env.PUBLISHED_DB.exec('DELETE FROM live_tags');

  await env.PUBLISHED_DB.prepare(
    `INSERT INTO live_pages (id, uuid, name, slug, weight, start, end, timezone, page_type, lect)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    1, 'aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa', 'Hello', 'hello', 1, null, null, null, 'article',
    JSON.stringify({ name: { en: 'Hello' }, summary: { en: 'Hi there' }, body: { en: 'Body line' } }),
  ).run();

  await env.PUBLISHED_DB.prepare(
    `INSERT INTO live_pages (id, uuid, name, slug, weight, start, end, timezone, page_type, lect)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    2, 'bbbbbbbb-2222-4bbb-8bbb-bbbbbbbbbbbb', 'Future Thing', 'future', 2, '2099-01-01 00:00:00', null, '+0800', 'event',
    JSON.stringify({ name: { en: 'Future Thing' } }),
  ).run();

  // A worker-rsvp submission row (negative id, private data) — lives in the
  // same table but must never be publicly visible on this site.
  await env.PUBLISHED_DB.prepare(
    `INSERT INTO live_pages (id, uuid, name, slug, weight, start, end, timezone, page_type, lect)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    -3, 'cccccccc-3333-4ccc-8ccc-cccccccccccc', 'Grace Hopper — confirmed', 'response-9-1234', 5, null, null, null, 'rsvp_response',
    JSON.stringify({ _type: 'rsvp_response', status: 'confirmed', email: 'grace@example.com' }),
  ).run();

  // An events-plugin auto-published guest — slug is derived from the real
  // name by the CMS, lect holds PII. Private on this site, like submissions.
  await env.PUBLISHED_DB.prepare(
    `INSERT INTO live_pages (id, uuid, name, slug, weight, start, end, timezone, page_type, lect)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    4, 'dddddddd-4444-4ddd-8ddd-dddddddddddd', 'Ada Lovelace', 'ada-lovelace', 3, null, null, null, 'guest',
    JSON.stringify({ name: { en: 'Ada Lovelace' }, email: 'ada@example.com', phone: '+44 555 0100' }),
  ).run();

  // A worker-rsvp public-registration row (negative id, full PII lect).
  await env.PUBLISHED_DB.prepare(
    `INSERT INTO live_pages (id, uuid, name, slug, weight, start, end, timezone, page_type, lect)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    -5, 'eeeeeeee-5555-4eee-8eee-eeeeeeeeeeee', 'Alan Turing', 'registration-7-5678', 6, null, null, null, 'rsvp_registration',
    JSON.stringify({ _type: 'rsvp_registration', name: 'Alan Turing', email: 'alan@example.com' }),
  ).run();

  await env.PUBLISHED_DB.prepare('INSERT INTO live_tags (tag_id, slug, name, weight) VALUES (?, ?, ?, ?)')
    .bind(42, 'news', 'News', 1).run();
  await env.PUBLISHED_DB.prepare('INSERT INTO live_page_tags (page_id, tag_id, weight) VALUES (?, ?, ?)')
    .bind(1, 42, 1).run();
  // Tag the guest too — tag listings must not become a side channel.
  await env.PUBLISHED_DB.prepare('INSERT INTO live_page_tags (page_id, tag_id, weight) VALUES (?, ?, ?)')
    .bind(4, 42, 2).run();
});

describe('single page', () => {
  it('renders a visible page', async () => {
    const res = await request('/hello');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Hello');
    expect(html).toContain('Body line');
  });

  it('404s a scheduled (future) page without revealing it', async () => {
    const res = await request('/future');
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).not.toContain('Future Thing');
  });

  it('404s a missing slug', async () => {
    expect((await request('/nope')).status).toBe(404);
  });

  it('404s an RSVP submission row even by its exact slug', async () => {
    const res = await request('/response-9-1234');
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('grace@example.com');
  });

  it('404s an auto-published guest page even by its exact (name-derived) slug', async () => {
    const res = await request('/ada-lovelace');
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).not.toContain('ada@example.com');
    expect(html).not.toContain('+44 555 0100');
  });
});

describe('listings', () => {
  it('home lists visible pages only', async () => {
    const html = await (await request('/')).text();
    expect(html).toContain('href="/hello"');
    expect(html).not.toContain('Future Thing');
    expect(html).not.toContain('Grace Hopper'); // submission rows stay private
    expect(html).not.toContain('Ada Lovelace'); // guest rows stay private
  });

  it('lists by type', async () => {
    const res = await request('/type/article');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/hello"');
  });

  it('404s an empty type', async () => {
    expect((await request('/type/nope')).status).toBe(404);
  });

  it('404s type listings of private page types (names must not enumerate)', async () => {
    for (const pageType of ['guest', 'rsvp_response', 'rsvp_registration', 'mail_list', 'edm', 'label']) {
      const res = await request(`/type/${pageType}`);
      expect(res.status, `/type/${pageType}`).toBe(404);
      const html = await res.text();
      expect(html).not.toContain('Ada Lovelace');
      expect(html).not.toContain('Grace Hopper');
      expect(html).not.toContain('Alan Turing');
    }
  });

  it('lists by tag, hiding tagged private pages', async () => {
    const res = await request('/tag/news');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('href="/hello"');
    expect(html).not.toContain('Ada Lovelace');
  });

  it('404s an unknown tag', async () => {
    expect((await request('/tag/missing')).status).toBe(404);
  });
});

describe('operational endpoints', () => {
  it('serves healthz', async () => {
    const res = await request('/healthz');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  it('serves robots.txt with a sitemap pointer', async () => {
    const html = await (await request('/robots.txt')).text();
    expect(html).toContain('Sitemap:');
  });

  it('serves a sitemap of visible pages only', async () => {
    const xml = await (await request('/sitemap.xml')).text();
    expect(xml).toContain('/hello');
    expect(xml).not.toContain('/future');
    expect(xml).not.toContain('response-9-1234'); // submission rows stay private
    expect(xml).not.toContain('ada-lovelace'); // guest rows stay private
  });

  it('serves the stylesheet as text/css', async () => {
    const res = await request('/assets/site.css');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/css');
  });
});

describe('security posture', () => {
  it('sets strict security headers on content', async () => {
    const res = await request('/hello');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('content-security-policy')).not.toContain('unsafe-inline');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
  });

  it('sets security headers on 404s too', async () => {
    const res = await request('/nope');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('edge-caches content responses', async () => {
    const res = await request('/hello');
    expect(res.headers.get('cache-control')).toContain('s-maxage');
  });

  it('rejects non-GET methods with 405', async () => {
    const res = await request('/hello', 'POST');
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toContain('GET');
  });

  it('is immune to SQL injection in the slug (parameterized)', async () => {
    const res = await request(`/${encodeURIComponent("x'); DROP TABLE live_pages;--")}`);
    expect(res.status).toBe(404);
    // The table must still exist and serve content.
    expect((await request('/hello')).status).toBe(200);
  });
});
