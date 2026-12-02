// Short links for the printed newsletter's QR codes (invariant 37, migration
// 0048).
//
// Worth defending, in order of what going wrong would cost:
//
//   1. The redirect is not an open redirect: it resolves a code ONLY to a link
//      the published issue carries, however the path is spelled. An unknown
//      key, a draft's code, or a path that merely looks like a url lands on the
//      issue page or the archive — never somewhere the request chose.
//   2. A draft resolves nothing (invariant 10's published gate, in SQL).
//   3. The tally is counts per issue x school-local day x link, bounded: an
//      unrecognised key is counted as the issue, and HEAD counts nothing.
//   4. The code is actually SMALLER — the reason this exists.

import { describe, expect, it, vi } from "vitest";
import {
  issueLinkHrefs,
  parseShortPath,
  renderNewsletterBodyHtml,
  renderNewsletterIssuePageHtml,
  shortIssueCode,
  shortIssueUrl,
  shortLinkKey,
  shortLinkUrl,
  publishedIssueQrSvg,
} from "@sd/shared";
import type { NewsletterBrandingDTO, NewsletterNode } from "@sd/shared";
import { handleShortLink, recordShortScan, resolveShortLink } from "../src/lib/shortLinks.js";

const SLUG = "2099-09-01-back-to-school";
const LONG = "https://docs.google.com/forms/d/e/1FAIpQLSdXyz1234567890abcdefghijklmnop/viewform?usp=sf_link";
const SIGNUP = "https://www.signupgenius.com/go/10C0E4DA9AB2CA0F94-fall";
const FOOTER_LINK = "https://eisenhower.school/privacy";

const link = (text: string, href: string) => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href } }],
});
const DOC = {
  type: "doc",
  content: [
    { type: "paragraph", content: [link("Form", LONG), { type: "text", text: " " }, link("Sign up", SIGNUP)] },
    { type: "paragraph", content: [link("Mail us", "mailto:pto@eisenhower.school")] },
  ],
} as unknown as NewsletterNode;

const NOW = new Date("2026-11-06T03:00:00Z"); // 9 PM Nov 5 in Chicago
const SCHOOL_DAY = "2026-11-05";

function fakeEnv(opts: { publishedAt?: string | null } = {}) {
  const scans = new Map<string, number>();
  const publishedAt = opts.publishedAt === undefined ? "2099-09-01T12:00:00Z" : opts.publishedAt;
  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) {
          args = a;
          return stmt;
        },
        async all() {
          if (sql.includes("FROM newsletter_issue WHERE published_at IS NOT NULL")) {
            return { results: publishedAt ? [{ id: "iss1", slug: SLUG }] : [] };
          }
          throw new Error(`unexpected all(): ${sql}`);
        },
        async first() {
          if (sql.includes("SELECT content_json FROM newsletter_issue")) {
            return { content_json: JSON.stringify(DOC) };
          }
          if (sql.includes("FROM setting")) {
            return { value: JSON.stringify({ footerHtml: `<p><a href="${FOOTER_LINK}">Privacy</a></p>` }) };
          }
          throw new Error(`unexpected first(): ${sql}`);
        },
        async run() {
          if (sql.includes("INSERT INTO newsletter_short_scan")) {
            const key = args.join("|");
            scans.set(key, (scans.get(key) ?? 0) + 1);
            return { meta: { changes: 1 } };
          }
          throw new Error(`unexpected run(): ${sql}`);
        },
      };
      return stmt;
    },
  };
  const env = {
    DB: db,
    NEWSLETTER_URL: "https://newsletter.eisenhower.school",
    SCHOOL_NAME: "Eisenhower Elementary",
    SCHOOL_TIMEZONE: "America/Chicago",
  } as unknown as Parameters<typeof resolveShortLink>[0];
  return { env, scans };
}

const path = (key?: string) => `/${shortIssueCode(SLUG)}${key ? `/${key}` : ""}`;

describe("the codes", () => {
  it("are deterministic, lowercase base32, and parse back case-insensitively", () => {
    expect(shortIssueCode(SLUG)).toMatch(/^[0-9a-hjkmnp-tv-z]{6}$/);
    expect(shortLinkKey(LONG)).toMatch(/^[0-9a-hjkmnp-tv-z]{5}$/);
    expect(shortIssueCode(SLUG)).toBe(shortIssueCode(SLUG));
    expect(parseShortPath(`/${shortIssueCode(SLUG).toUpperCase()}/${shortLinkKey(LONG).toUpperCase()}`)).toEqual({
      code: shortIssueCode(SLUG),
      key: shortLinkKey(LONG),
    });
  });

  it("refuse anything that isn't shaped like one", () => {
    for (const p of ["/", "/abc", "/abcdefg", "/abcdef/abc", "/abcdef/abcde/extra", "/abcdef/https://evil.example"]) {
      expect(parseShortPath(p), p).toBeNull();
    }
  });

  it("leave mailto and already-short urls alone", () => {
    expect(shortLinkUrl(SLUG, "mailto:pto@eisenhower.school")).toBe("mailto:pto@eisenhower.school");
    expect(shortLinkUrl(SLUG, "https://a.io/x")).toBe("https://a.io/x");
    expect(shortLinkUrl(SLUG, LONG)).toBe(`https://go.eisenhower.school/${shortIssueCode(SLUG)}/${shortLinkKey(LONG)}`);
  });
});

describe("issueLinkHrefs", () => {
  it("collects body and footer http(s) links, normalised, and skips mailto", () => {
    const hrefs = issueLinkHrefs(DOC, `<p><a href="${FOOTER_LINK}">Privacy</a></p>`);
    expect(hrefs.sort()).toEqual([FOOTER_LINK, LONG, SIGNUP].sort());
  });
});

describe("resolveShortLink", () => {
  it("sends the issue code to the issue page and counts it as the issue", async () => {
    const { env } = fakeEnv();
    expect(await resolveShortLink(env, path())).toEqual({
      location: `https://newsletter.eisenhower.school/n/${SLUG}`,
      issueId: "iss1",
      linkKey: "issue",
    });
  });

  it("sends a link key to that link, body or footer", async () => {
    const { env } = fakeEnv();
    for (const href of [LONG, SIGNUP, FOOTER_LINK]) {
      expect(await resolveShortLink(env, path(shortLinkKey(href)))).toEqual({
        location: href,
        issueId: "iss1",
        linkKey: shortLinkKey(href),
      });
    }
  });

  it("is not an open redirect: an unknown key lands on the issue page, counted as the issue", async () => {
    const { env } = fakeEnv();
    const res = await resolveShortLink(env, path("zzzzz"));
    expect(res.location).toBe(`https://newsletter.eisenhower.school/n/${SLUG}`);
    expect(res.linkKey).toBe("issue");
  });

  it("never takes a destination from the request", async () => {
    const { env } = fakeEnv();
    for (const p of [`${path()}?to=https://evil.example`, "/https://evil.example", `${path()}/https://evil.example`]) {
      const res = await resolveShortLink(env, p.split("?")[0]!);
      expect(res.location).toMatch(/^https:\/\/newsletter\.eisenhower\.school/);
    }
  });

  it("resolves nothing for a draft or an unknown issue code", async () => {
    const draft = fakeEnv({ publishedAt: null });
    expect(await resolveShortLink(draft.env, path(shortLinkKey(LONG)))).toEqual({
      location: "https://newsletter.eisenhower.school",
      issueId: null,
      linkKey: "issue",
    });
    const { env } = fakeEnv();
    const miss = await resolveShortLink(env, "/abcdef");
    expect(miss.issueId).toBeNull();
  });
});

describe("handleShortLink", () => {
  const go = (env: Parameters<typeof resolveShortLink>[0], method: string, p: string) => {
    const pending: Promise<unknown>[] = [];
    const res = handleShortLink(env, new Request(`https://go.eisenhower.school${p}`, { method }), (x) =>
      pending.push(x),
    );
    return { res, settle: async () => Promise.all(pending) };
  };

  it("302s uncached and counts one scan under the school-local day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    try {
      const { env, scans } = fakeEnv();
      const { res, settle } = go(env, "GET", path(shortLinkKey(SIGNUP)));
      const r = await res;
      await settle();
      expect(r.status).toBe(302);
      expect(r.headers.get("Location")).toBe(SIGNUP);
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      expect([...scans]).toEqual([[`iss1|${SCHOOL_DAY}|${shortLinkKey(SIGNUP)}`, 1]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts nothing for HEAD, and refuses other methods", async () => {
    const { env, scans } = fakeEnv();
    const head = go(env, "HEAD", path(shortLinkKey(SIGNUP)));
    expect((await head.res).status).toBe(302);
    await head.settle();
    expect(scans.size).toBe(0);
    expect((await go(env, "POST", path()).res).status).toBe(405);
  });

  it("records only counts: the tally write binds issue, day and key and nothing else", async () => {
    const { env, scans } = fakeEnv();
    await recordShortScan(env, "iss1", "issue");
    expect([...scans.keys()][0]!.split("|")).toHaveLength(3);
  });
});

describe("the printed code is smaller", () => {
  const size = (svg: string) => Number(/viewBox="-4 -4 (\d+)/.exec(svg)![1]);
  const BRANDING = {
    newsletterTitle: "News",
    accentColor: "#0068A8",
    logoUrl: null,
    footerHtml: "",
    calendarUrl: "",
  } as unknown as NewsletterBrandingDTO;
  const render = (shortSlug: string) =>
    renderNewsletterBodyHtml(DOC, () => [], { mode: "web", shortSlug });

  it("a long form link draws fewer modules as a short link, and mailto is untouched", () => {
    const long = render("");
    const short = render(SLUG);
    const widths = (h: string) => [...h.matchAll(/<svg [^>]*viewBox="-4 -4 (\d+)/g)].map((m) => Number(m[1]));
    const [l1, l2, l3] = widths(long);
    const [s1, s2, s3] = widths(short);
    expect(s1!).toBeLessThan(l1!);
    expect(s2!).toBeLessThanOrEqual(l2!);
    expect(s3).toBe(l3);
  });

  it("the issue code is smaller than the long /n/ url, but only for a matching published slug", () => {
    const url = `https://newsletter.eisenhower.school/n/${SLUG}`;
    expect(size(publishedIssueQrSvg(url, SLUG))).toBeLessThan(size(publishedIssueQrSvg(url)));
    // A slug that doesn't name the url's issue falls back to the long form.
    expect(publishedIssueQrSvg(url, "some-other-issue")).toBe(publishedIssueQrSvg(url));
    expect(shortIssueUrl(SLUG)).toBe(`https://go.eisenhower.school/${shortIssueCode(SLUG)}`);
  });

  it("a page for an unpublished issue keeps the long form", () => {
    const page = (shortSlug: string) =>
      renderNewsletterIssuePageHtml({
        branding: BRANDING,
        title: "T",
        subtitle: null,
        doc: DOC,
        resolveEvents: () => [],
        dateLabel: "",
        isDraft: false,
        archiveHref: "",
        printHref: "",
        issueUrl: "",
        publishedUrl: `https://newsletter.eisenhower.school/n/${SLUG}`,
        shortSlug,
      });
    expect(page("")).not.toBe(page(SLUG));
  });
});
