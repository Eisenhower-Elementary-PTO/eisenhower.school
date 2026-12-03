// A forced page break for printing. A block atom with no attributes: the
// renderer (@sd/shared newsletterRender.ts, case "pageBreak") emits nothing in
// email and a zero-height div on the web page whose print rule ends the page.
// In the composer it shows as a dashed rule labelled as print-only, so the
// author can see where paper will turn over.

import { Node } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: {
      /** Insert a page break at the selection. */
      insertPageBreak: () => ReturnType;
    };
  }
}

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: "div[data-page-break]" }, { tag: "div.nl-page-break" }];
  },
  renderHTML() {
    return ["div", { "data-page-break": "" }];
  },
  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ chain }) =>
          chain().insertContent({ type: this.name }).run(),
    };
  },
});
