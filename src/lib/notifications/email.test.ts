import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmailProvider, NoopEmailProvider, renderEmail, ResendEmailProvider } from "./email";

afterEach(() => { vi.restoreAllMocks(); });

describe("ResendEmailProvider", () => {
  it("posts to Resend with bearer key, sender and recipient", async () => {
    const spy = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));
    vi.stubGlobal("fetch", spy);
    const provider = new ResendEmailProvider("KEY", "Pathfinder <noreply@example.com>", "https://resend.test");
    const result = await provider.send({ to: "user@example.com", subject: "Hi", text: "Body" });
    expect(result.ok).toBe(true);
    expect(result.providerMessageId).toBe("msg_1");
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("https://resend.test/emails");
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer KEY");
    const body = JSON.parse(String(init?.body));
    expect(body.from).toBe("Pathfinder <noreply@example.com>");
    expect(body.to).toEqual(["user@example.com"]);
  });

  it("reports failure without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad", { status: 422 })));
    const provider = new ResendEmailProvider("KEY", "a@b.c");
    const result = await provider.send({ to: "x@y.z", subject: "s", text: "t" });
    expect(result.ok).toBe(false);
  });
});

describe("createEmailProvider", () => {
  it("selects resend when configured", () => {
    const p = createEmailProvider({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: "k", EMAIL_FROM: "a@b.c" } as unknown as NodeJS.ProcessEnv);
    expect(p.name).toBe("resend");
  });
  it("noops when unconfigured", () => {
    expect(createEmailProvider({} as unknown as NodeJS.ProcessEnv)).toBeInstanceOf(NoopEmailProvider);
  });
});

describe("renderEmail", () => {
  it("never embeds private content; links to sign-in", () => {
    const text = renderEmail({ title: "Evidence needs improvement", actionUrl: "/learn", appUrl: "https://app.test" });
    expect(text).toContain("Sign in to view details");
    expect(text).toContain("https://app.test/learn");
  });
});
