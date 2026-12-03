import { NextResponse } from "next/server";
import { createEmailProvider, renderEmail } from "@/lib/notifications/email";

export const dynamic = "force-dynamic";

// Protected email smoke test. Recipient is required; no secrets are returned.
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}` || request.headers.get("x-cron-secret") === secret;
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { to?: string };
  const to = (body.to ?? "").trim();
  if (!to) return NextResponse.json({ error: "A test recipient `to` is required." }, { status: 400 });

  const provider = createEmailProvider();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  const result = await provider.send({
    to,
    subject: "Pathfinder email smoke test",
    text: renderEmail({ title: "Email smoke test", actionUrl: "/today", appUrl }),
  });

  return NextResponse.json({
    providerName: provider.name,
    ok: result.ok,
    providerMessageId: result.providerMessageId ?? null,
    error: result.error ?? null,
  });
}
