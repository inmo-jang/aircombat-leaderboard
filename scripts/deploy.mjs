import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const modes = process.argv.slice(2);
if (modes.length > 1 || modes.some((arg) => !["--check", "--migrate-only"].includes(arg))) throw new Error("Unknown deployment option");
if (process.env.CLOUDFLARE_API_TOKEN !== undefined) {
  const original = process.env.CLOUDFLARE_API_TOKEN;
  const token = original.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9._~+\/-]+=*$/.test(token)) {
    throw new Error("CLOUDFLARE_API_TOKEN must contain only the raw API token, without quotes, JSON, or a curl command. Update the GitHub Actions secret; its value is not printed.");
  }
  // Copy/paste can wrap a token across lines. Mask the normalized form as well
  // before giving it to Wrangler, whose HTTP errors may include header values.
  if (process.env.GITHUB_ACTIONS === "true" && token !== original) console.log(`::add-mask::${token}`);
  process.env.CLOUDFLARE_API_TOKEN = token;
}
const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
const db = config.d1_databases?.find((binding) => binding.binding === "DB");
if (!db?.database_id || /^00000000-/.test(db.database_id)) {
  throw new Error("Cloudflare D1 is not configured. Run npm run configure -- --database-id <actual UUID> first.");
}
if (!modes.includes("--migrate-only")) {
  if (!existsSync("dist/server/wrangler.json")) throw new Error("Run npm run build before deploying.");
  const built = JSON.parse(readFileSync("dist/server/wrangler.json", "utf8"));
  if (built.name !== config.name || built.d1_databases?.find((binding) => binding.binding === "DB")?.database_id !== db.database_id) {
    throw new Error("Build configuration is stale. Run npm run build after configuring Cloudflare.");
  }
}
if (modes.includes("--check")) {
  console.log("Cloudflare configuration and built artifact match.");
} else {
  function wrangler(args) {
    const result = spawnSync(process.execPath, [resolve("node_modules/wrangler/bin/wrangler.js"), ...args], { stdio: "inherit", env: process.env });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status || 1);
  }
  // Resolve migration paths against the authored root configuration. Deploy
  // the built Worker configuration so compiled assets and RSC entries match.
  wrangler(["d1", "migrations", "apply", "DB", "--remote", "--config", "wrangler.jsonc"]);
  if (!modes.includes("--migrate-only")) wrangler(["deploy", "--config", "dist/server/wrangler.json"]);
}
