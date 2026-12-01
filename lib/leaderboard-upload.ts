import { authorized, boundedBody, consistentSnapshot, snapshotSchema } from "./league-publish.ts";

type UploadBindings = { DB?: Pick<D1Database, "prepare">; LEAGUE_PUBLISH_TOKEN?: string };
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

// The route supplies the real Cloudflare bindings; tests exercise this same
// request handler with a small D1 adapter, without loading a Worker runtime.
export async function putLeaderboard(request: Request, env: UploadBindings): Promise<Response> {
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
  if (!parsed.success) return json({ error: "invalid_snapshot", fields: parsed.error.issues.map(issue => issue.path.join(".")).slice(0, 8) }, 400);
  const data = parsed.data;
  if (!consistentSnapshot(data)) return json({ error: "invalid_scores" }, 400);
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
