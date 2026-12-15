// Thin fetch client, the same shape as every sibling app's, against the one API.
// Everything but `publicBoard` needs a session.
import type {
  IdeaAccessDTO,
  IdeaBoardDTO,
  IdeaDTO,
  IdeaReceipt,
  IdeaStatus,
  Locale,
  MeDTO,
  PublicIdeaBoardDTO,
  PlatformAppKey,
  PlatformOrigins,
} from "@sd/shared";

export const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8787";
export const DIRECTORY_URL = import.meta.env.VITE_DIRECTORY_URL ?? "http://localhost:5173";

/** Null: Ideas is not in the platform switcher until it is announced. */
export const CURRENT_APP: PlatformAppKey | null = null;
export const PLATFORM_ORIGINS: PlatformOrigins = {
  directory: DIRECTORY_URL,
  calendar: import.meta.env.VITE_CALENDAR_URL ?? "http://localhost:5174",
  newsletter: import.meta.env.VITE_NEWSLETTER_URL ?? "http://localhost:5175",
  lostandfound: import.meta.env.VITE_LOSTFOUND_URL ?? "http://localhost:5179",
  pto: import.meta.env.VITE_PTO_URL ?? "http://localhost:5178",
};

export class ApiError extends Error {
  constructor(public status: number, public body: unknown) {
    super(`API ${status}`);
  }
}

export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.body && typeof err.body === "object") {
    const msg = (err.body as { message?: unknown }).message;
    if (typeof msg === "string" && msg) return msg;
  }
  return fallback;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  if (method !== "GET" && navigator.onLine === false) throw new ApiError(0, { error: "offline" });
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await res.json() : await res.text();
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

/** Writes always carry a JSON body: the API refuses one a cross-site form
 *  could send. */
const send = (method: string, body: unknown = {}) => ({ method, body: JSON.stringify(body) }) satisfies RequestInit;
const enc = encodeURIComponent;

export const api = {
  authStart: (email: string) =>
    request<{ ok: true }>("/auth/start", send("POST", { email, returnTo: window.location.origin })),
  signout: () => request<{ ok: true }>("/auth/signout", { method: "POST" }),
  me: () => request<MeDTO>("/me"),
  setLocale: (locale: Locale) => request<{ ok: true }>("/me/locale", send("PUT", { locale })),
  stopMasquerade: () => request<{ ok: true }>("/admin/masquerade/stop", { method: "POST" }),

  publicBoard: () => request<PublicIdeaBoardDTO>("/ideas-public/board"),
  setPublic: (id: string, on: boolean) =>
    request<{ ok: true }>(`/ideas/${enc(id)}/public`, send("POST", { public: on })),

  access: () => request<IdeaAccessDTO>("/ideas/access"),
  board: () => request<IdeaBoardDTO>("/ideas/board"),
  post: (body: { body: string; roundId: string | null; anonymous: boolean; signAs: string | null }) =>
    request<{ id: string; status: IdeaStatus; receipt: string | null }>("/ideas", send("POST", body)),
  mine: (receipts: IdeaReceipt[]) => request<{ ideas: IdeaDTO[] }>("/ideas/mine", send("POST", { receipts })),
  withdraw: (id: string, receipt?: string) => request<{ ok: true }>(`/ideas/${enc(id)}`, send("DELETE", { receipt })),
  vote: (id: string, on: boolean) => request<{ ok: true }>(`/ideas/${enc(id)}/vote`, send(on ? "PUT" : "DELETE")),

  queue: () => request<{ ideas: IdeaDTO[] }>("/ideas/queue"),
  approve: (id: string) => request<{ ok: true }>(`/ideas/${enc(id)}/approve`, send("POST")),
  hide: (id: string, reason: string) => request<{ ok: true }>(`/ideas/${enc(id)}/hide`, send("POST", { reason })),
  restore: (id: string) => request<{ ok: true }>(`/ideas/${enc(id)}/restore`, send("POST")),
  release: () => request<{ ok: true; count: number }>("/ideas/release", send("POST")),
  startRound: (question: string, closesOn: string) =>
    request<{ id: string }>("/ideas/rounds", send("POST", { question, closesOn })),
  setRoundClose: (id: string, closesOn: string) =>
    request<{ ok: true }>(`/ideas/rounds/${enc(id)}`, send("PATCH", { closesOn })),

  groups: () => request<{ groups: { id: string; name: string; memberCount: number }[] }>("/ideas/groups"),
  setGroups: (body: { moderatorGroupId?: string | null; staffGroupId?: string | null }) =>
    request<IdeaAccessDTO>("/ideas/settings", send("PUT", body)),
};
