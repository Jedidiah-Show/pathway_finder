import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpAiProvider } from "./provider";

afterEach(() => { vi.restoreAllMocks(); });

describe("HttpAiProvider", () => {
  it("retries once on transient failure then succeeds", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("network");
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    const provider = new HttpAiProvider("https://example.test", null, null, 1000);
    const result = await provider.complete("explain_activity", {});
    expect(result).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it("throws after retry so caller can fall back", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    const provider = new HttpAiProvider("https://example.test", null, null, 1000);
    await expect(provider.complete("explain_activity", {})).rejects.toThrow();
  });

  it("sends no credentials when none configured", async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", spy);
    const provider = new HttpAiProvider("https://example.test", null, null, 1000);
    await provider.complete("explain_activity", {});
    const init = spy.mock.calls[0][1] as { headers: Record<string, string> };
    expect(init.headers.authorization).toBeUndefined();
  });
});
