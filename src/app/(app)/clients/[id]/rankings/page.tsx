import { redirect } from "next/navigation";
import { requireClientEdit } from "@/server/access";
import { withReportQuery } from "@/lib/client-nav";

export const dynamic = "force-dynamic";

/**
 * Keyword rankings now live in the client's Keyword Rankings tab. This route
 * stays so old links and bookmarks keep working: same access check as before
 * (staff who can edit the client), then the tab with the same date range.
 */
export default async function RankingsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireClientEdit(id);
  redirect(withReportQuery(`/clients/${id}`, { ...sp, tab: "rankings" }));
}
