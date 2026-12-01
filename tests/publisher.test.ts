import test from "node:test";
import assert from "node:assert/strict";
import { authorized, boundedBody, snapshotSchema } from "../lib/league-publish.ts";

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

test("public schema strips private checkpoint fields", () => {
  const result = snapshotSchema.parse({schema_version:1,league_id:"test",title:"test",status:"ready",format:"swiss",round:0,rounds:7,seeds_per_match:5,updated_at:"2026-12-01T00:00:00Z",created_at:"2026-12-01T00:00:00Z",revision:1,progress:{completed_matches:0,total_matches:105,completed_engagements:0,total_engagements:1050},standings:[],matches:[],qualification:{top_n:8,cutoff_tied:[],qualified:[],provisional:true},token:"secret",paths:["C:/private"]});
  assert.equal("token" in result, false);
  assert.equal("paths" in result, false);
});
