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

  it("cuts the district footer however it is wrapped or quoted", () => {
    const footer =
      "This electronic mail transmission may contain private or confidential data and is intended only for the person named. If you are not the intended recipient, you are notified that disclosing, copying, distributing, or taking any action in reliance on the contents of this information is strictly prohibited. If you received this message in error, please notify the sender, and delete it. Hopkins Public Schools reserves the right to monitor and review, without further consent, any messages created, sent, or received on its electronic mail system.";
    const quoted = `> ${footer.replace(/(.{60}\S*) /g, "$1\r\n> ")}`;
    const base = { from: "a@x.com", subject: "s", attachments: [] };
    for (const mail of [
      { text: `Hi\n\n${footer}\n\nReply\n${quoted}` },
      { html: `<p>Hi</p><div>${footer.replace("intended only", "intended<br>only")}</div><p>Reply</p>` },
    ]) {
      const out = slackTextOf({ ...base, ...mail });
      expect(out).toContain("Hi");
      expect(out).toContain("Reply");
      expect(out).not.toMatch(/electronic|Hopkins|prohibited/);
    }
  });

  it("reads an HTML-only message, cuts a long one, and names attachments", () => {
    const base = { from: "a@x.com", subject: "", attachments: ["flyer.pdf"] };
    expect(slackTextOf({ ...base, html: "<p>One</p><p>Two</p>" })).toContain("One\nTwo");
    const long = slackTextOf({ ...base, text: "a".repeat(5000) });
    expect(long).toContain("(cut off)");
    expect(long).toContain("Attachments (not posted): flyer.pdf");
  });
});
