// The receipts for anonymous ideas. They live on this device and nowhere else:
// the server holds only a hash, so losing them means losing the ability to
// withdraw, never the anonymity. 
import type { IdeaReceipt } from "@sd/shared";

// Stored per account, so the next person to sign in on a shared computer is not
// shown them.
const key = (userId: string) => `sd_idea_receipts:${userId}`;

export function readReceipts(userId: string): IdeaReceipt[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key(userId)) ?? "[]");
    return Array.isArray(list) ? (list as IdeaReceipt[]) : [];
  } catch {
    return [];
  }
}

function write(userId: string, list: IdeaReceipt[]): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(list.slice(-40)));
  } catch {
    /* private mode — the idea is sent, it just can't be withdrawn from here */
  }
}

export const addReceipt = (userId: string, r: IdeaReceipt) => write(userId, [...readReceipts(userId), r]);
export const dropReceipt = (userId: string, id: string) =>
  write(userId, readReceipts(userId).filter((r) => r.id !== id));
