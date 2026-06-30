-- ============================================================
-- LOCAL COPY of the published-content schema.
--
-- In production this schema is OWNED and migrated by worker-cms
-- (cms/migrations/published/0001_published_schema.sql). worker-web
-- never migrates the shared database; this file exists only to
-- bootstrap `wrangler dev --local` and the test runner.
--
-- live_tags is the one ADDITION over the CMS schema (see README →
-- "Tag metadata"): worker-cms must publish tag slug/name into it for
-- /tag/:slug pages to resolve names. worker-web degrades gracefully
-- (empty results) when the table is missing or unpopulated.
-- ============================================================

CREATE TABLE IF NOT EXISTS live_pages(
    id INTEGER UNIQUE DEFAULT ((( strftime('%s','now') - 1563741060 ) * 100000) + (RANDOM() & 65535)) NOT NULL,
    uuid TEXT UNIQUE DEFAULT (lower(hex( randomblob(4)) || '-' || hex( randomblob(2)) || '-' || '4' || substr( hex( randomblob(2)), 2)
    || '-' || substr('AB89', 1 + (abs(random()) % 4) , 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))) ) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    weight INTEGER DEFAULT 5,
    start DATETIME,
    end DATETIME,
    -- IANA tz name or UTC offset (e.g. 'Asia/Hong_Kong', '+0800') for start/end.
    timezone TEXT,
    page_type TEXT,
    lect TEXT,
    page_id INTEGER,
    creator INTEGER,
    editors TEXT
);

CREATE TABLE IF NOT EXISTS live_page_tags(
    id INTEGER UNIQUE DEFAULT ((( strftime('%s','now') - 1563741060 ) * 100000) + (RANDOM() & 65535)) NOT NULL,
    uuid TEXT UNIQUE DEFAULT (lower(hex( randomblob(4)) || '-' || hex( randomblob(2)) || '-' || '4' || substr( hex( randomblob(2)), 2)
    || '-' || substr('AB89', 1 + (abs(random()) % 4) , 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))) ) NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
    page_id INTEGER,
    tag_id INTEGER NOT NULL,
    weight INTEGER DEFAULT 5,
    FOREIGN KEY (page_id) REFERENCES live_pages(id) ON DELETE CASCADE
);

-- ADDITION (worker-cms must also publish into this) — tag display metadata.
CREATE TABLE IF NOT EXISTS live_tags(
    tag_id INTEGER PRIMARY KEY,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    weight INTEGER DEFAULT 5,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_live_pages_page_type_name ON live_pages(page_type, name);
CREATE INDEX IF NOT EXISTS idx_live_pages_page_type_slug ON live_pages(page_type, slug);
CREATE INDEX IF NOT EXISTS idx_live_pages_slug ON live_pages(slug);
CREATE INDEX IF NOT EXISTS idx_live_page_tags_page_id ON live_page_tags(page_id);
CREATE INDEX IF NOT EXISTS idx_live_page_tags_tag_id ON live_page_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_live_tags_slug ON live_tags(slug);
