import type { ZodType } from "zod";
import type { AiTaskType } from "./types";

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

export function createAiProvider(env: NodeJS.ProcessEnv = process.env): AiProvider {
  const provider = (env.AI_PROVIDER ?? "").toLowerCase();
  if (provider === "http" && env.AI_API_URL) {
    const timeoutMs = Number(env.AI_TIMEOUT_MS);
    return new HttpAiProvider(env.AI_API_URL, env.AI_API_KEY ?? null, env.AI_MODEL ?? null, Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 20_000);
  }
  return new NoopAiProvider();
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
