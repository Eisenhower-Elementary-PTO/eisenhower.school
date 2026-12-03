// A table's `tight` flag removes the gap below it so stacked tables read as
// one block. Boolean only: anything else is dropped on write.
import { describe, expect, it } from "vitest";
import { renderNewsletterBodyHtml, sanitizeNewsletterDoc, NEWSLETTER_WEB_CSS } from "@sd/shared";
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
});
