import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { authorized, boundedBody, consistentSnapshot, snapshotSchema, type Snapshot } from "../lib/league-publish.ts";
import { putLeaderboard } from "../lib/leaderboard-upload.ts";

const example = () => JSON.parse(readFileSync(new URL("./fixtures/groups-v2.json", import.meta.url), "utf8")) as Snapshot;
const token = "a".repeat(64);
const request = (body: unknown, secret: string | null = token) => new Request("https://example.test/api/leaderboard", {
  method: "PUT", headers: { "content-type": "application/json", ...(secret === null ? {} : { authorization: `Bearer ${secret}` }) },
  body: JSON.stringify(body),
});
function database(changes = 1) {
  const writes: { sql: string; bindings: unknown[] }[] = [];
  const db = { prepare(sql: string) { return { bind(...bindings: unknown[]) { return { async run() {
    writes.push({ sql, bindings });
    return { meta: { changes } };
  } }; } }; } } as unknown as D1Database;
  return { db, writes, env: { DB: db, LEAGUE_PUBLISH_TOKEN: token } };
}

test("public writes require the exact configured secret", async () => {
  const token = "a".repeat(64);
  assert.equal(await authorized(null, token), false);
  assert.equal(await authorized(`Bearer ${token}`, undefined), false);
  assert.equal(await authorized(`Bearer ${"b".repeat(64)}`, token), false);
  assert.equal(await authorized(`Bearer ${token}`, token), true);
});

test("request limit also covers bodies without content-length", async () => {
  await assert.rejects(boundedBody(new Request("https://example.test", {method:"PUT",body:"long body"}), 4), /too_large/);
  assert.equal(await boundedBody(new Request("https://example.test", {method:"PUT",body:"{}"})), "{}");
});

test("v2 accepts the supplied example and signed engagement difference", () => {
  const result = snapshotSchema.parse(example());
  assert.equal(result.schema_version, 2);
  assert.equal(result.groups[0].standings[1].game_diff, -1);
  assert.equal(consistentSnapshot(result), true);
});

test("PUT stores only whitelisted public fields at every nesting level", async () => {
  const payload = example();
  Object.assign(payload, { token: "private", paths: ["C:/private"], standings: [], qualification: {} });
  Object.assign(payload.rules, { wins_needed: 3 });
  Object.assign(payload.players[0], { path: "C:/private/player" });
  Object.assign(payload.groups[0].standings[0], { fingerprint: "private", buchholz: 9 });
  Object.assign(payload.matches[0], { last_error: "private local traceback" });
  Object.assign(payload.matches[0].engagements[0], { record: { local_path: "private" } });
  const db = database();
  const response = await putLeaderboard(request(payload), db.env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, updated: true, revision: 9 });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(db.writes.length, 1);
  const saved = JSON.parse(db.writes[0].bindings[4] as string);
  assert.deepEqual(saved, example());
  assert.equal(db.writes[0].bindings[2], "2026-12-01T13:43:18.000Z");
});

test("PUT rejects v1 with 400 without touching the database", async () => {
  const db = database();
  const response = await putLeaderboard(request({ ...example(), schema_version: 1 }), db.env);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "invalid_snapshot", fields: ["schema_version"] });
  assert.equal(db.writes.length, 0);
});

test("group names accept Unicode code points and reject more than 20", () => {
  for (const label of ["한글 조", "🚀".repeat(20)]) {
    const payload = example();
    payload.players.forEach(player => { player.group = label; });
    payload.groups[0].name = label;
    payload.groups[0].standings.forEach(row => { row.group = label; });
    payload.matches[0].group = label;
    assert.equal(consistentSnapshot(snapshotSchema.parse(payload)), true);
  }
  for (const label of ["", "가".repeat(21), "🚀".repeat(21)]) {
    const payload = example();
    payload.players[0].group = label;
    assert.equal(snapshotSchema.safeParse(payload).success, false);
  }
});

test("schema limits matches to 1000 and engagement entries to match.total", () => {
  const payload = example();
  payload.matches = Array.from({ length: 1000 }, () => payload.matches[0]);
  assert.equal(snapshotSchema.safeParse(payload).success, true);
  payload.matches.push(payload.matches[0]);
  assert.equal(snapshotSchema.safeParse(payload).success, false);
  const tooManyEngagements = example();
  tooManyEngagements.matches[0].engagements.push(tooManyEngagements.matches[0].engagements[0]);
  assert.equal(snapshotSchema.safeParse(tooManyEngagements).success, false);
});

const invalidCases: [string, (payload: Snapshot) => void][] = [
  ["score counts do not add up", data => { data.matches[0].red_wins = 4; }],
  ["played exceeds maximum", data => { data.matches[0].played = 6; data.matches[0].red_wins = 4; }],
  ["same player on both sides", data => { data.matches[0].blue = data.matches[0].red; }],
  ["missing engagement entry", data => { data.matches[0].engagements.pop(); }],
  ["engagement indexes start at zero", data => { data.matches[0].engagements[0].k = 0; }],
  ["engagement indexes skip a number", data => { data.matches[0].engagements[1].k = 3; }],
  ["engagement indexes repeat", data => { data.matches[0].engagements[1].k = 1; }],
  ["unknown red player", data => { data.matches[0].red = "missing"; }],
  ["unknown blue player", data => { data.matches[0].blue = "missing"; }],
  ["unknown standings player", data => { data.groups[0].standings[0].id = "missing"; }],
  ["players from different groups", data => {
    data.players[1].group = "B";
    const row = data.groups[0].standings.pop()!;
    row.group = "B";
    data.groups.push({ name: "B", standings: [row], qualification: { ...data.groups[0].qualification, qualified: [], provisional_top_ids: [] } });
  }],
  ["match has the wrong group", data => { data.matches[0].group = "B"; }],
  ["standings row has the wrong group", data => { data.groups[0].standings[0].group = "B"; }],
  ["duplicate player ids", data => { data.players[1].id = data.players[0].id; }],
  ["duplicate match ids", data => { data.matches.push(structuredClone(data.matches[0])); }],
  ["unknown live match", data => { data.current_match = "missing"; }],
  ["completed matches exceed total", data => { data.progress.completed_matches = 2; }],
  ["match length differs from the fixed league rules", data => { data.rules.engagements_per_match = 6; }],
  ["completed winner disagrees with the final score", data => { data.matches[0].winner = "blue"; }],
];
for (const [label, mutate] of invalidCases) {
  test(`PUT rejects inconsistent snapshots: ${label}`, async () => {
    const payload = example();
    mutate(payload);
    const db = database();
    assert.equal((await putLeaderboard(request(payload), db.env)).status, 400);
    assert.equal(db.writes.length, 0);
  });
}

test("PUT rejects 3–0 early completion before all five engagements", async () => {
  const payload = example();
  Object.assign(payload.matches[0], { red_wins: 3, blue_wins: 0, played: 3 });
  payload.matches[0].engagements = payload.matches[0].engagements.slice(0, 3).map(engagement => ({ ...engagement, result: "red" }));
  payload.progress.completed_engagements = 3;
  const db = database();
  assert.equal((await putLeaderboard(request(payload), db.env)).status, 400);
  assert.equal(db.writes.length, 0);
});

test("PUT accepts a running 3–0 score and waits for the remaining engagements", async () => {
  const payload = example();
  payload.status = "running";
  payload.current_match = payload.matches[0].id;
  Object.assign(payload.matches[0], { status: "running", winner: null, red_wins: 3, blue_wins: 0, played: 3 });
  payload.matches[0].engagements = payload.matches[0].engagements.slice(0, 3).map(engagement => ({ ...engagement, result: "red" }));
  Object.assign(payload.progress, { completed_matches: 0, completed_engagements: 3 });
  const db = database();
  assert.equal((await putLeaderboard(request(payload), db.env)).status, 200);
  const saved = JSON.parse(db.writes[0].bindings[4] as string);
  assert.equal(saved.matches[0].played, 3);
  assert.equal(saved.matches[0].total, 5);
  assert.equal(saved.matches[0].winner, null);
});

test("PUT accepts full-length results by greater wins or equal wins for a draw", async () => {
  for (const [red, blue, draws, winner] of [[2, 1, 2, "red"], [1, 2, 2, "blue"], [2, 2, 1, "draw"]] as const) {
    const payload = example();
    Object.assign(payload.matches[0], { red_wins: red, blue_wins: blue, draws, winner });
    payload.matches[0].engagements.forEach((engagement, index) => {
      engagement.result = index < red ? "red" : index < red + blue ? "blue" : "draw";
    });
    const db = database();
    assert.equal((await putLeaderboard(request(payload), db.env)).status, 200);
    assert.equal(JSON.parse(db.writes[0].bindings[4] as string).matches[0].winner, winner);
  }
});

test("the required full length is read from rules rather than hard-coded", async () => {
  const payload = example();
  payload.rules.engagements_per_match = 7;
  Object.assign(payload.matches[0], { played: 7, total: 7, draws: 2 });
  payload.matches[0].engagements.push(...[6, 7].map(k => ({ k, scenario: "head-on", result: "draw" as const, fled: null, fled_loss: [], decided_on: null })));
  payload.progress.completed_engagements = 7;
  payload.groups[0].standings.forEach(row => { row.game_draws = 2; });
  const db = database();
  assert.equal((await putLeaderboard(request(payload), db.env)).status, 200);
});

test("PUT preserves authentication, JSON, body-size and database error responses", async () => {
  const db = database();
  assert.equal((await putLeaderboard(request(example(), null), db.env)).status, 401);
  assert.equal((await putLeaderboard(request(example(), "wrong"), db.env)).status, 401);
  assert.equal((await putLeaderboard(request(example()), { LEAGUE_PUBLISH_TOKEN: token })).status, 503);
  const wrongType = new Request("https://example.test", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "text/plain" }, body: "{}" });
  assert.equal((await putLeaderboard(wrongType, db.env)).status, 415);
  assert.equal((await putLeaderboard(request("x".repeat(512 * 1024)), db.env)).status, 413);
  const brokenJson = new Request("https://example.test", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{" });
  assert.equal((await putLeaderboard(brokenJson, db.env)).status, 400);
  const failingDB = { prepare() { throw new Error("private database diagnostics"); } } as unknown as D1Database;
  const failure = await putLeaderboard(request(example()), { ...db.env, DB: failingDB });
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { error: "storage_unavailable" });
  assert.equal(db.writes.length, 0);
});

test("PUT reports ignored revisions and keeps the SQL revision guard", async () => {
  const db = database(0);
  const response = await putLeaderboard(request(example()), db.env);
  assert.equal(response.status, 200);
  assert.equal((await response.json() as { updated: boolean }).updated, false);
  assert.match(db.writes[0].sql, /WHERE excluded\.revision > league_snapshots\.revision/);
});
