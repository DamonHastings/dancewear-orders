import "server-only";
import { config } from "./config";

export type Attachment = { filename: string; content: string /* utf-8 text */ };

/**
 * Send one email via Resend. Without RESEND_API_KEY/EMAIL_FROM it logs the
 * message instead (so sign-in links work in local dev). Never throws.
 */
export async function sendEmail(msg: { to: string | string[]; subject: string; text: string; html: string; attachments?: Attachment[]; replyTo?: string }): Promise<boolean> {
  if (!config.resendApiKey || !config.emailFrom) {
    console.info(`[email not configured] to=${[msg.to].flat().join(",")} subject="${msg.subject}"\n${msg.text}`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: config.emailFrom,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
        ...(msg.replyTo || config.emailReplyTo ? { reply_to: msg.replyTo || config.emailReplyTo } : {}),
        ...(msg.attachments?.length
          ? { attachments: msg.attachments.map((a) => ({ filename: a.filename, content: Buffer.from(a.content, "utf8").toString("base64") })) }
          : {}),
      }),
    });
    if (!res.ok) console.error("email failed", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error("email failed", e);
    return false;
  }
}

export function emailConfigured(): boolean {
  return Boolean(config.resendApiKey && config.emailFrom);
}
