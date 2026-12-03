/**
 * Response headers for every page and API response, shared by the Node server
 * and the Vercel deployment config so both behave the same.
 *
 * The app loads only its own scripts, styles and API, so the Content Security
 * Policy allows nothing else. React writes inline `style` props through the
 * CSSOM, which CSP does not restrict, so no `'unsafe-inline'` is needed.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Built assets have content hashes in their names, so they never change. */
export const IMMUTABLE_ASSET_CACHE = 'public, max-age=31536000, immutable';
