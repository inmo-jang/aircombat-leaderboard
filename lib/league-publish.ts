import { z } from "zod";

const count = z.number().int().min(0).max(1_000_000);
const positiveCount = z.number().int().min(1).max(1_000_000);
const score = z.number().min(0).max(1_000_000);
const id = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_.-]+$/);
const stamp = z.string().datetime({ offset: true });
const name = z.string().min(1).max(100);
// Group labels are display names, not machine IDs. Count Unicode code points,
// so Korean labels and up to 20 supplementary-plane characters are accepted.
const groupName = z.string().min(1).refine(value => Array.from(value).length <= 20, "Group names must contain 1–20 characters");
const side = z.enum(["red", "blue"]);
const result = z.enum(["red", "blue", "draw"]);

const engagementSchema = z.object({
  k: positiveCount,
  scenario: z.string().min(1).max(160),
  result,
  fled: z.enum(["red", "blue", "both"]).nullable(),
  fled_loss: z.array(side).max(2),
  decided_on: z.enum(["health", "flee"]).nullable(),
});

const matchSchema = z.object({
  id, order: positiveCount, group: groupName, round: positiveCount,
  status: z.enum(["pending", "running", "complete", "error"]),
  red: id, blue: id, red_name: name, blue_name: name,
  red_wins: count, blue_wins: count, draws: count, played: count, total: positiveCount,
  winner: result.nullable(),
  error: z.string().max(2000).optional(),
  engagements: z.array(engagementSchema),
}).superRefine((match, context) => {
  if (match.engagements.length > match.total) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["engagements"], message: "Engagements exceed the match maximum" });
  }
});

// The knockout bracket is fixed (A1–B2, C1–D2, B1–A2, D1–C2), so a result
// only needs its slot; the page fills in who reached it.  Past the regular
// engagements, a level match goes on with sudden-death head-on engagements.
const knockoutMatchSchema = z.object({
  id: z.enum(["QF1", "QF2", "QF3", "QF4", "SF1", "SF2", "THIRD", "FINAL"]),
  status: z.enum(["pending", "running", "complete", "error"]),
  red: id.nullable(), blue: id.nullable(),
  red_wins: count, blue_wins: count, draws: count, played: count,
  winner: side.nullable(),
  // How it was decided: more engagement wins, a sudden-death win, the
  // remaining-health totals, or (everything level) the group-stage record.
  decided_by: z.enum(["engagements", "sudden_death", "health", "standing"]).nullable().optional(),
  health: z.object({ red: score, blue: score }).nullable().optional(),
  engagements: z.array(engagementSchema).max(64),
});

// Whitelisting also prevents local policy paths and worker diagnostics from
// accidentally becoming public if the runner gains extra checkpoint fields.
export const snapshotSchema = z.object({
  schema_version: z.literal(2),
  league_id: id,
  title: z.string().min(1).max(160),
  status: z.enum(["ready", "running", "paused", "completed", "qualification_tie", "error"]),
  format: z.literal("groups"),
  updated_at: stamp,
  created_at: stamp,
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  rules: z.object({
    engagements_per_match: positiveCount,
    points: z.object({ win: score, draw: score, loss: score }),
    qualify_per_group: positiveCount,
    scenarios: z.array(z.string().min(1).max(160)).max(256),
  }),
  players: z.array(z.object({ id, name, group: groupName })).max(256),
  progress: z.object({
    completed_matches: count, total_matches: count,
    completed_engagements: count,
  }),
  current_match: id.nullable(),
  groups: z.array(z.object({
    name: groupName,
    standings: z.array(z.object({
      id, name, group: groupName, rank: count, played: count,
      wins: count, draws: count, losses: count, points: score,
      game_wins: count, game_draws: count, game_losses: count,
      game_diff: z.number().int().min(-1_000_000).max(1_000_000),
      tied: z.boolean(),
    })).max(256),
    qualification: z.object({
      per_group: positiveCount, qualified: z.array(id).max(256),
      cutoff_tied: z.array(id).max(256), provisional_top_ids: z.array(id).max(256),
      remaining_slots: count, provisional: z.boolean(),
    }),
  })).max(256),
  matches: z.array(matchSchema).max(1000),
  knockout: z.object({ matches: z.array(knockoutMatchSchema).max(8) }).optional(),
});

export type Snapshot = z.infer<typeof snapshotSchema>;

/** Validate references and aggregate counts after stripping unknown fields. */
export function consistentSnapshot(data: Snapshot): boolean {
  if (data.progress.completed_matches > data.progress.total_matches) return false;
  const players = new Map(data.players.map(player => [player.id, player]));
  const groups = new Set(data.groups.map(group => group.name));
  const matchIds = new Set(data.matches.map(match => match.id));
  if (players.size !== data.players.length || groups.size !== data.groups.length || matchIds.size !== data.matches.length) return false;
  if (data.players.some(player => !groups.has(player.group))) return false;
  if (data.current_match !== null && !matchIds.has(data.current_match)) return false;
  const standingIds = new Set<string>();
  for (const group of data.groups) {
    for (const row of group.standings) {
      const player = players.get(row.id);
      if (!player || player.group !== group.name || row.group !== group.name || standingIds.has(row.id)) return false;
      standingIds.add(row.id);
    }
    for (const ids of [group.qualification.qualified, group.qualification.cutoff_tied, group.qualification.provisional_top_ids]) {
      if (ids.some(id => players.get(id)?.group !== group.name)) return false;
    }
  }
  const knockoutIds = new Set<string>();
  for (const match of data.knockout?.matches ?? []) {
    if (knockoutIds.has(match.id) || [match.red, match.blue].some(id => id !== null && !players.has(id))) return false;
    knockoutIds.add(match.id);
  }
  return data.matches.every(match => {
    const red = players.get(match.red);
    const blue = players.get(match.blue);
    const finalWinner = match.red_wins > match.blue_wins ? "red" : match.blue_wins > match.red_wins ? "blue" : "draw";
    return match.red !== match.blue && red !== undefined && blue !== undefined &&
      red.group === blue.group && red.group === match.group &&
      match.total === data.rules.engagements_per_match &&
      (match.status !== "complete" || (match.played === match.total && match.winner === finalWinner)) &&
      match.played <= match.total && match.red_wins + match.blue_wins + match.draws === match.played &&
      match.engagements.length === match.played &&
      match.engagements.every((engagement, index) => engagement.k === index + 1);
  });
}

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
