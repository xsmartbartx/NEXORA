/**
 * Growth's outgoing email, through Postmark's API (https://postmarkapp.com/developer/api/email-api).
 * Off until both POSTMARK_SERVER_TOKEN and GROWTH_EMAIL_FROM are set.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** `retry` says whether sending the same message again could work. */
export class EmailError extends Error {
  override name = "EmailError";
  constructor(
    readonly code: string,
    readonly retry: boolean,
  ) {
    super(code);
  }
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.POSTMARK_SERVER_TOKEN && process.env.GROWTH_EMAIL_FROM);
}

export async function sendEmail(
  message: EmailMessage,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const token = process.env.POSTMARK_SERVER_TOKEN;
  const from = process.env.GROWTH_EMAIL_FROM;
  if (!token || !from) throw new EmailError("not_configured", true);

  let response: Response;
  try {
    response = await fetchImpl("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": token,
      },
      body: JSON.stringify({
        From: from,
        To: message.to,
        Subject: message.subject,
        TextBody: message.text,
        HtmlBody: message.html,
        MessageStream: "outbound",
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new EmailError("network", true);
  }
  if (response.ok) return;

  // Postmark answers 422 with an ErrorCode when it will not take this message:
  // 406 is an address that bounced or complained, 300 an invalid one. Anything
  // else (a wrong token, an unconfirmed sender, an outage) is ours to fix.
  const body = (await response.json().catch(() => null)) as { ErrorCode?: number } | null;
  const code = body?.ErrorCode ?? response.status;
  throw new EmailError(`postmark_${code}`, code !== 406 && code !== 300);
}
