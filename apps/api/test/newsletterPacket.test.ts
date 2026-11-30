import { describe, expect, it } from "vitest";
import {
  coercePrintRooms,
  MAX_COPIES_PER_ROOM,
  packetStacks,
  packetTotalCopies,
  renderPacketHtml,
} from "@sd/shared";

let n = 0;
const mint = () => `M${++n}`;

describe("coercePrintRooms", () => {
  it("drops blank rows, clamps counts, mints missing/duplicate ids", () => {
    const out = coercePrintRooms(
      {
        rooms: [
          { id: "a", name: "  Gr 2 -   Shrestha ", room: "Rm 12", copies: "24" },
          { id: "a", name: "K AM", room: "", copies: 9999 },
          { name: "", room: "", copies: 5 },
          "junk",
          { name: "Gr 3", copies: -4 },
        ],
        officeCopies: 3.6,
      },
      mint,
    );
    expect(out.rooms.map((r) => [r.name, r.room, r.copies])).toEqual([
      ["Gr 2 - Shrestha", "Rm 12", 24],
      ["K AM", "", MAX_COPIES_PER_ROOM],
      ["Gr 3", "", 0],
    ]);
    expect(new Set(out.rooms.map((r) => r.id)).size).toBe(3);
    expect(out.officeCopies).toBe(4);
  });

  it("answers an empty list for garbage", () => {
    expect(coercePrintRooms(null, mint)).toEqual({ rooms: [], officeCopies: 0 });
    expect(coercePrintRooms("x", mint)).toEqual({ rooms: [], officeCopies: 0 });
  });
});

describe("renderPacketHtml", () => {
  const p = coercePrintRooms(
    {
      rooms: [
        { id: "a", name: "Gr 2 - <b>Shrestha</b>", room: "Rm 12", copies: 3 },
        { id: "b", name: "Skipped", room: "", copies: 0 },
        { id: "c", name: "K", room: "", copies: 1 },
      ],
      officeCopies: 2,
    },
    mint,
  );

  it("puts a divider before each stack and repeats the issue per copy", () => {
    const html = renderPacketHtml("<p>ISSUE</p>", p);
    expect(html.match(/class="pk-divider"/g)).toHaveLength(3);
    expect(html.match(/<p>ISSUE<\/p>/g)).toHaveLength(6);
    expect(packetTotalCopies(p)).toBe(6);
    expect(html.match(/This is the PTO newsletter\./g)).toHaveLength(3);
    // Order: rooms as listed, office last, zero-copy rows skipped.
    expect(packetStacks(p).map((s) => s.title)).toEqual(["Gr 2 - <b>Shrestha</b>", "K", "Front office"]);
    expect(html.indexOf("Front office")).toBeGreaterThan(html.indexOf(">K<"));
    expect(html).not.toContain("Skipped");
  });

  it("escapes member-typed names", () => {
    const html = renderPacketHtml("x", p);
    expect(html).not.toContain("<b>Shrestha</b>");
    expect(html).toContain("&lt;b&gt;Shrestha&lt;/b&gt;");
  });
});
