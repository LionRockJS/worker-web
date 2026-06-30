// Renders a published page (a LivePageRow whose body is `lect` JSON) into HTML.
// Parsing/flattening is done by the vendored lect reader; this module only maps
// the resulting tokens to markup. Every text value is escaped on output.

import type { LivePageRow } from '../types';
import { lectToPrint, safeParseLect } from '../lect';
import type { PrintItem, PrintLect, PrintToken } from '../lect';
import { escapeHtml, humanizeLabel, paragraphs } from './escape';

/** Fields rendered specially (or sourced from the row) — skipped by the generic walk. */
const SPECIAL_FIELDS = new Set(['name']);

export type PageTemplate = (row: LivePageRow, print: PrintLect) => string;

/**
 * Per-page_type template registry. Add entries here to customize a type's layout;
 * anything not listed falls back to the generic renderer below.
 */
export const pageTemplates: Record<string, PageTemplate> = {};

/** Parse + flatten a page's lect once; pass the result to render/summary helpers. */
export function parsePagePrint(row: LivePageRow, language: string, defaultLanguage: string): PrintLect {
  return lectToPrint(safeParseLect(row.lect), language, defaultLanguage);
}

/** Renders the page into the `<main>` body. */
export function renderPageMain(row: LivePageRow, print: PrintLect): string {
  const template = (row.page_type && pageTemplates[row.page_type]) || renderDefaultPage;
  return template(row, print);
}

/** Plain-text summary for the meta description (summary field, else first body block). */
export function pageSummary(print: PrintLect): string {
  const summary = print.tokens.summary;
  if (typeof summary === 'string' && summary.trim()) return summary.trim();
  const body = print.tokens.body;
  if (typeof body === 'string' && body.trim()) {
    return body.trim().split(/\r?\n/)[0].slice(0, 200);
  }
  return '';
}

function renderDefaultPage(row: LivePageRow, print: PrintLect): string {
  const type = classToken(row.page_type || 'default');
  const blocks = print.blocks.map(renderBlock).join('\n      ');
  return `      <article class="page page--${type}">
        <h1 class="page__title">${escapeHtml(row.name)}</h1>
        ${renderTokens(print.tokens)}
        ${blocks}
      </article>`;
}

function renderBlock(block: PrintLect): string {
  const type = classToken(String(block.raw._type || 'default'));
  const nested = block.blocks.map(renderBlock).join('');
  return `<section class="block block--${type}">${renderTokens(block.tokens)}${nested}</section>`;
}

function renderTokens(tokens: Record<string, PrintToken>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(tokens)) {
    if (key.startsWith('_') || SPECIAL_FIELDS.has(key)) continue;

    if (typeof value === 'string') {
      parts.push(renderStringField(key, value));
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      parts.push(renderStringField(key, String(value)));
    } else if (Array.isArray(value)) {
      parts.push(renderItems(key, value));
    } else if (value && typeof value === 'object') {
      parts.push(renderGroup(key, value as Record<string, unknown>));
    }
  }
  return parts.filter(Boolean).join('\n        ');
}

function renderStringField(key: string, value: string): string {
  const text = value.trim();
  if (!text) return '';
  if (key === 'summary') return `<p class="page__summary">${escapeHtml(text)}</p>`;
  if (key === 'body' || key === 'content') return `<div class="page__body">${paragraphs(text)}</div>`;
  return `<div class="field field--${classToken(key)}"><h2 class="field__label">${escapeHtml(humanizeLabel(key))}</h2><div class="field__value">${paragraphs(text)}</div></div>`;
}

function renderItems(key: string, items: PrintItem[]): string {
  const list = items.map((item) => `<li class="item">${renderTokens(item.tokens)}</li>`).join('');
  if (!list) return '';
  return `<ul class="items items--${classToken(key)}">${list}</ul>`;
}

function renderGroup(key: string, group: Record<string, unknown>): string {
  const inner = Object.entries(group)
    .filter(([childKey, childValue]) => !childKey.startsWith('_') && typeof childValue === 'string' && childValue.trim())
    .map(([childKey, childValue]) => renderStringField(childKey, childValue as string))
    .join('');
  if (!inner) return '';
  return `<div class="group group--${classToken(key)}">${inner}</div>`;
}

/** Sanitizes an arbitrary field key into a safe CSS class suffix. */
function classToken(key: string): string {
  return key.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'x';
}
