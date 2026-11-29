// What people see when the AI assistant can't run (brief section 19): one
// plain sentence for everyone; the technical reason only for agency admins
// (in an expandable detail) and in the server log.

export const AI_UNAVAILABLE = "AI insights are currently unavailable.";

export const AI_UNAVAILABLE_DETAIL = "The server has no Anthropic API key. Set ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) in the server environment and redeploy to turn AI on.";
