import crypto from "node:crypto";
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
fs.cpSync(path.join(ROOT, "widgets"), path.join(DIST, "widgets"), { recursive: true });
fs.cpSync(path.join(ROOT, "types"), path.join(DIST, "types"), { recursive: true });

// GitHub Pages caches assets briefly; version them so a deploy is not masked
// by a stale app.js or stylesheet in an open tab.
const digest = relative => crypto.createHash("sha256")
  .update(fs.readFileSync(path.join(DIST, relative)))
  .digest("hex")
  .slice(0, 10);
const versions = { "app.js": digest("app.js"), "styles.css": digest("styles.css") };
for (const entry of fs.readdirSync(DIST)) {
  if (!entry.endsWith(".html")) continue;
  const file = path.join(DIST, entry);
  let html = fs.readFileSync(file, "utf8");
  for (const [asset, version] of Object.entries(versions)) {
    html = html.split(`./${asset}`).join(`./${asset}?v=${version}`);
  }
  fs.writeFileSync(file, html);
}

fs.writeFileSync(path.join(DIST, ".nojekyll"), "");
console.log("Built dist/.");
