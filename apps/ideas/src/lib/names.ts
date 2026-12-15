// "This seems to name someone" — a nudge, never a block. Spots a title followed
// by a capitalised word. Deliberately not a lookup against the roster: that
// would let anyone test which names are in the directory (invariant 18).
const TITLED = /(?:^|[^\p{L}])(?:Mr|Mrs|Ms|Mx|Miss|Dr|Sr|Sra|Srta|Teacher|Principal|Coach|Macallin)\.?\s+\p{Lu}|[一-鿿](?:老师|校长)/u;

export function seemsToNameSomeone(text: string): boolean {
  return TITLED.test(text);
}
