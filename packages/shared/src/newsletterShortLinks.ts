// Short links for the printed newsletter's QR codes (invariant 37).
//
// A QR code's size is set by how many characters it encodes. A full event or
// form url makes a dense code that is hard to scan off a folded sheet; a short
// one is a sparse code, and the same short link is how the school counts scans.
//
// Nothing here is STORED. A short link is a pure function of the issue's slug
// and the destination it points at, so the renderer (which runs in the browser,
// in Pages Functions and in the Worker, with no database) can draw one, and the
// redirect (apps/api, lib/shortLinks.ts) can recompute the same codes from the
// published issue. That is also the safety property: the redirect resolves a
// code ONLY to a link that is in the issue, never to a url the request carries,
// so it cannot be used as an open redirect.
//
//   https://go.eisenhower.school/<issue code>          → the issue's /n/:slug page
//   https://go.eisenhower.school/<issue code>/<link key> → one link in that issue
//
// The hash is not a security boundary (a code only ever reaches what the issue
// already publishes), so it is a small synchronous one that behaves identically
// everywhere. Codes are lowercase Crockford base32 and compared case-insensitively.

/** The short-link host. Attached to the API Worker as a custom domain
 *  (apps/api/wrangler.toml), which treats requests for it as redirects before
 *  any other middleware runs. */
export const SHORT_LINK_ORIGIN = "https://go.eisenhower.school";

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

/** Length of the issue code: 30 bits, so two issues colliding is a one-in-a-
 *  billion-ish event per pair. */
export const ISSUE_CODE_LENGTH = 6;
/** Length of a link key: 25 bits, plenty among the dozen links one issue holds. */
export const LINK_KEY_LENGTH = 5;

/** cyrb53: a well-mixed 53-bit string hash in plain integer arithmetic. */
function hash53(str: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

function encodeBase32(n: number, length: number): string {
  let out = "";
  let rest = n;
  for (let i = 0; i < length; i++) {
    out = ALPHABET[rest % 32]! + out;
    rest = Math.floor(rest / 32);
  }
  return out;
}

/** The code standing for an issue, derived from its slug. */
export function shortIssueCode(slug: string): string {
  return encodeBase32(hash53(`issue:${slug}`), ISSUE_CODE_LENGTH);
}

/** The key standing for one destination within an issue. The href is the
 *  renderer's safe href (`safeLinkHref`), exactly as `issueLinkHrefs` collects
 *  it, so both sides hash the same string. */
export function shortLinkKey(href: string): string {
  return encodeBase32(hash53(`link:${href}`), LINK_KEY_LENGTH);
}

/** `https://go.eisenhower.school/<issue code>` for a PUBLISHED issue's slug. */
export function shortIssueUrl(slug: string): string {
  return `${SHORT_LINK_ORIGIN}/${shortIssueCode(slug)}`;
}

/** The short link for one http(s) destination within a PUBLISHED issue, or the
 *  href itself when shortening would not make it shorter (or it is not http(s),
 *  e.g. `mailto:`, which a redirect would only make less reliable). */
export function shortLinkUrl(slug: string, href: string): string {
  if (!/^https?:\/\//i.test(href)) return href;
  const short = `${SHORT_LINK_ORIGIN}/${shortIssueCode(slug)}/${shortLinkKey(href)}`;
  return short.length < href.length ? short : href;
}

/** Whether a request path is a short-link path, and its parts. Case-folded. */
export function parseShortPath(pathname: string): { code: string; key: string | null } | null {
  const m = /^\/([0-9a-z]{6})(?:\/([0-9a-z]{5}))?\/?$/i.exec(pathname);
  if (!m) return null;
  return { code: m[1]!.toLowerCase(), key: m[2] ? m[2].toLowerCase() : null };
}
