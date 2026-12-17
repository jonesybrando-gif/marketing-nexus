import { apiRoute } from "@/server/api/handler";
import { listClients } from "@/server/api/data";

// Data API: clients this key can read. See docs/data-api.md.
export const dynamic = "force-dynamic";
export const GET = apiRoute((ctx) => listClients(ctx));
