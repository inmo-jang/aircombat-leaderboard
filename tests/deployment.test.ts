import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";

const deploy = resolve("scripts/deploy.mjs");
const configure = resolve("scripts/configure-cloudflare.mjs");
const actualId = "12345678-abcd-4321-8765-123456789abc";
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "league-deploy-test-"));
  writeFileSync(join(dir, "wrangler.jsonc"), JSON.stringify({name:"aircombat-leaderboard",d1_databases:[{binding:"DB",database_id:"00000000-0000-4000-8000-000000000000"}]}));
  return dir;
}
function run(script: string, args: string[], cwd: string) {
  return spawnSync(process.execPath, [script, ...args], {cwd, encoding:"utf8", timeout:5000});
}

test("placeholder database is rejected before any remote migration", () => {
  const dir = fixture();
  try {
    const result = run(deploy, ["--migrate-only"], dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /D1 is not configured/);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});

test("configuration accepts actual IDs and deployment rejects a stale build", () => {
  const dir = fixture();
  try {
    assert.equal(run(configure, ["--database-id", actualId], dir).status, 0);
    const config = JSON.parse(readFileSync(join(dir,"wrangler.jsonc"), "utf8"));
    assert.equal(config.d1_databases[0].database_id, actualId);
    mkdirSync(join(dir,"dist/server"), {recursive:true});
    writeFileSync(join(dir,"dist/server/wrangler.json"), JSON.stringify({...config,d1_databases:[{binding:"DB",database_id:"old"}]}));
    assert.match(run(deploy,["--check"],dir).stderr,/configuration is stale/);
    writeFileSync(join(dir,"dist/server/wrangler.json"), JSON.stringify(config));
    assert.equal(run(deploy,["--check"],dir).status,0);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("invalid configuration does not change the tracked config", () => {
  const dir=fixture();
  try {
    const before=readFileSync(join(dir,"wrangler.jsonc"),"utf8");
    assert.notEqual(run(configure,["--database-id",actualId,"--account-id","bad"],dir).status,0);
    assert.equal(readFileSync(join(dir,"wrangler.jsonc"),"utf8"),before);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
