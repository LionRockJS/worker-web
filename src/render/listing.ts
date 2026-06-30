// Renders listing pages (home, by type, by tag) into the `<main>` body.

import { escapeHtml } from './escape';

export interface ListingItem {
  href: string;
  title: string;
  summary?: string;
}

export interface ListingOptions {
  heading: string;
  intro?: string;
  items: ListingItem[];
  emptyMessage?: string;
}

export function renderListing(options: ListingOptions): string {
  const { heading, intro, items, emptyMessage = 'Nothing has been published here yet.' } = options;

  const body = items.length
    ? `<ul class="listing__items">
        ${items.map(renderItem).join('\n        ')}
      </ul>`
    : `<p class="listing__empty">${escapeHtml(emptyMessage)}</p>`;

  return `      <section class="listing">
        <h1 class="listing__heading">${escapeHtml(heading)}</h1>
        ${intro ? `<p class="listing__intro">${escapeHtml(intro)}</p>` : ''}
        ${body}
      </section>`;
}

function renderItem(item: ListingItem): string {
  const summary = item.summary?.trim()
    ? `<p class="listing__item-summary">${escapeHtml(item.summary.trim())}</p>`
    : '';
  return `<li class="listing__item">
          <a class="listing__item-link" href="${escapeHtml(item.href)}">${escapeHtml(item.title)}</a>
          ${summary}
        </li>`;
}
