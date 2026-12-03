import type { ZodType } from "zod";
import type { AiTaskType } from "./types";
import { systemPromptFor } from "./tasks";

export interface AiProvider {
  readonly name: string;
  /** Return raw structured output; caller validates against a schema. */
  complete(task: AiTaskType, context: unknown): Promise<unknown>;
}

/** No provider configured => always defer to deterministic fallback. */
export class NoopAiProvider implements AiProvider {
  readonly name = "noop";
  async complete(): Promise<unknown> {
    throw new Error("no_ai_provider");
  }
}

/**
 * Generic provider-independent HTTP adapter. Posts {task, context, model} and
 * expects structured JSON matching the requested output schema; credentials
 * come from env. Nothing about a specific vendor is hardcoded.
 */
export class HttpAiProvider implements AiProvider {
  readonly name = "http";
  constructor(
    private readonly url: string,
    private readonly apiKey: string | null,
    private readonly model: string | null,
    private readonly timeoutMs = 20_000,
  ) {}

  async complete(task: AiTaskType, context: unknown): Promise<unknown> {
    let lastError: unknown;
    // One retry for transient failures; then caller falls back deterministically.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.requestOnce(task, context);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("AI provider request failed");
  }

  private async requestOnce(task: AiTaskType, context: unknown): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(this.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({ task, context, model: this.model ?? undefined }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`AI provider responded ${response.status}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
}


/**
 * Native Google Gemini adapter (Generative Language API v1beta).
 * Posts a system instruction + JSON-only user payload; parses structured JSON.
 */
export class GeminiAiProvider implements AiProvider {
  readonly name = "gemini";
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl = "https://generativelanguage.googleapis.com",
    private readonly timeoutMs = 20_000,
  ) {}

  async complete(task: AiTaskType, context: unknown): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(
        `${this.baseUrl.replace(/\/$/, "")}/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPromptFor(task) }] },
            contents: [{ role: "user", parts: [{ text: JSON.stringify({ task, context }) }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
          }),
          signal: controller.signal,
        },
      );
      if (!response.ok) throw new Error(`Gemini responded ${response.status}`);
      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("").trim();
      if (!text) throw new Error("Gemini returned empty content");
      return JSON.parse(text);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Native Groq adapter (OpenAI-compatible chat completions). */
export class GroqAiProvider implements AiProvider {
  readonly name = "groq";
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl = "https://api.groq.com/openai/v1",
    private readonly timeoutMs = 20_000,
  ) {}

  async complete(task: AiTaskType, context: unknown): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: "system", content: systemPromptFor(task) },
            { role: "user", content: JSON.stringify({ task, context }) },
          ],
          response_format: { type: "json_object" },
          temperature: 0.2,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Groq responded ${response.status}`);
      const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error("Groq returned empty content");
      return JSON.parse(content);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Try providers in order; first success wins. All failures bubble to caller. */
export class FallbackAiProvider implements AiProvider {
  readonly name = "chain";
  constructor(private readonly providers: AiProvider[]) {}
  async complete(task: AiTaskType, context: unknown): Promise<unknown> {
    let lastError: unknown;
    for (const provider of this.providers) {
      try {
        return await provider.complete(task, context);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("All AI providers failed");
  }
}

function timeoutFrom(env: NodeJS.ProcessEnv): number {
  const n = Number(env.AI_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 20_000;
}

function buildProvider(name: string, env: NodeJS.ProcessEnv, timeoutMs: number): AiProvider | null {
  switch (name.toLowerCase()) {
    case "gemini": {
      const apiKey = env.GEMINI_API_KEY ?? env.AI_API_KEY;
      if (!apiKey) return null;
      const model = env.GEMINI_MODEL ?? env.AI_MODEL ?? "gemini-3.8-flash";
      return new GeminiAiProvider(apiKey, model, env.GEMINI_API_URL ?? "https://generativelanguage.googleapis.com", timeoutMs);
    }
    case "groq": {
      const apiKey = env.GROQ_API_KEY ?? env.AI_API_KEY;
      if (!apiKey) return null;
      const model = env.GROQ_MODEL ?? env.AI_MODEL ?? "llama-3.3-70b-versatile";
      return new GroqAiProvider(apiKey, model, env.GROQ_API_URL ?? "https://api.groq.com/openai/v1", timeoutMs);
    }
    case "http": {
      if (!env.AI_API_URL) return null;
      return new HttpAiProvider(env.AI_API_URL, env.AI_API_KEY ?? null, env.AI_MODEL ?? null, timeoutMs);
    }
    default:
      return null;
  }
}

/**
 * Build a provider-independent chain: primary then fallback(s), e.g.
 * AI_PROVIDER=gemini + AI_FALLBACK_PROVIDER=groq. Unconfigured => noop,
 * which defers to the deterministic human-reviewed fallback.
 */
export function createAiProvider(env: NodeJS.ProcessEnv = process.env): AiProvider {
  const timeoutMs = timeoutFrom(env);
  const chain: AiProvider[] = [];
  const geminiKey = env.GEMINI_API_KEY ?? env.AI_API_KEY;
  const groqKey = env.GROQ_API_KEY ?? env.AI_API_KEY;
  // Explicit selector wins; otherwise auto-detect from provided keys.
  const primaryName = env.AI_PROVIDER ??
    (geminiKey ? "gemini" : groqKey ? "groq" : env.AI_API_URL ? "http" : "");
  // Gemini -> Groq fallback when Groq key present and not already primary.
  const fallbackName = env.AI_FALLBACK_PROVIDER ??
    (primaryName.toLowerCase() !== "groq" && groqKey ? "groq" : "");
  const primary = buildProvider(primaryName, env, timeoutMs);
  if (primary) chain.push(primary);
  const fallback = buildProvider(fallbackName, env, timeoutMs);
  if (fallback) chain.push(fallback);
  if (chain.length === 0) return new NoopAiProvider();
  if (chain.length === 1) return chain[0];
  return new FallbackAiProvider(chain);
}

/**
 * Run a task through the provider; validate output against `schema`; on ANY
 * error or invalid output, run `fallback`. Never trusts provider shape.
 */
export async function runAiTask<T>(input: {
  provider: AiProvider;
  task: AiTaskType;
  context: unknown;
  schema: ZodType<T>;
  fallback: () => T;
}): Promise<{ output: T; source: "ai" | "deterministic_fallback" }> {
  try {
    const raw = await input.provider.complete(input.task, input.context);
    const parsed = input.schema.safeParse(raw);
    if (parsed.success) return { output: parsed.data, source: "ai" };
  } catch {
    // fall through to deterministic fallback
  }
  return { output: input.fallback(), source: "deterministic_fallback" };
}
