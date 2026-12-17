import { apiRoute } from "@/server/api/handler";
import { rankings } from "@/server/api/data";

// Data API: /clients/{id}/rankings. See docs/data-api.md.
export const dynamic = "force-dynamic";
export const GET = apiRoute<{ id: string }>((ctx, req, { id }) => rankings(ctx, id, req.nextUrl.searchParams));
