import type { D1Migration } from 'cloudflare:test';
import type { Env as AppEnv } from '../src/types';

declare module 'cloudflare:test' {
  interface ProvidedEnv extends AppEnv {
    TEST_PUBLISHED_MIGRATIONS: D1Migration[];
  }
}

declare module 'cloudflare:workers' {
  interface ProvidedEnv extends AppEnv {
    TEST_PUBLISHED_MIGRATIONS: D1Migration[];
  }
}
