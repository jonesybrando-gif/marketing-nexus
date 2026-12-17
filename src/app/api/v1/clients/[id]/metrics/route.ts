import { apiRoute } from "@/server/api/handler";
import { websiteMetrics } from "@/server/api/data";

// Data API: /clients/{id}/metrics. See docs/data-api.md.
export const dynamic = "force-dynamic";
export const GET = apiRoute<{ id: string }>((ctx, req, { id }) => websiteMetrics(ctx, id, req.nextUrl.searchParams));
