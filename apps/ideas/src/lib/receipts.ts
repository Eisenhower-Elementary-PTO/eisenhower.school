// The receipts for anonymous ideas. They live on this device and nowhere else:
// the server holds only a hash, so losing them means losing the ability to
// withdraw, never the anonymity. Keyed by nothing that names the account.
import type { IdeaReceipt } from "@sd/shared";

const KEY = "sd_idea_receipts";

export function readReceipts(): IdeaReceipt[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? (list as IdeaReceipt[]) : [];
  } catch {
    return [];
  }
}

function write(list: IdeaReceipt[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-40)));
  } catch {
    /* private mode — the idea is sent, it just can't be withdrawn from here */
  }
}

export const addReceipt = (r: IdeaReceipt) => write([...readReceipts(), r]);
export const dropReceipt = (id: string) => write(readReceipts().filter((r) => r.id !== id));
