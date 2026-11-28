/**
 * Turns the stored error of a failed send (from Resend or the SMTP server)
 * into a short, plain-language reason and what to do about it.
 */
export function emailFailureReason(error: string | null | undefined): string {
  const e = (error ?? "").toLowerCase();
  if (!e.trim()) return "The email provider didn't say why.";
  const has = (...words: string[]) => words.some((w) => e.includes(w));

  if (has("domain is not verified", "domain not verified", "verify a domain", "not verified")) return "Your sending domain isn't verified with the email provider. Verify it, or change EMAIL_FROM to an address on a verified domain.";
  if (/resend 40[13]\b/.test(e) || has("api key is invalid", "invalid api key", "missing api key", "unauthorized")) return "The email provider rejected the API key. Check RESEND_API_KEY.";
  if (has("eauth", "535", "authentication failed", "invalid login", "username and password not accepted")) return "The mail server rejected the username or password in SMTP_URL.";
  if (/resend 429\b/.test(e) || has("rate limit", "too many requests", "421")) return "The email provider is limiting how fast you can send. It usually clears on its own; try again later.";
  if (has("550", "553", "mailbox unavailable", "user unknown", "no such user", "recipient address rejected", "does not exist", "invalid recipient", "invalid `to`", "invalid to field")) return "The recipient's address was rejected. Check that it's spelled correctly and still in use.";
  if (has("552", "message size", "too large", "attachment")) return "The email was too large to send (usually a big attachment).";
  if (has("spam", "blocked", "blacklist", "blocklist", "554", "policy")) return "The receiving server blocked the email as spam or by policy.";
  if (has("econnrefused", "enotfound", "eai_again", "getaddrinfo", "ehostunreach", "econnreset", "socket", "fetch failed")) return "Couldn't connect to the mail server. Check the host and port in SMTP_URL, or that the provider is up.";
  if (has("timeout", "timed out", "etimedout", "aborted")) return "The mail server took too long to answer. It's often temporary; the next email may go through.";
  if (/resend 5\d\d\b/.test(e) || has("internal server error", "service unavailable", "bad gateway")) return "The email provider had a temporary problem on its side.";
  if (/resend 422\b/.test(e) || has("validation", "invalid from", "from address")) return "The email provider rejected the message details, often the From address in EMAIL_FROM.";
  return "The email provider returned an error. See the details for the exact message.";
}

export const EMAIL_KIND_LABEL: Record<string, string> = {
  invite: "Invitation",
  password_reset: "Password reset",
  alert: "Alert",
  daily_summary: "Daily summary",
  client_email: "Client email",
  scheduled_report: "Scheduled report",
  note_mention: "Note mention",
  lead: "Lead",
};

export const kindLabel = (k: string) => EMAIL_KIND_LABEL[k] ?? k.replace(/_/g, " ");
