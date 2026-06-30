import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.toml' },
      miniflare: {
        bindings: {
          CANONICAL_ORIGIN: 'https://www.eventuai.com',
          SITE_TITLE: 'Eventuai',
          DEFAULT_LANGUAGE: 'en',
          DEFAULT_TIMEZONE: '+0800',
          CACHE_MAX_AGE: '60',
          CACHE_STALE_WHILE_REVALIDATE: '600',
          // The published schema is owned by worker-cms; we keep a local copy
          // under ./migrations/published purely to seed the test database.
          TEST_PUBLISHED_MIGRATIONS: await readD1Migrations(path.join(rootDir, 'migrations/published')),
        },
      },
    })),
  ],
  test: {
    setupFiles: ['./test/setup.ts'],
  },
});
