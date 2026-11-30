import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const sha256 = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/** Stable hash of the exact runtime files a review covers. */
export function widgetHash(folder, manifest) {
  const lines = (manifest.files ?? [])
    .slice()
    .sort()
    .map(relative => `${relative}:${sha256(path.join(folder, ...relative.split("/")))}`);
  return crypto.createHash("sha256").update(lines.join("\n")).digest("hex");
}
