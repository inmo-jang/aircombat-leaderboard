import { env } from "cloudflare:workers";
import { putLeaderboard } from "@/lib/leaderboard-upload";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

export async function GET() {
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  try {
    const row = await env.DB.prepare(
      "SELECT payload FROM league_snapshots ORDER BY created_at DESC, league_id DESC LIMIT 1"
    ).first<{ payload: string }>();
    return json(row ? JSON.parse(row.payload) : null);
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }
}

export async function PUT(request: Request) {
  return putLeaderboard(request, env);
}
