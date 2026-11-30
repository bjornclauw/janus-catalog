import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const SITE = path.join(ROOT, "site");

if (!fs.existsSync(path.join(ROOT, "catalog.json"))) {
  console.error("catalog.json is missing; run npm run catalog first.");
  process.exit(1);
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const entry of fs.readdirSync(SITE, { withFileTypes: true })) {
  fs.cpSync(path.join(SITE, entry.name), path.join(DIST, entry.name), { recursive: true });
}

fs.copyFileSync(path.join(ROOT, "catalog.json"), path.join(DIST, "catalog.json"));
fs.cpSync(path.join(ROOT, "skills"), path.join(DIST, "skills"), { recursive: true });
fs.cpSync(path.join(ROOT, "widgets"), path.join(DIST, "widgets"), { recursive: true });
fs.cpSync(path.join(ROOT, "types"), path.join(DIST, "types"), { recursive: true });
fs.writeFileSync(path.join(DIST, ".nojekyll"), "");
console.log("Built dist/.");
