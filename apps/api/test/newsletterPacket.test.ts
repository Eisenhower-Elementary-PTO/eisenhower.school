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

import { decodePacketLink, encodePacketLink, MAX_PACKET_COPIES } from "@sd/shared";

describe("packet link", () => {
  const list = {
    rooms: [
      { id: "a", name: "Gr 2 - Shrestha", room: "Rm 12", copies: 24 },
      { id: "b", name: "Kindergarten ñ 日本", room: "", copies: 0 },
    ],
    officeCopies: 5,
  };
  it("round-trips (UTF-8, zero rows dropped)", () => {
    const out = decodePacketLink(encodePacketLink(list));
    expect(out?.rooms.map((r) => [r.name, r.room, r.copies])).toEqual([["Gr 2 - Shrestha", "Rm 12", 24]]);
    expect(out?.officeCopies).toBe(5);
  });
  it("refuses junk, empty and oversized packets", () => {
    expect(decodePacketLink(null)).toBeNull();
    expect(decodePacketLink("!!!")).toBeNull();
    expect(decodePacketLink("e30")).toBeNull(); // {} — nothing to print
    expect(decodePacketLink("x".repeat(9000))).toBeNull();
    const big = { rooms: Array.from({ length: 20 }, (_, i) => ({ id: `r${i}`, name: `R${i}`, room: "", copies: 100 })), officeCopies: 0 };
    expect(packetTotalCopies(big)).toBeGreaterThan(MAX_PACKET_COPIES);
    expect(decodePacketLink(encodePacketLink(big))).toBeNull();
  });
});

import { gradeOfRoomName, packetGroups, packetPages, printRoomsFromDirectory } from "@sd/shared";

describe("packetGroups", () => {
  it("reads the grade by shape and cuts three jobs: Pre-K/K/other, 1-2, 3-5", () => {
    expect(gradeOfRoomName("Gr 2 - Shrestha").key).toBe("2");
    expect(gradeOfRoomName("Grade 10 · Juntos · Rm 322").key).toBe("10");
    expect(gradeOfRoomName("Kindergarten AM").key).toBe("K");
    expect(gradeOfRoomName("K - Ruiz").key).toBe("K");
    expect(gradeOfRoomName("Library").key).toBe("~");
    expect(gradeOfRoomName("5-CS - Rebecca Skiba").key).toBe("5");
    expect(gradeOfRoomName("K-J - Juan Guajardo (JuanRo)").key).toBe("K");
    expect(gradeOfRoomName("K-1 LTL - Grace Randall").key).toBe("K");
    expect(gradeOfRoomName("2-5 LTL - Adrienne Johnson").key).toBe("2");
    expect(gradeOfRoomName("Pre-k xx - Ryan Bour").key).toBe("0");
    expect(gradeOfRoomName("Pre-k CS - Erin Forse").key).toBe("0");
    const r = (name: string, copies: number) => ({ id: name, name, room: "", copies });
    const gs = packetGroups({
      rooms: [r("Gr 2 - A", 20), r("Library", 3), r("Kindergarten AM", 10), r("Gr 2 - B", 22), r("Gr 1 - C", 0), r("Gr 4 - D", 24), r("Gr 5 - E", 25)],
      officeCopies: 5,
    });
    // Small enough that everything fits one job; grades stay in order.
    expect(gs.map((g) => [g.label, g.copies])).toEqual([["K / 2nd / 4th / 5th / other", 104]]);
  });

  it("packs grades into jobs of at most 500 pages, never splitting a grade", () => {
    // The real counts: 50 / 111 / 126 / 114 / 104 / 121 / 130 copies.
    const rooms = (name: string, copies: number[]) => copies.map((c, i) => ({ id: `${name}${i}`, name: `${name} - ${i}`, room: "", copies: c }));
    const p = {
      rooms: [
        ...rooms("Pre-K", [20, 17, 13]), ...rooms("K", [26, 27, 26, 16, 16]), ...rooms("Gr 1", [24, 25, 26, 27, 24]),
        ...rooms("Gr 2", [23, 27, 20, 23, 21]), ...rooms("Gr 3", [30, 24, 24, 26]), ...rooms("Gr 4", [20, 22, 18, 18, 22, 21]),
        ...rooms("Gr 5", [20, 24, 20, 21, 24, 21]),
      ],
      officeCopies: 0,
    };
    const gs = packetGroups(p);
    expect(gs.map((g) => g.label)).toEqual(["Pre-K / K", "1st / 2nd", "3rd / 4th", "5th"]);
    for (const g of gs) expect(packetPages(g.packet)).toBeLessThanOrEqual(500);
    expect(gs.reduce((n, g) => n + g.copies, 0)).toBe(756);
  });
});

describe("printRoomsFromDirectory", () => {
  const g = (id: string, name: string) => ({ id, name });
  it("lists the directory's rooms, ordered, with counts by id and nothing else", () => {
    const out = printRoomsFromDirectory(
      [
        g("a", "Grade 2 · Juntos · Pam Shrestha · Rm 322"),
        g("b", "Pre-K · Community School · Erin Forse · Rm 203"),
        g("c", "Kindergarten · XinXing · Donghong Wang · Rm 120"),
        g("d", "Grade 10 · Weird"),
      ],
      { rooms: [{ id: "a", name: "x", room: "", copies: 23 }, { id: "gone", name: "Old", room: "", copies: 9 }], officeCopies: 4 },
    );
    expect(out.rooms.map((r) => [r.id, r.name, r.room, r.copies])).toEqual([
      ["b", "Pre-K - Erin Forse", "Rm 203", 0],
      ["c", "K - Donghong Wang", "Rm 120", 0],
      ["a", "Gr 2 - Pam Shrestha", "Rm 322", 23],
      ["d", "Gr 10 - Weird", "", 0],
    ]);
    expect(out.officeCopies).toBe(0);
    const gs = packetGroups({ rooms: out.rooms.map((r) => ({ ...r, copies: r.copies || 1 })), officeCopies: 0 });
    expect(gs.length).toBeGreaterThan(0);
  });
});
