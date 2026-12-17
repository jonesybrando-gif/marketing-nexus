import { apiRoute } from "@/server/api/handler";
import { pacing } from "@/server/api/data";

// Data API: /clients/{id}/pacing. See docs/data-api.md.
export const dynamic = "force-dynamic";
export const GET = apiRoute<{ id: string }>((ctx, req, { id }) => pacing(ctx, id, req.nextUrl.searchParams));
