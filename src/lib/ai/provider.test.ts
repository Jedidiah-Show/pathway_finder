import { afterEach, describe, expect, it, vi } from "vitest";
import { createAiProvider, FallbackAiProvider, GeminiAiProvider, GroqAiProvider, HttpAiProvider, NoopAiProvider } from "./provider";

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
    const spy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", spy);
    const provider = new HttpAiProvider("https://example.test", null, null, 1000);
    await provider.complete("explain_activity", {});
    const init = spy.mock.calls[0][1] as { headers?: Record<string, string> } | undefined;
    expect(init?.headers?.authorization).toBeUndefined();
  });
});

describe("GeminiAiProvider", () => {
  it("posts system instruction + JSON-only payload and parses structured text", async () => {
    const spy = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"explanation":"x","whyItMatters":"y","suggestedFirstStep":"z","acceptanceCriteria":[]}' }] } }] }), { status: 200 }));
    vi.stubGlobal("fetch", spy);
    const provider = new GeminiAiProvider("KEY", "gemini-3.8-flash", "https://gemini.test", 1000);
    const result = await provider.complete("explain_activity", { title: "X" });
    expect((result as { explanation: string }).explanation).toBe("x");
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("https://gemini.test/v1beta/models/gemini-3.8-flash:generateContent");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("KEY");
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.systemInstruction.parts[0].text).toContain("Never mark anything verified");
  });
});

describe("GroqAiProvider", () => {
  it("posts OpenAI-compatible json_object request and parses content", async () => {
    const spy = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ choices: [{ message: { content: '{"steps":["a"]}' } }] }), { status: 200 }));
    vi.stubGlobal("fetch", spy);
    const provider = new GroqAiProvider("KEY", "llama-3.3-70b-versatile", "https://groq.test/openai/v1", 1000);
    const result = await provider.complete("break_down_activity", {});
    expect((result as { steps: string[] }).steps).toEqual(["a"]);
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("https://groq.test/openai/v1/chat/completions");
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer KEY");
    const body = JSON.parse(String(init?.body));
    expect(body.response_format.type).toBe("json_object");
  });
});

describe("FallbackAiProvider + createAiProvider", () => {
  it("falls back to next provider when primary fails", async () => {
    const failing = { name: "x", complete: async () => { throw new Error("no"); } };
    const ok = { name: "y", complete: async () => ({ ok: true }) };
    const chain = new FallbackAiProvider([failing, ok]);
    expect(await chain.complete("explain_activity", {})).toEqual({ ok: true });
  });

  it("builds gemini -> groq chain from env", () => {
    const provider = createAiProvider({
      AI_PROVIDER: "gemini", AI_FALLBACK_PROVIDER: "groq",
      GEMINI_API_KEY: "g", GROQ_API_KEY: "q",
    } as unknown as NodeJS.ProcessEnv);
    expect(provider.name).toBe("chain");
  });

  it("returns noop when nothing configured", () => {
    expect(createAiProvider({} as unknown as NodeJS.ProcessEnv)).toBeInstanceOf(NoopAiProvider);
  });
});

