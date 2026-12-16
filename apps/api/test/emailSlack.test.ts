import { afterEach, describe, expect, it, vi } from "vitest";
import type { HonoEnv } from "../src/env.js";
import { emailHandler } from "../src/email.js";
import { slackTextOf } from "../src/lib/emailSlack.js";

type Bindings = HonoEnv["Bindings"];

function fakeMessage(headers: Record<string, string> = {}) {
  let rejected: string | null = null;
  const message = {
    from: "sender@example.com",
    to: "Slack@sitemail.eisenhower.school",
    headers: new Headers(headers),
    raw: new Response(
      "From: Sam <sam@example.com>\r\nSubject: Hello\r\n\r\nPing <!channel>\r\n",
    ).body,
    setReject: (r: string) => {
      rejected = r;
    },
  };
  return { message, rejected: () => rejected };
}

const env = { SLACK_EMAIL_WEBHOOK_URL: "https://hooks.example/x" } as Bindings;
const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;
const stubFetch = (status: number) => {
  const f = vi.fn(async (_u: string, _i: RequestInit) => new Response("", { status }));
  vi.stubGlobal("fetch", f);
  return f;
};

afterEach(() => vi.unstubAllGlobals());

describe("slack@ intake", () => {
  it("posts sender, subject and body, escaped", async () => {
    const f = stubFetch(200);
    const { message, rejected } = fakeMessage();
    await emailHandler(message as never, env, ctx);
    const { text } = JSON.parse(f.mock.calls[0]![1].body as string);
    expect(text).toContain("*Hello*");
    expect(text).toContain("Sam &lt;sam@example.com&gt;");
    expect(text).toContain("Ping &lt;!channel&gt;");
    expect(rejected()).toBeNull();
  });

  it("refuses when unconfigured, failed authentication, or Slack refuses", async () => {
    const f = stubFetch(500);
    const unset = fakeMessage();
    await emailHandler(unset.message as never, {} as Bindings, ctx);
    const spoofed = fakeMessage({ "authentication-results": "mx; dmarc=fail" });
    await emailHandler(spoofed.message as never, env, ctx);
    expect(f).not.toHaveBeenCalled();
    const down = fakeMessage();
    await emailHandler(down.message as never, env, ctx);
    for (const m of [unset, spoofed, down]) expect(m.rejected()).not.toBeNull();
  });

  it("reads an HTML-only message, cuts a long one, and names attachments", () => {
    const base = { from: "a@x.com", subject: "", attachments: ["flyer.pdf"] };
    expect(slackTextOf({ ...base, html: "<p>One</p><p>Two</p>" })).toContain("One\nTwo");
    const long = slackTextOf({ ...base, text: "a".repeat(5000) });
    expect(long).toContain("(cut off)");
    expect(long).toContain("Attachments (not posted): flyer.pdf");
  });
});
