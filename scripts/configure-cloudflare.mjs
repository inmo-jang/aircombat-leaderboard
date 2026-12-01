import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const options = {};
for (let i = 0; i < args.length; i += 2) {
  if (!["--database-id", "--account-id"].includes(args[i]) || !args[i + 1]) {
    throw new Error("Usage: npm run configure -- --database-id <D1 UUID> [--account-id <Cloudflare account ID>]");
  }
  options[args[i]] = args[i + 1];
}
const id = options["--database-id"];
if (!id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || /^00000000-/.test(id)) {
  throw new Error("Use the actual D1 database_id returned by wrangler d1 create, not the local placeholder.");
}
const account = options["--account-id"];
if (account && !/^[0-9a-f]{32}$/i.test(account)) throw new Error("Cloudflare account ID must contain 32 hexadecimal characters.");
const path = resolve("wrangler.jsonc");
const config = JSON.parse(readFileSync(path, "utf8"));
config.d1_databases.find((binding) => binding.binding === "DB").database_id = id;
if (account) config.account_id = account;
writeFileSync(`${path}.tmp`, JSON.stringify(config, null, 2) + "\n");
renameSync(`${path}.tmp`, path);
console.log("Updated wrangler.jsonc. Build again before deploying; account/database IDs are not passwords.");
