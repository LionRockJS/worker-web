// ============================================================
// VENDORED, READ-ONLY subset of worker-cms `src/utils/lect.ts`.
//
// `lect` is the CMS page-body format (stored as JSON in the
// live_pages.lect TEXT column). These pure functions parse and
// flatten it for display — no Worker runtime deps, and crucially
// NO blueprint is needed at read time, so the public site never
// touches the CMS admin DB.
//
// Only the read path is copied (parse → normalize → print →
// accessors). The editor-side functions (postToLect / blueprint*
// / merge*) are intentionally omitted. Keep this in sync with the
// source until a shared @lionrock/lect package is extracted.
// ============================================================

export type LectScalar = string | number | boolean | null;
export type LectLanguageMap = Record<string, LectScalar>;
export type LectValue = LectScalar | LectLanguageMap | Lect | LectItem[] | Lect[];

export interface Lect {
  [key: string]: LectValue | undefined;
  _type?: string;
  _name?: LectScalar;
  _id?: string;
  _weight?: LectScalar;
  _pointers?: Record<string, LectScalar>;
  _blocks?: Lect[];
  _tags?: Lect[];
}

export type LectItem = Lect;

export type PrintToken = LectScalar | Record<string, unknown> | PrintItem[];

export interface PrintItem {
  tokens: Record<string, PrintToken>;
  raw: LectItem;
  _key: number;
  _weight: number;
}

export interface PrintLect {
  tokens: Record<string, PrintToken>;
  blocks: PrintLect[];
  raw: Lect;
}

interface LegacyStructuredLike {
  attributes?: Record<string, unknown>;
  pointers?: Record<string, unknown>;
  values?: Record<string, Record<string, unknown>>;
  items?: Record<string, LegacyStructuredLike[]>;
  blocks?: LegacyStructuredLike[];
  tags?: LegacyStructuredLike[];
}

export function defaultLect(): Lect {
  return {};
}

export function safeParseLect(value: string | null | undefined): Lect {
  if (!value) return defaultLect();
  try {
    return normalizeLect(JSON.parse(value));
  } catch {
    return defaultLect();
  }
}

export function normalizeLect(value: unknown): Lect {
  if (isLegacyStructuredLike(value)) return legacyStructuredToLect(value);
  if (!isPlainObject(value)) return defaultLect();
  return normalizePlainLect(value);
}

export function lectToPrint(
  lect: Lect,
  language: string,
  defaultLanguage: string,
): PrintLect {
  const normalized = normalizeLect(lect);
  return {
    tokens: lectTokens(normalized, language, defaultLanguage),
    blocks: sortByWeight(getLectBlocks(normalized)).map((block) => lectToPrint(block, language, defaultLanguage)),
    raw: normalized,
  };
}

export function getLectScalar(lect: Lect, rawName: string): string {
  const value = getPathValue(lect, fieldPath(rawName));
  // A scalar field can hold a localized record when the stored lect drifted from
  // the blueprint (e.g. a page saved with a localized `name` is later viewed under
  // a blueprint that declares `@name`). Coerce to the first language value so the
  // field renders its text instead of "[object Object]".
  if (isScalarRecord(value)) {
    const values = Object.values(value);
    return values.length ? scalarToString(values[0]) : '';
  }
  return scalarToString(value);
}

export function getLectPointer(lect: Lect, rawName: string): string {
  return scalarToString(lect._pointers?.[rawName] ?? '');
}

export function getLectLocalizedValue(
  lect: Lect,
  rawName: string,
  language: string,
  defaultLanguage?: string,
): string {
  const value = getPathValue(lect, fieldPath(rawName));
  if (isScalar(value)) return scalarToString(value);
  if (isScalarRecord(value)) {
    return scalarToString(value[language] ?? (defaultLanguage ? value[defaultLanguage] : undefined) ?? '');
  }
  return '';
}

export function getLectItems(lect: Lect, name: string): LectItem[] {
  const value = lect[name];
  return Array.isArray(value) ? value.filter(isPlainObject).map((item) => normalizePlainLect(item)) : [];
}

export function getLectBlocks(lect: Lect): Lect[] {
  return Array.isArray(lect._blocks) ? lect._blocks.map((block) => normalizeLect(block)) : [];
}

function legacyStructuredToLect(value: LegacyStructuredLike): Lect {
  const lect = defaultLect();

  for (const [key, entry] of Object.entries(value.attributes ?? {})) {
    setScalarPath(lect, key, unknownToScalar(entry));
  }

  const pointers = normalizeScalarRecord(value.pointers);
  if (Object.keys(pointers).length) lect._pointers = pointers;

  for (const [language, values] of Object.entries(value.values ?? {})) {
    for (const [key, entry] of Object.entries(values ?? {})) {
      setLocalizedValue(lect, key, language, unknownToScalar(entry));
    }
  }

  for (const [key, items] of Object.entries(value.items ?? {})) {
    lect[key] = Array.isArray(items) ? items.map((item) => legacyStructuredToLect(item)) : [];
  }

  if (Array.isArray(value.blocks) && value.blocks.length) {
    lect._blocks = value.blocks.map((block, index) => normalizeBlockLect(legacyStructuredToLect(block), index));
  }
  if (Array.isArray(value.tags)) lect._tags = value.tags.map((tag) => legacyStructuredToLect(tag));

  return lect;
}

function normalizePlainLect(value: Record<string, unknown>): Lect {
  const lect: Lect = {};

  for (const [key, entry] of Object.entries(value)) {
    if (key === '_pointers') {
      const pointers = normalizeScalarRecord(entry);
      if (Object.keys(pointers).length) lect._pointers = pointers;
      continue;
    }

    if (key === '_blocks') {
      const blocks = Array.isArray(entry) ? entry.map((block, index) => normalizeBlockLect(block, index)) : [];
      if (blocks.length) lect._blocks = blocks;
      continue;
    }

    if (key === '_tags') {
      lect._tags = Array.isArray(entry) ? entry.map((tag) => normalizeLect(tag)) : [];
      continue;
    }

    if (isScalar(entry)) {
      lect[key] = entry;
      continue;
    }

    if (Array.isArray(entry)) {
      lect[key] = entry.filter(isPlainObject).map((item) => normalizePlainLect(item));
      continue;
    }

    if (isScalarRecord(entry)) {
      lect[key] = normalizeScalarRecord(entry);
      continue;
    }

    if (isPlainObject(entry)) {
      lect[key] = normalizePlainLect(entry);
    }
  }

  return lect;
}

function lectTokens(lect: Lect, language: string, defaultLanguage: string): Record<string, PrintToken> {
  const tokens: Record<string, PrintToken> = {};

  for (const [key, value] of Object.entries(lect)) {
    if (key === '_blocks' || key === '_tags') continue;

    if (key === '_pointers') {
      Object.assign(tokens, value);
      continue;
    }

    if (Array.isArray(value)) {
      tokens[key] = sortByWeight(value.filter(isPlainObject).map((item) => normalizePlainLect(item)))
        .map((item, index) => ({
          tokens: lectTokens(item, language, defaultLanguage),
          raw: item,
          _key: index,
          _weight: weightOf(item),
        }));
      continue;
    }

    if (isScalar(value)) {
      tokens[key] = value;
      continue;
    }

    if (isScalarRecord(value)) {
      tokens[key] = value[language] ?? value[defaultLanguage] ?? '';
      continue;
    }

    if (isPlainObject(value)) {
      tokens[key] = localizedObject(value, language, defaultLanguage);
    }
  }

  return tokens;
}

function localizedObject(value: Record<string, unknown>, language: string, defaultLanguage: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (isScalar(entry)) {
      result[key] = entry;
    } else if (isScalarRecord(entry)) {
      result[key] = entry[language] ?? entry[defaultLanguage] ?? '';
    } else if (Array.isArray(entry)) {
      result[key] = sortByWeight(entry.filter(isPlainObject).map((item) => normalizePlainLect(item)))
        .map((item, index) => ({
          tokens: lectTokens(item, language, defaultLanguage),
          raw: item,
          _key: index,
          _weight: weightOf(item),
        }));
    } else if (isPlainObject(entry)) {
      result[key] = localizedObject(entry, language, defaultLanguage);
    }
  }
  return result;
}

function normalizeBlockLect(value: unknown, fallbackWeight: number): Lect {
  const block = normalizeLect(value);
  const type = String(block._type || 'default');
  block._type = type;
  block._name = block._name ?? '';
  block._weight = block._weight ?? fallbackWeight;
  return block;
}

function setLocalizedValue(lect: Lect, rawName: string, language: string, value: LectScalar): void {
  const path = fieldPath(rawName);
  const parent = ensurePathParent(lect, path);
  const key = path[path.length - 1];
  const current = parent[key];
  const map = isScalarRecord(current) ? normalizeScalarRecord(current) : {};
  map[language] = value;
  parent[key] = map;
}

function setScalarPath(lect: Lect, rawName: string, value: LectScalar): void {
  const path = fieldPath(rawName);
  const parent = ensurePathParent(lect, path);
  parent[path[path.length - 1]] = value;
}

function getPathValue(lect: Lect, path: string[]): LectValue | undefined {
  let current: LectValue | undefined = lect;
  for (const key of path) {
    if (!isPlainObject(current)) return undefined;
    current = current[key] as LectValue | undefined;
  }
  return current;
}

function ensurePathParent(lect: Lect, path: string[]): Lect {
  let current = lect;
  for (const key of path.slice(0, -1)) {
    const next = current[key];
    if (!isPlainObject(next) || Array.isArray(next)) {
      current[key] = {};
    }
    current = current[key] as Lect;
  }
  return current;
}

function fieldPath(raw: string): string[] {
  return raw.split('__').filter(Boolean);
}

function unknownToScalar(value: unknown): LectScalar {
  if (isScalar(value)) return value;
  return String(value ?? '');
}

function normalizeScalarRecord(value: unknown): Record<string, LectScalar> {
  if (!isPlainObject(value)) return {};
  const result: Record<string, LectScalar> = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = unknownToScalar(item);
  }
  return result;
}

function scalarToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  // Never stringify objects/arrays into "[object Object]"; callers that can hold a
  // structured value (e.g. getLectScalar) unwrap it first, so anything left here
  // that is non-scalar has no meaningful text form.
  if (typeof value === 'object') return '';
  return String(value);
}

function isLegacyStructuredLike(value: unknown): value is LegacyStructuredLike {
  return isPlainObject(value)
    && ('attributes' in value || 'pointers' in value || 'values' in value || 'blocks' in value || 'tags' in value);
}

function isScalar(value: unknown): value is LectScalar {
  return value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function isScalarRecord(value: unknown): value is Record<string, LectScalar> {
  return isPlainObject(value) && Object.values(value).every(isScalar);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function sortByWeight<T extends Lect>(items: T[]): T[] {
  return [...items].sort((left, right) => weightOf(left) - weightOf(right));
}

function weightOf(item: Lect): number {
  const weight = Number(item._weight ?? 0);
  return Number.isFinite(weight) ? weight : 0;
}
