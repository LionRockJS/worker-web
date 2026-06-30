// ============================================================
// Security headers + canonical-host handling for the public site.
// Adapted from worker-cms `src/security/http.ts`, hardened for a
// read-only static-ish surface: no inline script/style is used, so
// the CSP can drop 'unsafe-inline' entirely.
// ============================================================

const SECURITY_HEADERS: Record<string, string> = {
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

// Strict, allowlist-only policy. Everything renders from same-origin assets;
// images may load over https or as data URIs (CMS media / inline thumbnails).
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

/** Wraps a response with the standard security headers (without clobbering any a route set itself). */
export function withSecurityHeaders(response: Response): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!secured.headers.has(name)) secured.headers.set(name, value);
  }
  if (!secured.headers.has('Content-Security-Policy')) {
    secured.headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  }
  return secured;
}

/**
 * 308-redirect off-canonical hostnames to CANONICAL_ORIGIN. Defuses host-header
 * and cache-poisoning tricks and keeps one indexable origin. Localhost is exempt
 * so local dev / tests work unchanged.
 */
export function canonicalHostResponse(request: Request, canonicalOrigin: string): Response | null {
  const url = new URL(request.url);
  if (isLocalHost(url.hostname)) return null;

  let canonical: URL;
  try {
    canonical = new URL(canonicalOrigin);
  } catch {
    return null;
  }
  if (url.origin === canonical.origin) return null;

  const redirectUrl = new URL(url.pathname + url.search, canonical.origin);
  return Response.redirect(redirectUrl.toString(), 308);
}

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}
