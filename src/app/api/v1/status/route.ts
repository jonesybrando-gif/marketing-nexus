import { apiRoute } from "@/server/api/handler";
import { status } from "@/server/api/data";

// Data API: sync status and data freshness per account and data source. See docs/data-api.md.
export const dynamic = "force-dynamic";
export const GET = apiRoute((ctx) => status(ctx));
