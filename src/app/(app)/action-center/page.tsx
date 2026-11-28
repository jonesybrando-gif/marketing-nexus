import { redirect } from "next/navigation";

// The Action Center lives at /insights (kept so existing links, emails and Slack posts work).
// /action-center is an alias that keeps any filters in the query string.
export default async function ActionCenterRedirect({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
  redirect(`/insights${q.size ? `?${q}` : ""}`);
}
