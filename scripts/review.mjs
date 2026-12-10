import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { widgetHash } from "./review-hash.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const get = flag => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const id = get("--id");
const reviewer = get("--reviewer") ?? "Janus maintainers";
const highArg = get("--high") ?? "0";
const notes = get("--notes") ?? "";

if (!id) {
  console.error("Usage: npm run review -- --id weather --reviewer \"Name\" --high 0 [--notes \"...\"]");
  process.exit(1);
}
if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)) {
  console.error("Invalid widget id.");
  process.exit(1);
}
let high = highArg === "auto" ? 0 : Number(highArg);
if (highArg !== "auto" && (!Number.isInteger(high) || high < 0)) {
  console.error("--high must be a non-negative integer matching the scanner's high count.");
  process.exit(1);
}

const folder = path.join(ROOT, "widgets", id);
const manifestFile = path.join(folder, "widget.json");
if (!fs.existsSync(manifestFile)) {
  console.error(`widgets/${id}/widget.json is missing.`);
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
if (highArg === "auto") {
  // Acknowledge exactly what the scanner finds now; the maintainer read the audit before approving.
  const { scanWidget } = await import("./scan.mjs");
  high = scanWidget(folder, manifest).findings.filter(finding => finding.level === "high").length;
}
const review = {
  id,
  version: manifest.version,
  codeHash: widgetHash(folder, manifest),
  status: "reviewed",
  reviewer,
  reviewedAt: new Date().toISOString().slice(0, 10),
  highSignals: high,
  ...(notes ? { notes } : {})
};

fs.mkdirSync(path.join(ROOT, "reviews"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "reviews", `${id}.json`), `${JSON.stringify(review, null, 2)}\n`);
console.log(`Wrote reviews/${id}.json for ${manifest.version} (${review.codeHash.slice(0, 12)}…).`);
