import { env } from "cloudflare:workers";
import { authorized, boundedBody, snapshotSchema } from "@/lib/league-publish";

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
  if (!await authorized(request.headers.get("authorization"), env.LEAGUE_PUBLISH_TOKEN)) {
    return json({ error: "unauthorized" }, 401);
  }
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  if (!(request.headers.get("content-type") || "").startsWith("application/json")) {
    return json({ error: "json_required" }, 415);
  }
  let raw: unknown;
  try { raw = JSON.parse(await boundedBody(request)); }
  catch (error) { return json({ error: "invalid_body" }, error instanceof Error && error.message === "too_large" ? 413 : 400); }
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) return json({ error: "invalid_snapshot", fields: parsed.error.issues.map(i => i.path.join(".")).slice(0, 8) }, 400);
  const data = parsed.data;
  if (data.progress.completed_matches > data.progress.total_matches ||
      data.progress.completed_engagements > data.progress.total_engagements ||
      data.matches.some(m => m.red === m.blue || m.played > m.total || m.red_wins + m.blue_wins + m.draws !== m.played)) {
    return json({ error: "invalid_scores" }, 400);
  }
  try {
    // An old or retried upload cannot overwrite a newer checkpoint. Keep the
    // original creation time so resuming an old league cannot displace a new one.
    const result = await env.DB.prepare(
      "INSERT INTO league_snapshots (league_id, revision, created_at, updated_at, payload) VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT(league_id) DO UPDATE SET revision = excluded.revision, updated_at = excluded.updated_at, payload = excluded.payload " +
      "WHERE excluded.revision > league_snapshots.revision"
    ).bind(data.league_id, data.revision, new Date(data.created_at).toISOString(), data.updated_at, JSON.stringify(data)).run();
    return json({ ok: true, updated: result.meta.changes > 0, revision: data.revision });
  } catch { return json({ error: "storage_unavailable" }, 503); }
}
