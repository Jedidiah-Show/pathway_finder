/** Vendor-independent email adapter. Credentials come from env, never code. */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSendResult {
  ok: boolean;
  providerMessageId?: string;
  error?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/** Default no-op provider: in-app notifications are unaffected. */
export class NoopEmailProvider implements EmailProvider {
  readonly name = "noop";
  async send(): Promise<EmailSendResult> {
    return { ok: true, providerMessageId: undefined };
  }
}

/**
 * Generic HTTP webhook provider (e.g. a small internal relay). POSTs JSON.
 * Vendor binding stays out of business logic; provider chosen by env.
 */
export class WebhookEmailProvider implements EmailProvider {
  readonly name = "webhook";
  constructor(
    private readonly url: string,
    private readonly token: string | null,
    private readonly sender: string,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    try {
      const response = await fetch(this.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        },
        body: JSON.stringify({ sender: this.sender, ...message }),
      });
      if (!response.ok) {
        return { ok: false, error: `Email webhook responded ${response.status}` };
      }
      const data = (await response.json().catch(() => ({}))) as { id?: string };
      return { ok: true, providerMessageId: data.id };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Email send failed" };
    }
  }
}

/** Native Resend adapter (https://resend.com). API key from env. */
export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";
  constructor(
    private readonly apiKey: string,
    private readonly sender: string,
    private readonly baseUrl = "https://api.resend.com",
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    try {
      const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/emails`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          from: this.sender,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
        }),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        return { ok: false, error: `Resend responded ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}` };
      }
      const data = (await response.json().catch(() => ({}))) as { id?: string };
      return { ok: true, providerMessageId: data.id };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Email send failed" };
    }
  }
}

export function createEmailProvider(env: NodeJS.ProcessEnv = process.env): EmailProvider {
  const provider = (env.EMAIL_PROVIDER ?? (env.RESEND_API_KEY ?? env.EMAIL_API_KEY ? "resend" : "")).toLowerCase();
  const sender = env.EMAIL_FROM ?? "Pathfinder <notifications@pathfinder.local>";
  if (provider === "resend" && (env.RESEND_API_KEY ?? env.EMAIL_API_KEY)) {
    return new ResendEmailProvider(env.RESEND_API_KEY ?? env.EMAIL_API_KEY!, sender, env.RESEND_API_URL ?? "https://api.resend.com");
  }
  if (provider === "webhook" && env.EMAIL_WEBHOOK_URL) {
    return new WebhookEmailProvider(env.EMAIL_WEBHOOK_URL, env.EMAIL_WEBHOOK_TOKEN ?? null, sender);
  }
  // Unconfigured: never block in-app notifications; email simply no-ops.
  return new NoopEmailProvider();
}

/** Email previews never include private evidence or review contents. */
export function renderEmail(input: { title: string; actionUrl: string | null; appUrl: string }): EmailMessage["text"] {
  const link = input.actionUrl ? `\n\nOpen Pathfinder: ${input.appUrl}${input.actionUrl}` : `\n\nOpen Pathfinder: ${input.appUrl}`;
  return `${input.title}\n\nYou have an update in Pathfinder. Sign in to view details.${link}`;
}
