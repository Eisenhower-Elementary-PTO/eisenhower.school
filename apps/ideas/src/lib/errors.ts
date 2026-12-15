// The API's error codes, in the reader's language.
import type { Strings } from "@sd/shared";
import { ApiError } from "./api.js";

const KEYS: Record<string, keyof Strings> = {
  daily_limit: "ideasDailyLimit",
  queue_full: "ideasQueueFull",
  slow_down: "ideasSlowDown",
  round_closed: "ideasRoundClosed",
  name_required: "ideasNeedName",
};

export function errorKey(err: unknown): keyof Strings {
  const code = err instanceof ApiError ? (err.body as { error?: string } | null)?.error : undefined;
  return (code && KEYS[code]) || "ideasError";
}
