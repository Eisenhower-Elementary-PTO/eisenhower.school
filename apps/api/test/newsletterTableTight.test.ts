// A table's `tight` flag removes the gap below it so stacked tables read as
// one block. Boolean only: anything else is dropped on write.
import { describe, expect, it } from "vitest";
import { renderNewsletterBodyHtml, sanitizeNewsletterDoc, NEWSLETTER_PRINT_RULES, NEWSLETTER_WEB_CSS } from "@sd/shared";
import type { NewsletterNode } from "@sd/shared";

const cell: NewsletterNode = {
  type: "tableCell",
  content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }],
};
const table = (attrs?: Record<string, unknown>): NewsletterNode => ({
  type: "table",
  attrs,
  content: [{ type: "tableRow", content: [cell] }],
});
const doc = (...c: NewsletterNode[]): NewsletterNode => ({ type: "doc", content: c });
const render = (d: NewsletterNode, mode: "email" | "web") =>
  renderNewsletterBodyHtml(d, () => [], { mode } as never);

describe("table tight flag", () => {
  it("survives the sanitizer only as boolean true", () => {
    const keep = sanitizeNewsletterDoc(doc(table({ tight: true })))!;
    expect(keep.content![0]!.attrs).toEqual({ tight: true });
    for (const bad of [false, "true", 1, "0 0 99px"]) {
      const out = sanitizeNewsletterDoc(doc(table({ tight: bad })))!;
      expect(out.content![0]!.attrs).toBeUndefined();
    }
  });

  it("drops the bottom margin in email and class-marks it on the web", () => {
    const tight = sanitizeNewsletterDoc(doc(table({ tight: true })))!;
    const plain = sanitizeNewsletterDoc(doc(table()))!;
    expect(render(tight, "email")).toContain("margin:0 0 0px");
    expect(render(plain, "email")).toContain("margin:0 0 16px");
    expect(render(tight, "web")).toContain("nl-table-tight");
    expect(render(plain, "web")).not.toContain("nl-table-tight");
    expect(NEWSLETTER_WEB_CSS).toContain(".nl-table-tight{margin-bottom:0}");
  });

  it("padding keeps only compact|none and restyles every cell", () => {
    for (const bad of ["wide", "0 0 99px", 4, true]) {
      const out = sanitizeNewsletterDoc(doc(table({ padding: bad })))!;
      expect(out.content![0]!.attrs).toBeUndefined();
    }
    const c = sanitizeNewsletterDoc(doc(table({ padding: "compact", tight: true })))!;
    expect(c.content![0]!.attrs).toEqual({ tight: true, padding: "compact" });
    expect(render(c, "email")).toContain("padding:4px 6px");
    expect(render(sanitizeNewsletterDoc(doc(table({ padding: "none" })))!, "email")).toContain("padding:0;");
    expect(render(sanitizeNewsletterDoc(doc(table()))!, "email")).toContain("padding:8px 10px");
    expect(render(c, "web")).toContain("nl-table-pad-compact");
    expect(NEWSLETTER_WEB_CSS).toContain(".nl-table-pad-none .nl-td{padding:0}");
  });

  it("flushLeft is boolean true only and zeroes just the left padding", () => {
    for (const bad of ["true", 1, "0"]) {
      const out = sanitizeNewsletterDoc(doc(table({ flushLeft: bad })))!;
      expect(out.content![0]!.attrs).toBeUndefined();
    }
    const f = sanitizeNewsletterDoc(doc(table({ flushLeft: true })))!;
    expect(f.content![0]!.attrs).toEqual({ flushLeft: true });
    expect(render(f, "email")).toContain("padding:8px 10px 8px 0;");
    const fc = sanitizeNewsletterDoc(doc(table({ flushLeft: true, padding: "compact" })))!;
    expect(render(fc, "email")).toContain("padding:4px 6px 4px 0;");
    expect(render(f, "web")).toContain("nl-table-flush");
    expect(NEWSLETTER_WEB_CSS).toContain(".nl-table-flush .nl-td{padding-left:0}");
  });

  it("pageBreak survives the sanitizer, vanishes from email, ends the page on paper", () => {
    const d = sanitizeNewsletterDoc(doc(
      { type: "paragraph", content: [{ type: "text", text: "a" }] },
      { type: "pageBreak", attrs: { onclick: "x" }, content: [{ type: "text", text: "no" }] } as NewsletterNode,
      { type: "paragraph", content: [{ type: "text", text: "b" }] },
    ))!;
    expect(d.content![1]).toEqual({ type: "pageBreak" });
    expect(render(d, "email")).not.toContain("nl-page-break");
    expect(render(d, "web")).toContain('<div class="nl-page-break"></div>');
    expect(NEWSLETTER_WEB_CSS).toContain(".nl-page-break{display:none}");
    expect(NEWSLETTER_PRINT_RULES).toMatch(/\.nl-page-break\{[^}]*break-after:page/);
  });

  it("paragraph tight: boolean, top-level only, 4px gap", () => {
    const para = (attrs?: Record<string, unknown>): NewsletterNode => ({
      type: "paragraph",
      attrs,
      content: [{ type: "text", text: "When" }],
    });
    const d = sanitizeNewsletterDoc(doc(para({ tight: true }), para({ tight: "yes" }), para()))!;
    expect(d.content![0]!.attrs).toEqual({ tight: true });
    expect(d.content![1]!.attrs).toBeUndefined();
    expect(render(d, "email")).toContain("margin:0 0 4px;");
    expect(render(d, "web")).toContain('class="nl-p nl-p-tight"');
    expect(NEWSLETTER_WEB_CSS).toContain(".nl-p-tight{margin-bottom:4px}");
    const nested = sanitizeNewsletterDoc(doc({
      type: "blockquote",
      content: [para({ tight: true })],
    }))!;
    expect(JSON.stringify(nested)).not.toContain("tight");
  });

  it("links inside table cells get printed codes, in one row under the table, not in a cell", () => {
    const link = (t: string, href: string): NewsletterNode => ({
      type: "text", text: t, marks: [{ type: "link", attrs: { href } }],
    });
    const c = (...inline: NewsletterNode[]): NewsletterNode => ({
      type: "tableCell", content: [{ type: "paragraph", content: inline }],
    });
    const d = sanitizeNewsletterDoc(doc({
      type: "table",
      content: [{ type: "tableRow", content: [
        c(link("a", "https://example.com/a")),
        c(link("b", "https://example.com/b"), link("again", "https://example.com/a")),
      ] }],
    }))!;
    const web = render(d, "web");
    expect(web.match(/class="nl-qr-item"/g)).toHaveLength(2); // one per destination
    expect(web.match(/<sup class="nl-qr-ref">/g)).toHaveLength(3); // every link is numbered
    // One small grid, floated in the rail BESIDE the table (before it).
    expect(web.match(/class="nl-qr-col nl-qr-grid"/g)).toHaveLength(1);
    expect(web.indexOf('class="nl-qr-col nl-qr-grid"')).toBeLessThan(web.indexOf("<table"));
    // Two stacked tables share ONE grid, placed before the first.
    const t2 = sanitizeNewsletterDoc(doc(
      ...[1, 2].map((n) => ({
        type: "table",
        content: [{ type: "tableRow", content: [c(link("l" + n, "https://example.com/t" + n))] }],
      }) as NewsletterNode),
    ))!;
    const w2 = render(t2, "web");
    expect(w2.match(/class="nl-qr-col nl-qr-grid"/g)).toHaveLength(1);
    expect(w2.match(/class="nl-qr-item"/g)).toHaveLength(2);
    expect(w2.indexOf('class="nl-qr-col nl-qr-grid"')).toBeLessThan(w2.indexOf("<table"));
    expect(render(d, "email")).not.toContain("nl-qr");
  });
});
