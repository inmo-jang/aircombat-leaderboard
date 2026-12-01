import { z } from "zod";

const count = z.number().int().min(0).max(1_000_000);
const score = z.number().min(0).max(1_000_000);
const id = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_.-]+$/);
const stamp = z.string().datetime({ offset: true });

// Whitelisting also prevents local policy paths and worker diagnostics from
// accidentally becoming public if the runner gains extra checkpoint fields.
export const snapshotSchema = z.object({
  schema_version: z.literal(1),
  league_id: id,
  title: z.string().min(1).max(160),
  status: z.enum(["ready", "running", "paused", "complete", "completed", "qualification_tie", "error"]),
  format: z.enum(["swiss", "round_robin"]),
  round: count,
  rounds: count,
  seeds_per_match: count,
  updated_at: stamp,
  created_at: stamp,
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  players: z.array(z.object({ id, name: z.string().min(1).max(100) })).max(256).optional(),
  progress: z.object({
    completed_matches: count, total_matches: count,
    completed_engagements: count, total_engagements: count,
  }),
  standings: z.array(z.object({
    id, name: z.string().min(1).max(100), rank: count, played: count,
    wins: count, draws: count, losses: count, points: score, buchholz: score,
    game_wins: count, game_draws: count, game_losses: count, game_points: score,
    tied: z.boolean().optional(),
  })).max(256),
  matches: z.array(z.object({
    id, round: count, stage: z.string().max(40),
    status: z.enum(["pending", "running", "complete", "error", "paused"]),
    red: id, blue: id,
    red_name: z.string().min(1).max(100), blue_name: z.string().min(1).max(100),
    red_wins: count, blue_wins: count, draws: count, played: count, total: count,
  })).max(4000),
  qualification: z.object({
    top_n: count, cutoff_tied: z.array(id).max(256),
    qualified: z.array(id).max(256), provisional: z.boolean(),
    remaining_slots: count.optional(),
    provisional_top_ids: z.array(id).max(256).optional(),
  }),
});

export async function authorized(header: string | null, secret: string | undefined): Promise<boolean> {
  if (!secret || secret.length < 32 || !header?.startsWith("Bearer ")) return false;
  const token = header.slice(7);
  if (token.length > 1024) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([secret, token].map(async (s) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(s)))));
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

export async function boundedBody(request: Request, maximum = 512 * 1024): Promise<string> {
  if (Number(request.headers.get("content-length")) > maximum) throw new Error("too_large");
  if (!request.body) throw new Error("empty");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximum) { await reader.cancel(); throw new Error("too_large"); }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder("utf-8", { fatal: true }).decode(body);
}
