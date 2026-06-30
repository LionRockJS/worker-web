import { describe, expect, it } from 'vitest';
import type { LivePageRow } from '../src/types';
import { parsePagePrint, pageSummary, renderPageMain } from '../src/render/page';
import { escapeHtml, paragraphs } from '../src/render/escape';

function rowWith(lect: unknown, overrides: Partial<LivePageRow> = {}): LivePageRow {
  return {
    id: 1,
    uuid: 'u',
    created_at: '2026-01-01 00:00:00',
    updated_at: '2026-01-01 00:00:00',
    name: 'Title',
    slug: 'title',
    weight: 5,
    start: null,
    end: null,
    timezone: null,
    page_type: 'article',
    lect: JSON.stringify(lect),
    page_id: null,
    creator: null,
    editors: null,
    ...overrides,
  };
}

describe('escapeHtml', () => {
  it('escapes the dangerous characters', () => {
    expect(escapeHtml(`<script>"&'`)).toBe('&lt;script&gt;&quot;&amp;&#39;');
  });
});

describe('paragraphs', () => {
  it('splits blank lines into paragraphs and escapes content', () => {
    expect(paragraphs('a\n\nb <x>')).toBe('<p>a</p><p>b &lt;x&gt;</p>');
  });
});

describe('renderPageMain', () => {
  it('escapes stored content (no raw script survives)', () => {
    const row = rowWith({
      name: { en: 'Hello' },
      body: { en: '<script>alert(1)</script>' },
    }, { name: '<b>Title</b>' });
    const html = renderPageMain(row, parsePagePrint(row, 'en', 'en'));

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    // The row name is the <h1> source and must also be escaped.
    expect(html).toContain('&lt;b&gt;Title&lt;/b&gt;');
  });

  it('renders localized fields and blocks in weight order', () => {
    const row = rowWith({
      name: { en: 'Hello' },
      summary: { en: 'A summary' },
      _blocks: [
        { _type: 'text', _weight: 1, heading: { en: 'Second' } },
        { _type: 'text', _weight: 0, heading: { en: 'First' } },
      ],
    });
    const html = renderPageMain(row, parsePagePrint(row, 'en', 'en'));

    expect(html).toContain('A summary');
    expect(html.indexOf('First')).toBeLessThan(html.indexOf('Second'));
  });
});

describe('pageSummary', () => {
  it('prefers the summary field', () => {
    const row = rowWith({ summary: { en: 'Lead text' }, body: { en: 'Body' } });
    expect(pageSummary(parsePagePrint(row, 'en', 'en'))).toBe('Lead text');
  });
});
