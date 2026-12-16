// RFC 8058 one-click unsubscribe: the header carries the per-recipient POST
// endpoint, and a message with no token (a test send) or no configured API
// origin carries none — a test must never hold a working opt-out.
import { describe, expect, it } from "vitest";
import type { Env } from "../src/env.js";
import { unsubscribeHeaders } from "../src/lib/newsletter.js";

const env = { API_URL: "https://api.example.test" } as Env;

describe("unsubscribeHeaders", () => {
  it("points at the API's POST route with the one-click marker", () => {
    expect(unsubscribeHeaders(env, "tok123")).toEqual({
      "List-Unsubscribe": "<https://api.example.test/newsletter-public/unsubscribe/tok123>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
  });
  it("is absent for a test send (no token)", () => {
    expect(unsubscribeHeaders(env, null)).toBeUndefined();
  });
  it("is absent when API_URL is unset", () => {
    expect(unsubscribeHeaders({} as Env, "tok123")).toBeUndefined();
  });
});
