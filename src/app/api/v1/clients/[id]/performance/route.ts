import { apiRoute } from "@/server/api/handler";
import { performance } from "@/server/api/data";

// Data API: /clients/{id}/performance. See docs/data-api.md.
export const dynamic = "force-dynamic";
export const GET = apiRoute<{ id: string }>((ctx, req, { id }) => performance(ctx, id, req.nextUrl.searchParams));
