// A paragraph's "tight after" flag: a small gap below instead of the full one,
// so a line can sit with the one under it. Boolean on top-level paragraphs
// only, matching the sanitizer (@sd/shared newsletterRender.ts) and the way
// PrintVisibility treats nested blocks.

import { Extension, type Editor } from "@tiptap/core";

export const ParagraphTight = Extension.create({
  name: "paragraphTight",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          tight: {
            default: false,
            parseHTML: (el) => el.classList.contains("nl-p-tight") || el.hasAttribute("data-tight"),
            renderHTML: (attrs) => (attrs.tight === true ? { "data-tight": "1" } : {}),
          },
        },
      },
    ];
  },
});

/** The top-level paragraphs the selection touches, as [pos, node] pairs. */
function selectedParagraphs(editor: Editor) {
  const { from, to } = editor.state.selection;
  const found: { pos: number; tight: boolean }[] = [];
  editor.state.doc.nodesBetween(from, to, (node, pos, parent) => {
    if (parent?.type.name !== "doc") return true;
    if (node.type.name === "paragraph") found.push({ pos, tight: node.attrs.tight === true });
    return false;
  });
  return found;
}

/** True when the selection is on top-level paragraphs and the first is tight. */
export function paragraphIsTight(editor: Editor): boolean {
  return selectedParagraphs(editor)[0]?.tight === true;
}

/** Toolbar "Tight after": flip the flag on the selected paragraph(s). */
export function toggleParagraphTight(editor: Editor): void {
  const found = selectedParagraphs(editor);
  if (found.length === 0) return;
  const next = !found[0]!.tight;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      for (const { pos } of found) {
        const node = tr.doc.nodeAt(pos);
        if (node) tr.setNodeMarkup(pos, undefined, { ...node.attrs, tight: next });
      }
      return true;
    })
    .run();
}
